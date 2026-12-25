// 砌死坑道的布景、材料、世界與鏡頭空間：三個階段切換後可見零件正確、撐木與矮牆可切換立倒、鏡頭不出牆
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
// @ts-expect-error three 沒有附型別宣告
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { BossCine } from '../client/game/core.js'
import { Duel } from '../client/game/duel.js'
import { FieldLayer, ObserveLayer } from '../client/game/camera/layers.js'
import { Orbit } from '../client/game/camera/orbit.js'
import { BridgeSpace, SealedSpace, useSpace } from '../client/game/camera/space.js'
import { viewOf } from '../client/game/views.js'
import { matterOf, SealedRig } from '../client/gfx/matter/index.js'
import { buildSet, PIECES, rebuildSet, SEALED_SET, SetKit } from '../client/set/index.js'
import { RelicPiece } from '../client/set/relics.js'
import { phaseOf, SealedWalls } from '../client/set/sealed.js'
import { openWorld } from '../client/world/index.js'
import { SealedWorld } from '../client/world/sealed.js'
import { GATE } from '../src/rules/arenas/gate.js'
import { SEALED, SEALED_LAYOUTS } from '../src/rules/arenas/sealed.js'
import { lay } from '../src/rules/decks.js'
import { loadHero } from './helpers.js'

afterEach(() => useSpace(new BridgeSpace({ zones: GATE.zones })))

const GLB_PATH = resolve(import.meta.dirname, '../assets/models/sealed.glb')
const RELICS_PATH = resolve(import.meta.dirname, '../assets/models/sealed_relics.glb')

function loadSealedGlb(): Promise<{ scene: THREE.Group }> {
	const buf = readFileSync(GLB_PATH)
	const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
	return new Promise((ok, fail) =>
		new GLTFLoader().parse(
			ab,
			'',
			(gltf: { scene: THREE.Group }) => ok({ scene: gltf.scene }),
			fail,
		),
	)
}

function makeKit(layoutIndex = 0) {
	const stageRig = new THREE.Group()
	const mat = new THREE.MeshStandardMaterial()
	const def = { ...SEALED, ...lay(SEALED_LAYOUTS[layoutIndex].decks) }
	const smokes: object[] = []
	// eslint-disable-next-line @typescript-eslint/no-explicit-any
	const kit: any = new SetKit({
		THREE,
		stageRig,
		def,
		stone: mat,
		masonry: mat,
		plank: mat,
		load: (name: string) =>
			name === 'sealed_relics.glb' ? loadHero('sealed_relics') : loadSealedGlb(),
		relief: { top: new Float32Array(16), stamp() {} },
		fx: {
			smoke: (o: object) => smokes.push(o),
			sparks() {},
			sound() {},
			onRubble() {},
		},
	})
	return { kit, stageRig, smokes }
}

describe('砌死坑道的畫面與鏡頭', () => {
	it('零件、材料、光向、世界與換階段鏡頭都登記過', () => {
		const view = viewOf('sealed')
		expect(view.set).toBe(SEALED_SET)
		expect(view.space).toBe(SealedSpace)
		expect(view.light).toBeInstanceOf(SealedRig)
		expect(view.cues).toHaveProperty('breached')
		expect(view.cues).toHaveProperty('sealed')
		for (const { type } of SEALED_SET.pieces) expect(PIECES).toHaveProperty(type)
		for (const id of Object.values(view.stone!)) expect(matterOf(id)).toBeTruthy()
		const w = openWorld('sealed', {
			scene: new THREE.Scene(),
			load: async () => null,
			masonry: new THREE.MeshStandardMaterial(),
		})
		expect(w).toBeInstanceOf(SealedWorld)
	})

	it('sealed.glb 分件齊全，尺寸符合破口、暗坑道與矮牆規格，且不超過 5 MB', async () => {
		const bytes = readFileSync(GLB_PATH).byteLength
		expect(bytes).toBeLessThanOrEqual(5 * 1024 * 1024)
		const { scene } = await loadSealedGlb()
		const expected = [
			'fore',
			'mid',
			'back',
			'west',
			'east',
			'wallL',
			'wallR',
			'tunnel',
			'cap',
			'seal_whole',
			'seal_breach',
			'seal_rubble',
			'seal_mid',
			'seal_west',
			'seal_east',
			'brace',
			'brace_fallen',
			'course',
			'course_fallen',
			'pickaxe',
			'lunchbox',
			'lime_bucket',
			'plumb_line',
			'chisel_marks',
			'chalk_lines',
		]
		for (const name of expected) {
			const ob = scene.getObjectByName(name) as THREE.Mesh
			expect(ob, `缺少節點 ${name}`).toBeTruthy()
			expect(Object.keys(ob.geometry.attributes).length).toBeLessThanOrEqual(8)
		}

		// 牆後暗坑道至少 12 公尺深，容得下 7.6×5.6 巨人
		const tunBox = new THREE.Box3().setFromObject(scene.getObjectByName('tunnel')!)
		expect(-8 - tunBox.min.z).toBeGreaterThanOrEqual(12)
		expect(tunBox.max.x - tunBox.min.x).toBeGreaterThanOrEqual(8)
		expect(tunBox.max.y - 0.35).toBeGreaterThanOrEqual(5.6)

		// 碎石堆佔 z -8～-5，不侵入 -5 以南的可走區
		const rubBox = new THREE.Box3().setFromObject(scene.getObjectByName('seal_rubble')!)
		expect(rubBox.max.z).toBeLessThanOrEqual(-5)

		// 新砌矮牆寬約 2.2、高約 1.5、深約 0.6
		const courseBox = new THREE.Box3().setFromObject(scene.getObjectByName('course')!)
		const size = courseBox.getSize(new THREE.Vector3())
		expect(size.x).toBeCloseTo(2.2, 0)
		expect(size.y).toBeCloseTo(1.5, 0)
		expect(size.z).toBeCloseTo(0.6, 0)
	})

	it('open → breached → sealed 三個 Layout 切換後可見零件與 1.5 秒砌牆進度正確', async () => {
		const { kit, stageRig, smokes } = makeKit(0)
		await Promise.all(buildSet(kit, SEALED_SET))
		const walls = kit.pieces.find((p: unknown) => p instanceof SealedWalls) as SealedWalls
		const byName = (name: string) => stageRig.getObjectByName(name) as THREE.Object3D

		// 1. open：整條通，北端完好封牆可見，破口與中段封牆隱藏
		expect(phaseOf(kit)).toBe('open')
		for (const f of ['fore', 'mid', 'back', 'west', 'east']) expect(byName(f).visible).toBe(true)
		expect(byName('seal_whole').visible).toBe(true)
		expect(byName('chisel_marks').visible).toBe(true)
		expect(byName('seal_breach').visible).toBe(false)
		expect(byName('seal_rubble').visible).toBe(false)
		expect(byName('seal_mid').visible).toBe(false)
		expect(byName('seal_west').visible).toBe(false)
		expect(byName('seal_east').visible).toBe(false)

		// 2. breached：封牆推開、碎石倒出並揚塵
		kit.def = { ...SEALED, ...lay(SEALED_LAYOUTS[1].decks) }
		rebuildSet(kit, SEALED_SET)
		expect(phaseOf(kit)).toBe('breached')
		expect(byName('seal_whole').visible).toBe(false)
		expect(byName('chisel_marks').visible).toBe(false)
		expect(byName('seal_breach').visible).toBe(true)
		expect(byName('seal_rubble').visible).toBe(true)
		expect(byName('seal_mid').visible).toBe(false)
		expect(smokes.length).toBeGreaterThan(0)
		walls.step(700)
		expect(byName('seal_rubble').position.z).toBeCloseTo(0, 4)

		// 3. sealed：z=-3 與兩側洞口逐層升起砌死（約 1500ms），只剩 fore 與 mid 地面可見
		kit.def = { ...SEALED, ...lay(SEALED_LAYOUTS[2].decks) }
		rebuildSet(kit, SEALED_SET)
		expect(phaseOf(kit)).toBe('sealed')
		expect(byName('fore').visible).toBe(true)
		expect(byName('mid').visible).toBe(true)
		expect(byName('back').visible).toBe(false)
		expect(byName('west').visible).toBe(false)
		expect(byName('east').visible).toBe(false)
		expect(byName('seal_mid').visible).toBe(true)
		expect(byName('seal_west').visible).toBe(true)
		expect(byName('seal_east').visible).toBe(true)
		expect(walls.riseProgress).toBe(0)
		walls.step(750)
		expect(walls.riseProgress).toBeCloseTo(0.5, 2)
		walls.step(750)
		expect(walls.riseProgress).toBe(1)
	})

	it('撐木與矮牆是規則的道具，有立著與倒下兩種樣子；左右岩壁皆可淡出', async () => {
		const { kit } = makeKit(0)
		await Promise.all(buildSet(kit, SEALED_SET))
		// 歸規則管的東西不再由布景擺一份
		expect(kit.pieces.map((p: { id: string }) => p.id)).toEqual([
			'sealedfloor',
			'sealedwalls',
			'sealedtraces',
			'sealedrelics',
		])
		const { scene } = await loadSealedGlb()
		const mat = new THREE.MeshStandardMaterial()
		const tools = { matters: { masonry: mat, stone: mat, plank: mat } }
		const { brace, course } = viewOf('sealed').looks!
		for (const look of [brace, course]) {
			for (const one of [look.dress(scene, tools), look.ruin(scene, tools)]) {
				expect(one.children[0].material).toBe(mat)
				// 站在地上，不浮空也不埋進去
				expect(Math.abs(new THREE.Box3().setFromObject(one).min.y)).toBeLessThan(0.1)
			}
		}
		// 砌牆：從地底一層層升上來，砌完剛好在原位
		const wall = new THREE.Group()
		const ys = [0, 0.25, 0.5, 0.75, 1].map((q) => {
			course.grow(wall, q, 0.29, 1.5)
			return wall.position.y
		})
		expect(ys[0]).toBeCloseTo(0.29 - 1.5)
		expect(ys.at(-1)).toBeCloseTo(0.29)
		for (let i = 1; i < ys.length; i++) expect(ys[i]).toBeGreaterThanOrEqual(ys[i - 1])

		// 左右岩壁各自獨立加入 near，擋鏡頭時可淡出
		const w = new SealedWorld({
			scene: new THREE.Scene(),
			load: () => loadSealedGlb(),
			masonry: new THREE.MeshStandardMaterial(),
		}).open()
		await w.ready
		expect(w.near).toHaveLength(2)
	})

	it('SealedSpace 設有 walls 與 pan，俯視、觀戰與對戰鏡頭都不出坑道牆外', () => {
		const s = new SealedSpace({ zones: SEALED.zones })
		useSpace(s)
		expect(s.walls).toBeTruthy()
		expect(s.orbit.pan).toBeTruthy()
		const { x0, x1, z0, z1 } = s.walls!

		const orbit = new Orbit(s.orbit)
		const field = new FieldLayer(orbit)
		const observe = new ObserveLayer(orbit)
		const hero = { x: 0, y: 0, z: 6.6 }

		for (const pushX of [-1, 0, 1]) {
			for (const pushZ of [-1, 0, 1]) {
				for (const yaw of [-2, -0.8, 0, 0.8, 2]) {
					for (const zoom of [0.5, 1, 1.4]) {
						orbit.reset()
						orbit.turn(yaw, 0.2)
						orbit.release()
						orbit.zoom(zoom)
						orbit.push = { x: pushX, z: pushZ }
						for (let i = 0; i < 30; i++) orbit.step(0.1, false)
						for (const layer of [field, observe]) {
							const { pos } = layer.shot({ hero })
							expect(pos.x).toBeGreaterThanOrEqual(x0)
							expect(pos.x).toBeLessThanOrEqual(x1)
							expect(pos.z).toBeGreaterThanOrEqual(z0)
							expect(pos.z).toBeLessThanOrEqual(z1)
						}
					}
				}
			}
		}

		// 防守與近身對戰鏡頭同樣夾在主坑道 ±4.4 岩壁內
		const guard = BossCine.guardCam({ x: 2.6, y: 0, z: 5.2 }, 1.78, 0, 0)
		expect(Math.abs(guard.pos.x)).toBeLessThan(x1)
		const sight = { crowd: () => 0, clear: (p: { y: number }) => p.y }
		const duel = new Duel({ x: 2.4, z: 5 }, { x: 0, z: -1 }, 1.55, sight)
		expect(Math.abs(duel.inside({ x: 9, y: 1.5, z: 4 }).x)).toBeLessThan(x1)
	})

	it('sealed_relics.glb 含四件流程工廠裝飾資產，RelicPiece 可由純資料複用並隨階段收起側洞／後段擺設', async () => {
		expect(readFileSync(RELICS_PATH).byteLength).toBeLessThanOrEqual(2.8 * 1024 * 1024)
		const relics = await loadHero('sealed_relics')
		for (const node of [
			'prop_lamp_niche',
			'prop_council_stele',
			'prop_pulley_hoist',
			'prop_cave_bats',
		]) {
			expect(relics.scene.getObjectByName(node), `缺少 ${node}`).toBeTruthy()
		}

		// 驗證場景內核心擺設常駐、側洞與北端擺設於 sealed 階段自動收起
		const { kit, stageRig } = makeKit(0)
		await Promise.all(buildSet(kit, SEALED_SET))
		expect(stageRig.getObjectByName('relic_stele_fore')!.visible).toBe(true)
		expect(stageRig.getObjectByName('relic_stele_north')!.visible).toBe(true)
		expect(stageRig.getObjectByName('relic_niche_alcove_w')!.visible).toBe(true)

		kit.def = { ...SEALED, ...lay(SEALED_LAYOUTS[2].decks) }
		rebuildSet(kit, SEALED_SET)
		expect(stageRig.getObjectByName('relic_stele_fore')!.visible).toBe(true)
		expect(stageRig.getObjectByName('relic_hoist_east')!.visible).toBe(true)
		expect(stageRig.getObjectByName('relic_bats_mid')!.visible).toBe(true)
		expect(stageRig.getObjectByName('relic_stele_north')!.visible).toBe(false)
		expect(stageRig.getObjectByName('relic_niche_alcove_w')!.visible).toBe(false)
		expect(stageRig.getObjectByName('relic_hoist_north_w')!.visible).toBe(false)

		// 證明 RelicPiece 可僅憑資料在任意其他場地複用
		const customRig = new THREE.Group()
		const customPiece = new (class extends RelicPiece {
			model = 'sealed_relics.glb'
			placements = [{ name: 'only_one', node: 'prop_lamp_niche', x: 1, y: 0, z: 2, scope: 'side' }]
			visibleIn(k: { open?: boolean }, scope: string) {
				return scope !== 'side' || Boolean(k.open)
			}
		})()
		// eslint-disable-next-line @typescript-eslint/no-explicit-any
		const dummyKit: any = new SetKit({
			THREE,
			stageRig: customRig,
			open: true,
			load: () => loadHero('sealed_relics'),
		})
		await customPiece.build(dummyKit)
		expect(customRig.getObjectByName('only_one')!.visible).toBe(true)
		dummyKit.open = false
		customPiece.on({ type: 'reshape', kit: dummyKit })
		expect(customRig.getObjectByName('only_one')!.visible).toBe(false)
	})
})
