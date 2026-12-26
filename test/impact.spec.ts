// 重的東西落地與敵人走路：誰都收得到、只收一次、最後都會停
import { describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three/webgpu'
// @ts-expect-error three 沒有附型別宣告
import { uniform } from 'three/tsl'
import { makeEmber } from '../client/gfx/ink.js'
import { BossCine } from '../client/game/core.js'
import { CameraRattle, ImpactField, Receiver, Shock } from '../client/game/impact.js'
import { lookOf } from '../client/game/bosses.js'
import { Walker } from '../client/game/foes.js'

class Ear extends Receiver {
	heard: number[] = []
	constructor(readonly at: { x: number; z: number }) {
		super()
	}
	where() {
		return this.at
	}
	take(_s: Shock, felt: number) {
		this.heard.push(felt)
	}
}

describe('震動', () => {
	it('近的先到、比較重，每次只到一次', () => {
		const near = new Ear({ x: 0, z: 1 }),
			far = new Ear({ x: 0, z: 12 }),
			field = new ImpactField([near, far])
		field.strike(new Shock({ at: { x: 0, z: 0 }, power: 1 }))
		field.step(20)
		expect(near.heard).toHaveLength(1)
		expect(far.heard).toHaveLength(0)
		for (let i = 0; i < 40; i++) field.step(16)
		expect(near.heard).toHaveLength(1)
		expect(far.heard).toHaveLength(1)
		expect(far.heard[0]!).toBeLessThan(near.heard[0]!)
	})
	it('鏡頭先往下沉，下一個格擋圈之前就穩下來', () => {
		const ear = { x: 0, z: 4 },
			cam = new CameraRattle({ ear: () => ear }),
			field = new ImpactField([cam])
		field.strike(new Shock({ at: { x: 1, z: 1 }, power: 1.7 }))
		let low = 0 as number
		const at: number[] = []
		for (let t = 0; t < 900; t += 16) {
			field.step(16)
			low = Math.min(low, cam.y ?? 0)
			at.push(cam.y ?? 0)
		}
		expect(low).toBeLessThan(-0.08)
		expect(low).toBeGreaterThan(-0.4)
		expect(Math.max(...at.slice(38).map(Math.abs))).toBeLessThan(0.02)
	})
	it('Receiver 是抽象的', () => {
		expect(() => new (Receiver as unknown as new () => Receiver)()).toThrow()
	})
})

describe('重的兵器', () => {
	const heft = lookOf('gaffer').heft
	const none = (h: number[]) => h.map(() => null)
	const pose = (el: number, hits: number[], results: (string | null)[] = none(hits)) =>
		BossCine.bossPose(el, hits, results, none(hits), undefined, heft)!

	it('砸到人的那一格仍然準時', () => {
		for (const hits of [[1000, 1800], [1400], [900, 1600, 2400]])
			hits.forEach((h, i) => {
				expect(pose(h, hits)).toMatchObject({ hit: i, clip: 'Strike', lead: 0 })
				expect(pose(h, hits).clipT).toBeCloseTo(0.267, 3)
			})
	})
	it('舉得早、收得慢，中間不倒退', () => {
		expect(pose(450, [1400]).clip).toBe('Windup')
		expect(pose(2300, [1400]).clip).toBe('Strike')
		expect(pose(2600, [1400])).toBeNull()
		let last = 0
		for (let el = 1140; el < 2440; el += 8) {
			const t = pose(el, [1400]).clipT
			expect(t).toBeGreaterThanOrEqual(last - 1e-6)
			last = t
		}
	})
	it('沒有份量的人跟以前一模一樣', () => {
		for (let el = 0; el < 2600; el += 16)
			expect(
				BossCine.bossPose(el, [900, 1700], none([1, 2]), none([1, 2]), undefined, null),
			).toEqual(BossCine.bossPose(el, [900, 1700], none([1, 2]), none([1, 2])))
	})
	it('越大越重，吐氣不震', () => {
		expect(lookOf('gaffer').forceOf('crack', true)).toBeGreaterThan(
			lookOf('miner').forceOf('swing') * 4,
		)
		expect(lookOf('miner').forceOf('cough')).toBe(0)
	})
})

describe('敵人走路', () => {
	const make = (shocks: { kind: string }[] = []) =>
		new Walker({
			THREE,
			id: 'gaffer',
			look: lookOf('gaffer'),
			at: { x: 0, z: 0 },
			parent: new THREE.Group(),
			hit: uniform(new THREE.Color()),
			ember: makeEmber(),
			lift: () => 0,
			under: () => 0,
			fx: { sparks() {}, smoke() {} },
			onImpact: (s: { kind: string }) => shocks.push(s),
		} as never)
	const frame = (over: object = {}) => ({
		dv: 16,
		time: 0,
		shakeT: 0,
		red: false,
		strike: null,
		el: 0,
		since: -1,
		reel: 0,
		facing: 0,
		spot: { x: 0, z: 0 },
		stage: 0,
		phase: 0,
		steps: 0,
		path: [] as { x: number; z: number }[],
		...over,
	})
	const dash = (el: number) => ({
		strike: {
			id: 'drag',
			hits: [1300],
			results: [null],
			at: [null],
			aim: { x: 0, z: 4 },
			land: { x: 0, z: 4, airborne: false },
			shapes: [],
		},
		el,
	})

	it('剛進場不補演以前走過的路', () => {
		const a = make()
		a.step(frame({ steps: 3, path: [{ x: 0, z: 3 }] }))
		expect(a.walking).toBe(false)
	})
	it('沿著路走到，一步一震，走完就停', () => {
		const shocks: { kind: string }[] = [],
			a = make(shocks)
		a.step(frame())
		const go = { steps: 1, path: [{ x: 0, z: 3 }], spot: { x: 0, z: 3 } }
		let last = 0
		for (let i = 0; i < 160; i++) {
			a.step(frame(go))
			expect(a.at.z).toBeGreaterThanOrEqual(last - 1e-6)
			expect(a.at.z - last).toBeLessThan(0.2)
			last = a.at.z
		}
		expect(a.at.z).toBeCloseTo(3, 1)
		expect(a.walking).toBe(false)
		expect(shocks.filter((s) => s.kind === 'step').length).toBeGreaterThan(1)
	})
	it('衝刺完那一刻才知道要走：從落地的地方走起，不跳回原點', () => {
		const a = make()
		a.step(frame())
		for (let el = 0; el < 1700; el += 16) a.step(frame(dash(el)))
		const landed = a.at.z
		expect(landed).toBeGreaterThan(3.5)
		const go = { steps: 1, path: [{ x: 2, z: 4 }], spot: { x: 2, z: 4 } }
		for (let i = 0; i < 260; i++) {
			const { x, z } = a.at
			a.step(frame(go))
			expect(Math.hypot(a.at.x - x, a.at.z - z)).toBeLessThan(0.2)
		}
		expect(a.at.x).toBeCloseTo(2, 1)
	})
	it('走到一半又要出手：趕完剩下的路，不瞬移', () => {
		const a = make()
		a.step(frame())
		const go = { steps: 1, path: [{ x: 0, z: 3 }], spot: { x: 0, z: 3 } }
		for (let i = 0; i < 20; i++) a.step(frame(go))
		expect(a.walking).toBe(true)
		const hit = { ...dash(0).strike, id: 'swing', land: null, aim: { x: 0, z: 6 } }
		for (let el = 0; el < 700; el += 16) {
			const { z } = a.at
			a.step(frame({ ...go, strike: hit, el }))
			expect(Math.abs(a.at.z - z)).toBeLessThan(0.45)
		}
		expect(a.walking).toBe(false)
		expect(a.at.z).toBeCloseTo(3, 1)
	})
})
