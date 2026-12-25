// 第 6～10 層礦工住處：地縫跟著規則開、屋子擋到人才讓開、毒氣的畫面與三種敵人的動作都接得上
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { QUARTERS, QUARTERS_LAYOUTS } from '../src/rules/arenas/quarters.js'
import { MINERS } from '../src/rules/bosses/miners.js'
import { joinBossRoom, newBossRoom, settleArena, startBossMatch } from '../src/rules/battle.js'
import { groundOf, layoutOf } from '../src/rules/layout.js'
import { viewOf } from '../client/game/views.js'
import { lookOf } from '../client/game/bosses.js'
import { createMiasma } from '../client/game/miasma.js'
import { NearWalls } from '../client/game/camera/nearWalls.js'
import { matterOf } from '../client/gfx/matter/index.js'
import { VentCracks } from '../client/set/quarters.js'
import { pieceOf } from '../client/set/index.js'

/** GLB 裡的 JSON */
const glb = (file: string) => {
	const raw = readFileSync(`assets/models/${file}`)
	return JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString('utf8'))
}
const layout = (id: string) => ({ ...QUARTERS, ...groundOf(layoutOf(QUARTERS, id)!) })

describe('礦工住處', () => {
	it('布景、材質與換地形的鏡頭都登記過', () => {
		const view = viewOf('quarters')
		expect(view.set.pieces.map((p: { type: string }) => pieceOf(p.type).id)).toContain('housing')
		for (const id of Object.values(view.stone as Record<string, string>))
			expect(matterOf(id).id).toBe(id)
		expect(Object.keys(view.cues)).toEqual(QUARTERS_LAYOUTS.slice(1).map((l) => l.id))
	})
	it('每一處地縫一開始就看得到，冒的時候才亮；重打一場就暗回去', () => {
		const kit = { stageRig: new THREE.Group(), def: layout('low') }
		const piece = new VentCracks()
		piece.build(kit)
		const all = new Set(QUARTERS_LAYOUTS.flatMap((l) => l.springs!.map((s) => `${s.x},${s.z}`)))
		expect(piece.vents.map((v: { key: string }) => v.key).sort()).toEqual([...all].sort())
		const lit = () => {
			piece.step(20_000)
			return piece.vents.filter((v: { lit: { value: number } }) => v.lit.value > 0.99).length
		}
		expect(lit()).toBe(QUARTERS_LAYOUTS[0].springs!.length)
		kit.def = layout('risen')
		piece.on({ type: 'reshape', kit })
		expect(lit()).toBe(all.size)
		kit.def = layout('low')
		piece.on({ type: 'reshape', kit })
		expect(lit()).toBe(QUARTERS_LAYOUTS[0].springs!.length)
	})
	it('屋子只在擋到人的時候讓開，擋到地板不算', () => {
		const house = new THREE.Mesh(new THREE.BoxGeometry(4, 3, 3))
		house.position.y = 1.5
		house.updateMatrixWorld()
		const ground = Array.from({ length: 9 }, (_, i) => ({ x: i * 0.4 - 1.6, y: 0.4, z: -3 }))
		const mats = [{ opacity: 1 }]
		const eye = { x: 0, y: 2, z: 8 }
		const clear = { x: 8, y: 1.3, z: 3 }
		const seen = (people: boolean, foes: object[]) => {
			const w = new NearWalls(THREE, house, [{ object: house, mats, people }], ground)
			w.step([eye], clear, true, true, 0, foes)
			return mats[0].opacity
		}
		expect(seen(false, [])).toBe(0)
		expect(seen(true, [])).toBe(1)
		expect(seen(true, [{ x: 0, y: 1.3, z: -3 }])).toBe(0)
	})
	it('再薄的牆也不會漏掉', () => {
		const wall = new THREE.Mesh(new THREE.BoxGeometry(12, 8, 0.12))
		wall.position.set(0, 4, 6)
		wall.updateMatrixWorld()
		const mats = [{ opacity: 1 }]
		for (const z of [8, 8.13, 8.27, 8.41]) {
			mats[0].opacity = 1
			const w = new NearWalls(THREE, wall, [{ object: wall, mats }], [])
			w.step([{ x: 0, y: 3, z }], { x: 0, y: 1.3, z: 0 }, true, true, 0, [])
			expect(mats[0].opacity, String(z)).toBe(0)
		}
	})
})
describe('毒氣的畫面', () => {
	it('越濃越看得見，散掉就不畫', () => {
		const gas = createMiasma({ count: 2 })
		const deep = () => gas.mesh.geometry.getAttribute('aAt').getW(0)
		const puddle = { x: 1, y: 0.35, z: 2, on: 1, dense: 1 }
		gas.set(0, puddle, 1.1, false)
		const thin = deep()
		gas.set(0, { ...puddle, dense: 3 }, 2.1, false)
		expect(deep()).toBeGreaterThan(thin * 1.5)
		gas.set(0, null, 0, false)
		expect(deep()).toBe(0)
	})
})
describe('礦工、坑馬與領班', () => {
	it.each(MINERS.foes.map((f) => [f.foe.id, f.foe] as const))(
		'%s 的每一招在模型裡都有對應的動作',
		(id, foe) => {
			const look = lookOf(id)
			const clips = glb(look.model).animations.map((a: { name: string }) => a.name)
			for (const name of ['Idle', 'Hit', 'Fall']) expect(clips).toContain(name)
			for (const m of foe.moves)
				m.hitOffsetsMs.forEach((_, i) => {
					const arm = look.arm(m.id, i)
					expect(clips, m.id).toEqual(expect.arrayContaining([`Windup${arm}`, `Strike${arm}`]))
				})
		},
	)
	it('帶頭的比手下高一截', () => {
		expect(lookOf('gaffer').height).toBeGreaterThan(lookOf('miner').height * 1.3)
	})
})
describe('傷兵', () => {
	const open = () => {
		const r = newBossRoom('quarters')
		joinBossRoom(r, { uid: 'a', name: 'a' })
		startBossMatch(r, { uid: 'a', name: 'a' }, 0)
		return r
	}
	const share = (r: ReturnType<typeof open>) =>
		Object.fromEntries(r.foes.map((f) => [f.id, f.hp / f.maxHp]))
	it('第一階段礦工和坑馬各多一隻半血的', () => {
		expect(share(open())).toEqual({ gaffer: 1, miner: 1, horse: 1, miner2: 0.5, horse2: 0.5 })
	})
	it('第二階段倒下的都站起來，傷兵還是半血；還站著的不補血', () => {
		const r = open()
		for (const f of r.foes) if (f.id !== 'gaffer' && f.id !== 'horse2') f.hp = 0
		r.foes[4].hp = 7
		r.foes[0].stage = 1
		settleArena(r)
		const now = share(r)
		expect(now.miner2).toBe(0.5)
		expect(now.miner).toBeCloseTo(0.6, 1)
		expect(now.horse).toBeCloseTo(0.4, 1)
		expect(r.foes[4].hp).toBe(7)
	})
	it('開場誰也不疊在誰身上', () => {
		const { foes } = open()
		for (const a of foes)
			for (const b of foes) if (a !== b) expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(2)
	})
})
