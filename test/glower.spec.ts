// 眼神：顏色只說牠多急，階段用亮度與睜眼的數量說；倒下就全部閉上
import { describe, expect, it } from 'vitest'
import { Glower } from '../client/game/glower.js'
import { EyeSocket, FixedSocket } from '../client/gfx/eyeshine.js'
import { ShaftFlock } from '../client/set/shaft.js'

const settle = (now: { stage: number; late: boolean; over: boolean }) => {
	const g = new Glower()
	for (let i = 0; i < 400; i++) g.step(16, now)
	return g
}
const calm = { late: false, over: false }

describe('眼神', () => {
	it('四段顏色都不同，越急越亮，睜開的越多', () => {
		const all = [0, 1, 2, 3].map((stage) => settle({ stage, ...calm }))
		expect(new Set(all.map((g) => g.shine.color.value.getHexString())).size).toBe(4)
		for (let i = 1; i < 4; i++) {
			expect(all[i].shine.power.value).toBeGreaterThan(all[i - 1].shine.power.value)
			expect(all[i].watching).toBeGreaterThan(all[i - 1].watching)
		}
	})
	it('後段只加亮、全部睜開，顏色不變', () => {
		const early = settle({ stage: 1, ...calm }),
			late = settle({ stage: 1, late: true, over: false })
		expect(late.shine.color.value.getHex()).toBe(early.shine.color.value.getHex())
		expect(late.shine.power.value).toBeGreaterThan(early.shine.power.value)
		expect(late.watching).toBe(1)
	})
	it('倒下之後沒有一隻睜著', () => {
		const g = settle({ stage: 0, late: true, over: true })
		expect(g.watching).toBe(0)
		expect(g.shine.power.value).toBeLessThan(0.05)
	})
	it('EyeSocket 是抽象的', () => {
		expect(() => new (EyeSocket as any)()).toThrow()
		expect(
			new FixedSocket({ eyes: [], ahead: { x: 0, y: 0, z: 1 }, radius: 1, pixels: 3 }).count,
		).toBe(1)
	})
})
describe('井壁上的鳥', () => {
	it('只看不下場的那一群另外停，不佔下場那群的位置', () => {
		const f = new ShaftFlock(),
			key = (p: { x: number; y: number; z: number }) => [p.x, p.y, p.z].join(),
			a = f.roost(),
			b = f.gallery()
		expect(a.count).toBe(24)
		expect(b.count).toBeGreaterThan(40)
		const mine = new Set(a.perches.map(key))
		expect(b.perches.some((p: any) => mine.has(key(p)))).toBe(false)
	})
})
