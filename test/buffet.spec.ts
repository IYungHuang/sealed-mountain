// 被風帶走：滑一段、掉下去再被繩子拉回來；位置連續、最後站在規則說的地方
import { describe, expect, it } from 'vitest'
import { Buffet, HookShot, Plunge, Skid } from '../client/game/buffet.js'

const from = { x: 0, z: 4 }
function run(way: Buffet, jump: number) {
	const home = { x: from.x, y: 0, z: from.z }
	const seen = [{ ...home }]
	for (let i = 0; i < 600; i++) {
		const now = way.step(16, home)
		const last = seen.at(-1)!
		expect(Math.hypot(home.x - last.x, home.y - last.y, home.z - last.z)).toBeLessThan(jump)
		seen.push({ ...home })
		if (!now) return seen
	}
	throw new Error('走不完')
}

describe('被風帶走', () => {
	it('Buffet 是抽象的', () => {
		expect(() => new (Buffet as any)({ from, to: from })).toThrow()
	})
	it('滑一段：不離地，停在規則說的地方', () => {
		const seen = run(new Skid({ from, to: { x: 2, z: 4 } }), 0.25)
		expect(seen.at(-1)).toEqual({ x: 2, y: 0, z: 4 })
		expect(Math.min(...seen.map((p) => p.y))).toBe(0)
	})
	it('掉下去：真的沉下去、繩子只繃一次，再回到繫繩柱旁', () => {
		const held: number[] = []
		let taut = 0,
			dropped = 0
		const line = {
			hold: (_p: object, _h: object, slack: number) => held.push(slack),
			drop: () => dropped++,
		}
		const back = { x: 2.6, z: 5.6 }
		const way = new Plunge({
			from,
			to: { x: 1.5, z: 4 },
			post: { x: 2.6, z: 5.8 },
			back,
			line: line as never,
			onTaut: () => taut++,
		})
		const seen = run(way, 0.45)
		expect(Math.min(...seen.map((p) => p.y))).toBeLessThan(-3.5)
		expect(seen.at(-1)).toEqual({ ...back, y: 0 })
		expect(taut).toBe(1)
		expect(dropped).toBe(1)
		expect(held.length).toBeGreaterThan(50)
	})
})

describe('絞盤的鉤索', () => {
	it('飛到牠身上才咬住，只咬一次，之後自己收掉', () => {
		let bites = 0,
			gone = 0
		const ends: { x: number; y: number }[] = []
		const hook = new HookShot({
			line: { stretch: (_a: object, b: any) => ends.push(b), dispose: () => gone++ } as never,
			from: { x: 0, y: 1, z: 0 },
			prey: () => ({ x: 4, y: 5, z: 0 }),
			onBite: () => bites++,
		})
		hook.step(80)
		expect(bites).toBe(0)
		let n = 0
		while (hook.step(16) && n++ < 500);
		expect(bites).toBe(1)
		expect(gone).toBe(1)
		expect(ends.at(-1)).toMatchObject({ x: 4, y: 5 })
	})
})
