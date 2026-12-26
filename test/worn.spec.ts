import { describe, expect, it } from 'vitest'
import { Damp, Lane, Litter, Ruts, Wear, wearMask } from '../client/gfx/matter/worn.js'

const line: [number, number][] = [
	[0, -5],
	[0, 5],
]

describe('地面用過的痕跡', () => {
	it('抽象類別不能直接用', () => {
		expect(() => new Wear(line, { half: 1 })).toThrow()
		expect(() => Wear.leave({} as never, 0 as never, 0 as never)).toThrow()
	})

	it('路中間最重，離開寬度就沒有', () => {
		const lane = new Lane(line, { half: 1, power: 0.8 })
		expect(lane.weigh(0, 0)).toBeCloseTo(0.8, 1)
		expect(lane.weigh(2, 0)).toBe(0)
		expect(lane.weigh(0, 7)).toBe(0)
	})

	it('車轍在輪子壓的地方，不在正中間', () => {
		const ruts = new Ruts(line, { half: 0.15, gauge: 0.6 })
		expect(ruts.away(0.6, 0)).toBeCloseTo(0)
		expect(ruts.away(0, 0)).toBeCloseTo(0.6)
	})

	it('一種痕跡一個色版，同一種的合在一起', () => {
		const box = [-2, -2, 2, 2]
		const { kinds, data } = wearMask(
			[
				new Lane(line, { half: 0.8 }),
				new Damp(
					[
						[1.8, -5],
						[1.8, 5],
					],
					{ half: 0.5 },
				),
				new Lane(
					[
						[-5, 1.5],
						[5, 1.5],
					],
					{ half: 0.4 },
				),
			],
			box,
		)
		expect(kinds).toEqual([Lane, Damp])
		const at = (x: number, z: number, c: number) =>
			data[(Math.floor(((z + 2) / 4) * 512) * 512 + Math.floor(((x + 2) / 4) * 512)) * 4 + c]
		expect(at(0, 0, 0)).toBeGreaterThan(200)
		expect(at(1.8, 0, 1)).toBeGreaterThan(200)
		expect(at(-1.5, 1.5, 0)).toBeGreaterThan(200)
		expect(at(-1.5, -1, 0) + at(-1.5, -1, 1)).toBe(0)
		expect(new Litter(line, { half: 1 }).weigh(0, 0)).toBeGreaterThan(0.9)
	})
})
