// 站在高處的敵人：第一次看到就在上面；自己跳的先提一下，失足的直直摔；落地只震一次
import { describe, expect, it } from 'vitest'
import { Perch } from '../client/game/perch.js'

const AT = { x: -6.6, z: -3.2 }
const TO = { x: -4.6, z: -3.4 }
function fall(hurt: boolean) {
	const p = new Perch()
	p.follow(3, AT, AT, 0, false)
	p.follow(0, AT, TO, 0, hurt)
	const seen = []
	for (let i = 0; i < 200 && p.falling; i++) seen.push(p.step(16))
	return { p, seen }
}

describe('高處的敵人', () => {
	it('第一次看到就站在上面；屋頂本身有高度的不重複墊高', () => {
		const p = new Perch()
		p.follow(1.5, AT, AT, 1.5, false)
		expect(p.falling).toBe(false)
		expect(p.over(1.5)).toBe(0)
		expect(p.over(0)).toBe(1.5)
	})
	it.each([false, true])('下來之後站在規則說的地方，落地只震一次（失足：%s）', (hurt) => {
		const { p, seen } = fall(hurt)
		expect(p.falling).toBe(false)
		expect(seen.at(-1)).toMatchObject(TO)
		expect(seen.at(-1)!.y).toBeCloseTo(0, 6)
		expect(seen.filter((s) => s.landed)).toHaveLength(1)
		expect(p.over(0)).toBe(0)
	})
	it('自己跳的先往上提，失足的一路往下', () => {
		expect(Math.max(...fall(false).seen.map((s) => s.y))).toBeGreaterThan(3)
		const ys = fall(true).seen.map((s) => s.y)
		expect(ys.every((y, i) => !i || y <= ys[i - 1])).toBe(true)
	})
	it('出招躍下來的，落地就不在高處了', () => {
		const p = new Perch()
		p.follow(3, AT, AT, 0, false)
		p.leave(0.5)
		expect(p.over(0)).toBe(1.5)
		p.leave(1)
		expect(p.over(0)).toBe(0)
	})
})
