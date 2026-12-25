// 守弦槍手：開槍沿著弦、身上的索掛到弦上、階段才長出來的纏弦、倒下才掉的面罩、吊著換位置
import { beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { lookOf } from '../client/game/bosses.js'
import { actorFor, Swinger } from '../client/game/foes.js'
import { boxOf } from '../client/game/pose/dropped.js'
import { FALLEN, SheddingLayer } from '../client/game/pose/shedding.js'
import { along, endOf, Fired } from '../client/game/shots.js'
import { Grown } from '../client/game/trappings.js'
import ENDS from '../client/set/wellStrings.json'
import { STRINGER } from '../src/rules/bosses/stringer.js'
import { WELL_STRINGS } from '../src/rules/arenas/well.js'
import { laneOf } from '../src/rules/strings.js'
import { loadHero } from './helpers.js'

const look = lookOf('stringer') as any
let model: any
let clips: Map<string, number>
beforeAll(async () => {
	model = await loadHero('boss_stringer')
	clips = new Map(model.animations.map((a: any) => [a.name, a.duration]))
})
const env = (more = {}) => ({ THREE, parent: new THREE.Group(), fx: {}, ...more })

describe('槍手的模型', () => {
	it('每一招的每一下、站姿、換位置都有動作，長度相符', () => {
		for (const { id, hitOffsetsMs } of STRINGER.moves)
			for (let i = 0; i < hitOffsetsMs.length; i++)
				for (const p of ['Windup', 'Strike'])
					expect([...clips.keys()]).toContain(p + look.arm(id, i))
		for (const s of [...look.stances, look.swings, look.walk])
			expect(clips.get(s.clip), s.clip).toBeCloseTo(s.length, 2)
	})
	it('槍口、鉤子、捲盤的骨頭都在', () => {
		for (const n of ['HandR', 'Hook', 'Chest', 'Coil', 'Mask', 'Lid', 'Plate'])
			expect(model.scene.getObjectByName(n), n).toBeTruthy()
	})
})

describe('沿弦開槍', () => {
	it('每條弦的射道只撥到自己那條', () => {
		for (const s of WELL_STRINGS) {
			const lane = laneOf(s, 0.8)
			const hit = Object.entries(ENDS).filter(([, w]) => along(lane, w))
			expect(hit.map(([id]) => id)).toEqual([s.id])
		}
	})
	it('往離自己遠的那一頭打', () => {
		const lane = { type: 'slab', x: 0, z: 0, hx: 0.8, hz: 6 }
		expect(endOf(lane, { x: 0, z: -5 })).toEqual([0, 6])
		expect(endOf(lane, { x: 0, z: 5 })).toEqual([0, -6])
	})
	it('每一下只響一聲，掉幀跳過也不漏', () => {
		const heard: string[] = []
		const fired = new Fired(
			{
				at: { x: 0, z: 0 },
				env: env({ fx: { sparks() {}, smoke() {}, sound: (n: string) => heard.push(n) } }),
			} as any,
			{ muzzle: { bone: 'HandR', at: [0, 0, 0] } },
		)
		fired.dress(model.scene)
		const D = { hits: [500, 900], aim: { x: 0, z: 5 }, shapes: [] }
		fired.begin()
		fired.step(D, 499)
		expect(heard).toHaveLength(0)
		fired.step(D, 510)
		fired.step(D, 520)
		expect(heard).toHaveLength(1)
		fired.step(D, 2000)
		expect(heard).toHaveLength(2)
	})
})

describe('身上的東西', () => {
	it('纏弦到第二階段才長出來，重連直接是長好的，再戰收回去', () => {
		const bone = model.scene.getObjectByName('Coil')
		const make = () => {
			const g = new Grown({ env: env() } as any, { bone: 'Coil', phase: 1 })
			g.dress(model.scene)
			return g
		}
		const g = make()
		g.step({ dv: 16, phase: 0 })
		expect(bone.scale.x).toBeLessThan(0.01)
		g.step({ dv: 300, phase: 1 })
		expect(bone.scale.x).toBeGreaterThan(0.1)
		expect(bone.scale.x).toBeLessThan(0.9)
		g.step({ dv: 900, phase: 1 })
		expect(bone.scale.x).toBeCloseTo(1)
		g.step({ dv: 16, phase: 0 })
		expect(bone.scale.x).toBeLessThan(0.01)
		make().step({ dv: 16, phase: 1 })
		expect(bone.scale.x).toBeCloseTo(1)
	})
	it('面罩倒下才掉，整件躺在地上，人再動也不跟著走', () => {
		let landed = 0
		const l = SheddingLayer.create(THREE, model.scene, look.sheds, { onLand: () => landed++ })!
		const mask = model.scene.getObjectByName('Mask')
		const run = (s: number) => {
			for (let t = 0; t < s; t += 1 / 30) {
				l.restore()
				l.step({ dt: 1 / 30, floorY: 0 })
				model.scene.updateMatrixWorld(true)
			}
		}
		l.enter(0)
		run(0.1)
		l.enter(1)
		run(4)
		expect(landed).toBe(2)
		expect(mask.getWorldPosition(new THREE.Vector3()).y).toBeGreaterThan(0.5)
		l.enter(FALLEN)
		run(4)
		expect(landed).toBe(4)
		const lies = mask.getWorldPosition(new THREE.Vector3())
		// 整片都在地面上，而且是躺平的
		const box = boxOf(THREE, model.scene, mask).clone().applyMatrix4(mask.matrixWorld)
		expect(box.min.y).toBeGreaterThan(-0.02)
		expect(box.max.y).toBeLessThan(0.25)
		model.scene.getObjectByName('Head').rotation.x += 0.4
		model.scene.updateMatrixWorld(true)
		run(0.1)
		expect(mask.getWorldPosition(new THREE.Vector3()).distanceTo(lies)).toBeLessThan(0.01)
	})
})

it('換落腳處用盪的，不是走的', () => {
	expect(actorFor(look)).toBe(Swinger)
	expect(actorFor(lookOf('miner'))).not.toBe(Swinger)
})
