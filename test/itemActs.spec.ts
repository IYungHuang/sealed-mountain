// 道具手持與使用演出測試：登記完整性、items.glb 規格、五類生命週期、打斷清理與四位英雄手腕驗證
import { existsSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { ITEMS } from '../src/rules/items.js'
import {
	ApplyBodyAct,
	AshDecoyAct,
	CoatWeaponAct,
	DrinkAct,
	FanAct,
	HERO_ITEM_HANDS,
	HurlAct,
	ITEM_ACTS,
	ItemAct,
	ItemKit,
	ItemPoseLayer,
	ItemStage,
} from '../client/game/itemActs/index.js'
import { ITEM_LOOKS } from '../client/game/itemLooks.js'
import { RECIPES } from '../client/game/sound.js'
import { AshFigure } from '../client/game/decoys.js'
import { HERO_STOWS } from '../client/game/pose/climb.js'
import { HERO_WRISTS, WristLayer } from '../client/game/pose/wrist.js'
import { loadHero } from './helpers.js'

const GLB_PATH = 'assets/models/items.glb'
const HERO_MODELS = [
	'hero_knight_courier_bare',
	'hero_mage_timer',
	'hero_archer_warden',
	'hero_paladin_crier_bare',
]

function parseGlbJson(file: string) {
	const buf = readFileSync(file)
	const jsonLen = buf.readUInt32LE(12)
	const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString('utf8'))
	return { buf, json }
}

function makeMockKit() {
	const source = new THREE.Group()
	for (const id of Object.keys(ITEMS)) {
		const m = new THREE.Mesh(
			new THREE.BoxGeometry(0.25, 0.25, 0.25),
			new THREE.MeshStandardMaterial(),
		)
		m.name = id
		source.add(m)
	}
	return new ItemKit(source)
}

function makeMockStage(heroesCount = 2) {
	const stageRig = new THREE.Group()
	const heroes = Array.from({ length: heroesCount }, (_, i) => {
		const g = new THREE.Group()
		g.position.set(i * 2.2 - 1.1, 0.35, 1.5)
		stageRig.add(g)
		return {
			kind: i % 4,
			group: g,
			home: { x: g.position.x, y: 0, z: g.position.z },
			yaw: Math.PI,
			skinned: null,
			itemHand: null as any,
		}
	})
	const events = {
		rings: [] as any[],
		sparks: [] as any[],
		smoke: [] as any[],
		glows: [] as any[],
	}
	const kit = makeMockKit()
	const heroReact: any[] = heroes.map(() => null)
	const stage = new ItemStage({
		kit,
		heroes,
		stageRig,
		bodyAt: (id: string) => ({ x: id === 'f2' ? 3 : 0, y: 2.2, z: -4 }),
		headAt: (id: string) => ({ x: id === 'f2' ? 3 : 0, y: 4.9, z: -4 }),
		ring: (o: any) => events.rings.push(o),
		sparks: (o: any) => events.sparks.push(o),
		smoke: (o: any) => events.smoke.push(o),
		glowFoe: (id: string, amount: number, color: number) =>
			events.glows.push({ id, amount, color }),
	})
	return { stageRig, heroes, kit, heroReact, stage, events }
}

describe('道具登記與單一真相來源', () => {
	it('每一個 ItemId 都在 ITEM_ACTS 登記，且 ITEM_LOOKS 共用同一份表', () => {
		expect(ITEM_LOOKS).toBe(ITEM_ACTS)
		for (const id of Object.keys(ITEMS)) {
			const act = (ITEM_ACTS as any)[id]
			expect(act, id).toBeInstanceOf(ItemAct)
			expect(typeof act.color).toBe('number')
			expect(typeof act.sound).toBe('string')
			expect(act.duration).toBeGreaterThanOrEqual(700)
			expect(act.duration).toBeLessThanOrEqual(1000)
		}
	})

	it('每一種的聲音都登記過；喝的抹的是回復聲，不是按鈕聲', () => {
		const code = readFileSync(new URL('../client/game/client.js', import.meta.url), 'utf8')
		for (const act of Object.values(ITEM_ACTS) as any[])
			expect(act.sound in RECIPES || code.includes(`\t\t${act.sound}() {`), act.id).toBe(true)
		for (const id of ['salve', 'antidote', 'tea', 'warmth'])
			expect((ITEM_ACTS as any)[id].sound).toBe('rally')
	})
	it('聖騎士與弓手用道具時把手上的東西收起來，才看得到手裡拿什麼', () => {
		for (const kind of [2, 3]) expect(HERO_ITEM_HANDS[kind].stowOnFree).toEqual([0, 1])
	})
	it('五類子類別覆蓋正確，ItemAct 不可直接實體化', () => {
		expect(() => new ItemAct({ id: 'x', color: 0 })).toThrow()
		expect((ITEM_ACTS as any).tea).toBeInstanceOf(DrinkAct)
		expect((ITEM_ACTS as any).salve).toBeInstanceOf(ApplyBodyAct)
		expect((ITEM_ACTS as any).pitch).toBeInstanceOf(CoatWeaponAct)
		expect((ITEM_ACTS as any).lime).toBeInstanceOf(HurlAct)
		expect((ITEM_ACTS as any).spore).toBeInstanceOf(HurlAct)
		expect((ITEM_ACTS as any).fan).toBeInstanceOf(FanAct)
		expect((ITEM_ACTS as any).shade).toBeInstanceOf(AshDecoyAct)
	})
})

describe('assets/models/items.glb 與授權登記', () => {
	it('檔案 <= 8 MB、總三角面 <= 25,000、17 個節點皆存在且尺寸合理', () => {
		expect(existsSync(GLB_PATH)).toBe(true)
		const size = statSync(GLB_PATH).size
		expect(size).toBeLessThanOrEqual(8 * 1024 * 1024)

		const { json } = parseGlbJson(GLB_PATH)
		const nodeNames = new Set((json.nodes || []).map((n: any) => n.name))
		const accessors = json.accessors || []
		const meshes = json.meshes || []
		let totalTris = 0

		for (const m of meshes) {
			for (const p of m.primitives || []) {
				const idxAcc = accessors[p.indices]
				if (idxAcc) totalTris += idxAcc.count / 3
			}
		}
		expect(totalTris).toBeGreaterThan(1000)
		expect(totalTris).toBeLessThanOrEqual(25000)

		for (const id of Object.keys(ITEMS)) {
			expect(nodeNames.has(id), `missing node ${id}`).toBe(true)
			const node = (json.nodes || []).find((n: any) => n.name === id)
			const mesh = meshes[node.mesh]
			const posAcc = accessors[mesh.primitives[0].attributes.POSITION]
			const span = Math.max(
				posAcc.max[0] - posAcc.min[0],
				posAcc.max[1] - posAcc.min[1],
				posAcc.max[2] - posAcc.min[2],
			)
			expect(span, `${id} span`).toBeGreaterThanOrEqual(0.15)
			expect(span, `${id} span`).toBeLessThanOrEqual(0.85)
		}
	})

	it('ATTRIBUTION.md 完整登記 items.glb 與全部 17 個節點', () => {
		const md = readFileSync('assets/ATTRIBUTION.md', 'utf8')
		expect(md).toContain('models/items.glb')
		for (const id of Object.keys(ITEMS)) {
			expect(md, id).toContain('`' + id + '`')
		}
	})
})

describe('道具演出生命週期與特殊效果', () => {
	it('全部 17 種道具都能完整播放並在結束後收回網格與姿勢目標', () => {
		for (const id of Object.keys(ITEMS)) {
			const { stage, heroReact, heroes, stageRig } = makeMockStage()
			const act = (ITEM_ACTS as any)[id]
			const foeId = act instanceof HurlAct || act instanceof FanAct ? 'f1' : null
			const run = stage.start(id, { seat: 0, toSeat: 0, foeId, heroReact })!
			expect(run, id).toBeTruthy()
			expect(run.mesh.visible, id).toBe(false) // t=0 淡入起點
			for (let t = 0; t < act.duration + 60; t += 40) {
				if (heroReact[0]) heroReact[0].t += 40
				stage.step(40, heroReact)
			}
			expect(stage.busy(), id).toBe(false)
			expect(heroes[0].itemHand, id).toBeNull()
			const leftover = stageRig.children.filter((c: any) => c.name?.startsWith('item_prop_'))
			expect(leftover, id).toHaveLength(0)
		}
	})

	it('迷菇粉炸在敵人頭頂，明顯高於石灰粉的身體位置', () => {
		const limeEnv = makeMockStage()
		limeEnv.stage.start('lime', { seat: 0, foeId: 'f1', heroReact: limeEnv.heroReact })
		for (let i = 0; i < 26; i++) {
			if (limeEnv.heroReact[0]) limeEnv.heroReact[0].t += 40
			limeEnv.stage.step(40, limeEnv.heroReact)
		}
		const sporeEnv = makeMockStage()
		sporeEnv.stage.start('spore', { seat: 0, foeId: 'f1', heroReact: sporeEnv.heroReact })
		for (let i = 0; i < 26; i++) {
			if (sporeEnv.heroReact[0]) sporeEnv.heroReact[0].t += 40
			sporeEnv.stage.step(40, sporeEnv.heroReact)
		}
		const limeY = Math.max(...limeEnv.events.sparks.map((s) => s.y))
		const sporeY = Math.max(...sporeEnv.events.sparks.map((s) => s.y))
		expect(sporeY).toBeGreaterThan(limeY + 1.5)
	})

	it('抹武器（pitch）的進度會由 0 單調遞增到 1', () => {
		const { stage, heroReact } = makeMockStage()
		stage.start('pitch', { seat: 0, heroReact })
		let prev = -1
		for (let i = 0; i < 18; i++) {
			if (heroReact[0]) heroReact[0].t += 40
			stage.step(40, heroReact)
			const wipe = stage.wipeState(0)
			if (wipe) {
				expect(wipe.progress).toBeGreaterThanOrEqual(prev)
				prev = wipe.progress
			}
		}
		expect(prev).toBeGreaterThan(0.7)
	})

	it('爐扇使用雙手並朝敵人方向噴出風流', () => {
		const { stage, heroReact, events } = makeMockStage()
		stage.start('fan', { seat: 0, foeId: 'f2', heroReact })
		const goal = stage.poseGoal(0)
		// t=0 時 weight=0，推進幾格檢查雙手目標
		for (let i = 0; i < 6; i++) {
			if (heroReact[0]) heroReact[0].t += 40
			stage.step(40, heroReact)
		}
		const midGoal = stage.poseGoal(0)
		expect(midGoal.hand).toBe('both')
		expect(midGoal.stowAll).toBe(true)
		expect(goal).toBeNull()
		for (let i = 0; i < 18; i++) {
			if (heroReact[0]) heroReact[0].t += 40
			stage.step(40, heroReact)
		}
		expect(events.smoke.length).toBeGreaterThan(8)
		expect(events.glows.some((g) => g.id === 'f2')).toBe(true)
		// 風速應大致朝 +x, -z 方向（從 (-1.1, 1.5) 吹向 (3, -4)）
		const first = events.smoke[0]
		expect(first.vx).toBeGreaterThan(0)
		expect(first.vz).toBeLessThan(0)
	})

	it('影灰假人在非 instant 模式下會先等一下再從地面升起', () => {
		const body = new THREE.Group()
		body.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()))
		const fig = new AshFigure(
			{ id: 1, kind: 'likeness', by: 'a', x: 0, z: 0 },
			{
				sparks: () => {},
				smoke: () => {},
			},
		)
		fig.pose(body)
		fig.appear()
		fig.step(50)
		const inner = fig.inner as any
		expect(inner.position.y).toBeLessThan(0)
		expect(inner.scale.y).toBeLessThan(1)
		for (let i = 0; i < 40; i++) fig.step(30)
		expect(inner.position.y).toBeCloseTo(0, 3)
		expect(inner.scale.y).toBeCloseTo(1, 3)
	})
})

describe('連續使用與打斷清理安全', () => {
	it('連用兩個道具會立刻收掉第一個，結束後手上不留東西', () => {
		const { stage, heroReact, stageRig } = makeMockStage()
		const first = stage.start('tea', { seat: 0, heroReact })!
		for (let i = 0; i < 5; i++) {
			heroReact[0].t += 40
			stage.step(40, heroReact)
		}
		expect(first.inHand).toBe(true)
		const second = stage.start('mortar', { seat: 0, heroReact })!
		expect(first.inHand).toBe(false)
		expect(second.inHand).toBe(true)
		for (let i = 0; i < 24; i++) {
			if (heroReact[0]) heroReact[0].t += 40
			stage.step(40, heroReact)
		}
		expect(stage.busy()).toBe(false)
		expect(stageRig.children.filter((c: any) => c.name?.startsWith('item_prop_'))).toHaveLength(0)
	})

	it('被打斷（受擊覆蓋 heroReact / clear / dispose）都會立刻清理', () => {
		const { stage, heroReact, heroes, stageRig, kit } = makeMockStage()
		stage.start('salve', { seat: 0, heroReact })
		heroReact[0].t += 200
		stage.step(200, heroReact)
		// 模擬被敵人揮中覆蓋 heroReact
		heroReact[0] = { kind: 'Hit', t: 0, dir: 1, from: null }
		stage.step(16, heroReact)
		expect(stage.busy()).toBe(false)
		expect(heroes[0].itemHand).toBeNull()
		expect(stageRig.children.filter((c: any) => c.name?.startsWith('item_prop_'))).toHaveLength(0)

		// clear & dispose
		stage.start('fan', { seat: 1, foeId: 'f1', heroReact })
		stage.clear()
		expect(stage.busy()).toBe(false)
		kit.dispose()
		expect(kit.pools.size).toBe(0)
	})
})

describe('四位英雄骨架套用道具姿勢層', () => {
	it('四位英雄套用 ItemPoseLayer 後沒有 NaN、手腕間隙小', async () => {
		for (let kind = 0; kind < HERO_MODELS.length; kind++) {
			const gltf: any = await loadHero(HERO_MODELS[kind])
			const root = gltf.scene
			root.updateWorldMatrix(true, true)
			const wrists = WristLayer.create(THREE, root, HERO_WRISTS[kind])!
			let goal: any = null
			const layer = ItemPoseLayer.create(THREE, root, wrists, HERO_STOWS[kind], kind, () => goal)!
			expect(layer).toBeTruthy()
			const { stage, heroReact, heroes } = makeMockStage()
			heroes[0].group.position.copy(root.position)
			heroes[0].home = { x: root.position.x, y: 0, z: root.position.z }
			for (const id of ['tea', 'dubbin', 'pitch', 'fan', 'shade']) {
				stage.start(id, { seat: 0, foeId: 'f1', heroReact })
				heroReact[0].t = 380
				stage.step(0, heroReact)
				goal = stage.poseGoal(0)
				layer.restore()
				wrists.restore()
				wrists.step({ dt: 1 / 60, floorY: 0 })
				layer.step({ dt: 1 / 60, floorY: 0 })
				for (const m of wrists.measure()) {
					expect(Number.isFinite(m.gap), `kind=${kind} ${id} ${m.name} gap`).toBe(true)
					expect(Number.isFinite(m.bend), `kind=${kind} ${id} ${m.name} bend`).toBe(true)
					expect(m.gap, `kind=${kind} ${id} ${m.name} gap`).toBeLessThan(0.05)
				}
			}
			layer.restore()
			wrists.restore()
		}
	})
})
