// 羽毛：盪著落下、落在地上、掉進井裡就收掉、風與震動帶得動；預兆兩個可能的範圍一樣對待
import { describe, expect, it, vi } from 'vitest'
import { Moult } from '../client/set/moult.js'
import { Plumes } from '../client/set/plumes.js'
import { ShaftMoult } from '../client/set/shaft.js'

const run = (p: Plumes, s: number) => {
	for (let t = 0; t < s; t += 1 / 60) p.step(1 / 60)
}
const dice = () => {
	let n = 1
	return () => (n = (n * 16807) % 2147483647) / 2147483647
}

describe('羽毛', () => {
	it('慢慢落到地上，躺一會兒後消失', () => {
		const p = new Plumes({ floorAt: () => 0.35, rnd: dice() })
		p.shed({ at: { x: 0, y: 4, z: 0 }, n: 10 })
		run(p, 1)
		expect(p.flying).toBe(10)
		run(p, 11)
		expect(p.flying).toBe(0)
		run(p, 20)
		expect(p.all.some((x) => x.alive)).toBe(false)
	})
	it('沒有地面就掉進井底收掉，不出井', () => {
		const p = new Plumes({ rnd: dice() })
		p.shed({ at: { x: 9, y: 2, z: 9 }, n: 20, kick: 9 })
		p.wind.x = 5
		run(p, 3)
		expect(p.all.every((x) => Math.abs(x.at.x) <= 10.4)).toBe(true)
		run(p, 25)
		expect(p.all.some((x) => x.alive)).toBe(false)
	})
	it('風帶著走；震一下把躺著的揚起來', () => {
		const p = new Plumes({ floorAt: () => 0, rnd: dice() })
		p.wind.x = 2
		p.shed({ at: { x: 0, y: 2, z: 0 }, n: 12, kick: 0 })
		run(p, 1)
		expect(p.all.filter((x) => x.alive).reduce((n, x) => n + x.at.x, 0) / 12).toBeGreaterThan(0.5)
		p.wind.x = 0
		run(p, 6)
		const lying = p.all.filter((x) => x.alive && x.rest !== null).length
		expect(lying).toBeGreaterThan(0)
		p.stir({ x: 0, z: 0 }, 1.5, 20)
		expect(p.flying).toBeGreaterThanOrEqual(lying)
	})
	it('重的不被風吹偏：預兆落在說好的地方', () => {
		const p = new Plumes({ floorAt: () => 0, rnd: dice() })
		p.wind.x = 3.4
		p.shed({ at: { x: 0, y: 5.5, z: 0 }, n: 30, spread: 1.5, kick: 0.1, lift: 0, heft: 0.95 })
		run(p, 6)
		const down = p.all.filter((x) => x.alive && x.rest !== null)
		expect(down.length).toBe(30)
		for (const x of down) expect(Math.hypot(x.at.x, x.at.z)).toBeLessThan(3)
	})
	it('一次掉超過上限只重用舊的', () => {
		const p = new Plumes({ count: 30, rnd: dice() })
		p.shed({ at: { x: 0, y: 5, z: 0 }, n: 100 })
		expect(p.all.filter((x) => x.alive).length).toBe(30)
	})
})
describe('掉羽毛', () => {
	it('Moult 是抽象的', () => {
		expect(() => new (Moult as any)()).toThrow()
	})
	it('只有散羽有預兆；出手前兩個範圍都飄，出手時只剩真的那個', () => {
		const m = new ShaftMoult(),
			seen: number[] = []
		m.shed = ({ at }: any) => void seen.push(at.x)
		const roll = vi.spyOn(Math, 'random').mockReturnValue(0)
		const a = [{ type: 'disc', x: 1, z: 0, r: 1 }],
			b = [{ type: 'disc', x: 2, z: 0, r: 1 }]
		m.omen(0.1, { move: 'rake', a, b, burn: 0.9 } as any)
		m.omen(0.1, { move: 'scatter', a, b, burn: 0.1 } as any)
		expect(seen).toEqual([])
		m.omen(0.1, { move: 'scatter', a, b, burn: 0.9 } as any)
		expect(seen).toEqual([1, 2])
		m.omen(0.1, { move: 'scatter', a, b, burn: 0, hot: true } as any)
		expect(seen).toEqual([1, 2, 1])
		roll.mockRestore()
	})
})
