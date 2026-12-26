import { describe, expect, it } from 'vitest'
import { Shallows } from '../client/water/shallows.js'

const pool = (more = {}) => new Shallows({ box: [0, 0, 6, 6], cell: 0.2, ...more })
const run = (s: Shallows, seconds: number) => {
	for (let i = 0; i < seconds * 60; i++) s.step(1 / 60)
}
const energy = (s: Shallows) => s.h.reduce((sum: number, h: number) => sum + h * h, 0)

describe('淺水', () => {
	it('漣漪照深度決定的速度往外走', () => {
		const s = pool({ depth: 0.2, calm: 9 })
		s.strike({ x: 1, z: 3 }, { r: 0.4, push: 1 })
		// 波速 √(g·0.2) ≈ 1.4 公尺／秒：3 公尺外一秒時還沒到，三秒內會到
		run(s, 1)
		expect(Math.abs(s.height({ x: 4.5, z: 3 })!)).toBeLessThan(0.0015)
		let most = 0
		for (let i = 0; i < 120; i++) {
			s.step(1 / 60)
			most = Math.max(most, Math.abs(s.height({ x: 4.5, z: 3 })!))
		}
		expect(most).toBeGreaterThan(0.002)
	})
	it('打進去的水不會越積越高，沒人碰就平靜下來', () => {
		const s = pool()
		for (let i = 0; i < 300; i++) {
			s.strike({ x: 3, z: 3 }, { push: 0.8, foam: 0.1 })
			s.step(1 / 60)
		}
		const mean = s.h.reduce((a: number, b: number) => a + b, 0) / s.h.length
		expect(Math.abs(mean)).toBeLessThan(0.002)
		const busy = energy(s)
		run(s, 12)
		expect(energy(s)).toBeLessThan(busy * 0.001)
	})
	it('水流帶著白沫走；水源停了就留在原地慢慢消', () => {
		const middle = (s: Shallows) => {
			let sum = 0,
				at = 0
			s.foam.forEach((f: number, i: number) => {
				sum += f
				at += f * (Math.floor(i / s.cols) + 0.5) * s.dz
			})
			return at / sum
		}
		const s = pool({ flow: () => [0, 0.5], fizz: 5 })
		s.strike({ x: 3, z: 1 }, { push: 0, foam: 1 })
		run(s, 3)
		expect(middle(s)).toBeCloseTo(2.5, 0)
		s.pull = 0
		const here = middle(s)
		run(s, 2)
		expect(middle(s)).toBeCloseTo(here, 1)
	})
	it('不是水的地方打不出水花', () => {
		const s = pool({ inside: (x: number) => x > 2 })
		s.strike({ x: 1, z: 3 }, { push: 2, foam: 1 })
		expect(energy(s)).toBe(0)
		expect(s.height({ x: 1, z: 3 })).toBeNull()
	})
	it('卡住很久再回來也不會爆開', () => {
		const s = pool({ depth: 50 })
		s.strike({ x: 3, z: 3 }, { push: 5 })
		for (let i = 0; i < 200; i++) s.step(3)
		expect(s.h.every((h: number) => Math.abs(h) <= 1)).toBe(true)
	})
})
