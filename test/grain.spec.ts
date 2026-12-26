import { describe, expect, it } from 'vitest'
import { PERIOD, swell } from '../client/gfx/grain.js'

describe('烘好的立體顆粒', () => {
	const spots = Array.from({ length: 4000 }, (_, i) => [
		(i * 0.731) % PERIOD,
		(i * 1.377) % PERIOD,
		(i * 2.113) % PERIOD,
	])

	it('走一個週期就回到原樣，接得起來', () => {
		for (const [x, y, z] of spots.slice(0, 60)) {
			expect(swell(x + PERIOD, y, z)).toBeCloseTo(swell(x, y, z), 9)
			expect(swell(x, y - PERIOD, z + PERIOD)).toBeCloseTo(swell(x, y, z), 9)
		}
		expect(swell(-1e-9, 3.3, 4.4)).toBeCloseTo(swell(1e-9, 3.3, 4.4), 6)
	})

	it('平均是零，起伏跟原本的立體雜訊同一個大小', () => {
		const v = spots.map(([x, y, z]) => swell(x, y, z)),
			mean = v.reduce((a, b) => a + b) / v.length,
			spread = Math.sqrt(v.reduce((a, b) => a + (b - mean) ** 2, 0) / v.length)
		expect(Math.abs(mean)).toBeLessThan(0.02)
		expect(spread).toBeGreaterThan(0.2)
		expect(spread).toBeLessThan(0.32)
		expect(Math.max(...v.map(Math.abs))).toBeLessThanOrEqual(1)
	})
})
