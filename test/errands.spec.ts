import { describe, expect, it } from 'vitest'
import { tallySpots } from '../client/game/errands.js'
import { PER_SPOT, sprawl } from '../client/game/roots.js'
import { shapeVec } from '../client/game/terrain.js'
import type { Shape } from '../src/rules/arena.js'

const slab = (x: number): Shape => ({ type: 'slab', x, z: 0, hx: 2, hz: 5 })
const spots = (...shapes: Shape[]) =>
	tallySpots(
		{ x: 0, z: -4 },
		shapes.map((s) => ({ move: 'x', shapes: [s] })),
	)

describe('行程的刻痕', () => {
	it('刻在要打的那一塊裡面', () => {
		const [a] = spots(slab(-2))
		expect(Math.abs(a.x + 2)).toBeLessThan(2)
		expect(a.z).toBeGreaterThan(0)
		expect(a.z).toBeLessThan(5)
	})
	it('同一塊地排了兩次、三次，刻痕各有各的位置', () => {
		for (const n of [2, 3]) {
			const all = spots(...Array.from({ length: n }, () => slab(-2)))
			for (let i = 1; i < n; i++)
				for (let k = 0; k < i; k++)
					expect(Math.hypot(all[i].x - all[k].x, all[i].z - all[k].z)).toBeGreaterThan(1.6)
		}
	})
	it('有東西立在那裡就往裡面讓，不會被擋住', () => {
		const prop = { x: -2, z: 4, standing: true }
		const errands = [{ move: 'x', shapes: [slab(-2)] }]
		const at = (props: object[]) => tallySpots({ x: 0, z: -4 }, errands, props)[0]
		expect(at([{ ...prop, standing: false }]).z).toBe(4)
		expect(4 - at([prop]).z).toBeGreaterThan(1.6)
	})
	it('不躲在畫面底下的按鈕後面；真的沒地方才放過去', () => {
		const errands = [{ move: 'x', shapes: [slab(-2)] }]
		const at = (front: number) => tallySpots({ x: 0, z: -4 }, errands, [], front)[0]
		expect(at(3).z).toBeLessThanOrEqual(3)
		expect(at(-9).z).toBe(4)
	})
	it('長方形的範圍，著色器認得出來也解得回去', () => {
		const [k, x, z, hz] = shapeVec({ type: 'slab', x: 1, z: -2, hx: 4.4, hz: 1.9 }, {})
		expect([k - 10, x, z, hz]).toEqual([expect.closeTo(4.4), 1, -2, 1.9])
	})
})

describe('根鬚', () => {
	it('每次重畫都一樣，根尖不離開規則的範圍太遠', () => {
		for (let n = 0; n < PER_SPOT; n++) {
			const g = sprawl(3.7, n, 2)
			expect(sprawl(3.7, n, 2)).toEqual(g)
			const tip = Math.hypot(g.x + Math.cos(-g.yaw) * g.long, g.z + Math.sin(-g.yaw) * g.long)
			expect(tip).toBeLessThan(2.4)
		}
	})
})
