// 不是長方形的地：踩不踩得到、路會不會繞過凹進去的角、畫面切成的三角形是不是剛好蓋滿
import { describe, expect, it } from 'vitest'
import { canStand, findPath, onFloor, pathLength, type Vec } from '../src/rules/arena.js'
import { lay } from '../src/rules/decks.js'
import {
	closest,
	encloses,
	heartOf,
	holds,
	nooksOf,
	onRim,
	plot,
	ringOf,
	seams,
	tiles,
} from '../src/rules/outline.js'

/** 缺右上角的 L 形 */
const ELL = plot([
	[0, 0],
	[4, 0],
	[4, 4],
	[2, 4],
	[2, 8],
	[0, 8],
])
/** 接在 L 形東邊的三角形 */
const WEDGE = plot([
	[4, 0],
	[8, 2],
	[4, 4],
])
const area = (r: typeof ELL): number => {
	const { ring, idx } = tiles(r)
	let sum = 0
	for (let i = 0; i < idx.length; i += 3) {
		const [a, b, c] = [ring[idx[i]], ring[idx[i + 1]], ring[idx[i + 2]]]
		sum += ((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) / 2
	}
	return sum
}

describe('外形', () => {
	it('外框裡、邊線外的地方踩不到；邊線上踩得到但不算在裡面', () => {
		expect(holds(ELL, { x: 3, z: 6 })).toBe(false)
		expect(holds(ELL, { x: 1, z: 6 })).toBe(true)
		const rim: Vec = { x: 2, z: 6 }
		expect([holds(ELL, rim), encloses(ELL, rim), onRim(ELL, rim)]).toEqual([true, false, true])
	})

	it('順時針逆時針都一樣', () => {
		const back = plot([...ringOf(ELL)].reverse().map(({ x, z }) => [x, z] as const))
		expect(nooksOf(back)).toEqual(nooksOf(ELL))
		expect(area(back)).toBeCloseTo(24)
	})

	it('三角形剛好蓋滿，不重疊也不漏', () => {
		expect(area(ELL)).toBeCloseTo(24)
		expect(area(WEDGE)).toBeCloseTo(8)
		expect(area({ x0: 0, x1: 3, z0: 0, z1: 2 } as typeof ELL)).toBeCloseTo(6)
	})

	it('代表點一定在裡面；外面的點拉回最近的邊', () => {
		for (const r of [ELL, WEDGE]) expect(encloses(r, heartOf(r))).toBe(true)
		const at = closest(ELL, { x: 3, z: 6 }, 0.1)
		expect(encloses(ELL, at)).toBe(true)
		expect(at.x).toBeCloseTo(1.9, 1)
	})
})

describe('在不規則的地上走', () => {
	const { floor } = lay([
		{ id: 'ell', at: ELL },
		{ id: 'wedge', at: WEDGE },
	])

	it('繞過凹進去的角，不會切過沒有地的地方', () => {
		const from = { x: 1.5, z: 7.5 }
		const to = { x: 6.5, z: 2 }
		const path = findPath(floor, [], from, to)!
		expect(path.length).toBeGreaterThan(1)
		let at = from
		for (const next of path) {
			for (let k = 0; k <= 1; k += 0.05)
				expect(
					onFloor(floor, { x: at.x + (next.x - at.x) * k, z: at.z + (next.z - at.z) * k }),
				).toBe(true)
			at = next
		}
		expect(pathLength(from, path)).toBeLessThan(9)
	})

	it('兩塊相接的邊走得過去；分開的不行', () => {
		expect(seams(ELL, WEDGE).length).toBeGreaterThan(0)
		const far = lay([
			{ id: 'ell', at: ELL },
			{
				id: 'isle',
				at: plot([
					[20, 0],
					[24, 0],
					[22, 4],
				]),
			},
		])
		expect(findPath(far.floor, [], { x: 1, z: 1 }, { x: 22, z: 1 })).toBeNull()
	})

	it('不規則的高台也只能從梯子上去，不能停在邊線上', () => {
		const up = lay([
			{ id: 'ground', at: { x0: -4, x1: 4, z0: -4, z1: 4 } },
			{
				id: 'ledge',
				name: '石台',
				y: 1.5,
				over: true,
				at: plot([
					[-3, -3],
					[3, -3],
					[0, 1],
				]),
				ladders: [{ x: 0, z: -3 }],
			},
		])
		const path = findPath(up.floor, [], { x: 0, z: 3 }, { x: 0, z: -1 })!
		expect(path.some((p) => p.x === 0 && p.z === -3)).toBe(true)
		expect(canStand(up.floor, [], [], { x: 1.5, z: -1 })).toBe(false)
	})
})
