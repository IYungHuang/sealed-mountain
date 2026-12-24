import { describe, expect, it } from 'vitest'
import { lookOf } from '../client/game/bosses.js'
import { rampAt } from '../client/game/ramp.js'
import { Smolder } from '../client/game/smolder.js'

const glow = () => ({ core: { value: 0 }, cracks: { value: 0 }, reach: { value: 0 } })
const spec = {
	color: '#f00',
	stops: [
		{ at: 0, burn: [0, 0, 0] },
		{ at: 2, burn: [2, 4, 1] },
	],
} as const

describe('照進度漸變', () => {
	it('中間照比例，兩頭停住', () => {
		expect(rampAt(spec.stops, 'burn', -1)).toEqual([0, 0, 0])
		expect(rampAt(spec.stops, 'burn', 1)).toEqual([1, 2, 0.5])
		expect(rampAt(spec.stops, 'burn', 9)).toEqual([2, 4, 1])
	})
})
describe('悶燒', () => {
	it('掉一塊就猛地一亮，再暗回來', () => {
		const g = glow()
		const s = new Smolder(spec, g)
		s.step(0.001, 1)
		const calm = g.core.value
		s.kick()
		s.step(0.001, 1)
		expect(g.core.value).toBeGreaterThan(calm * 1.8)
		for (let i = 0; i < 200; i++) s.step(0.03, 1)
		expect(g.core.value).toBeLessThan(calm * 1.2)
	})
	it('門前的石衛越崩越亮、火光越爬越遠', () => {
		const { stops } = (lookOf('herlan') as any).buttress.smolder
		for (let i = 1; i < stops.length; i++)
			for (let k = 0; k < 3; k++) expect(stops[i].burn[k]).toBeGreaterThan(stops[i - 1].burn[k])
	})
})
