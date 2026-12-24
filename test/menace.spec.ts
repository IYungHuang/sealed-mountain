// 敵人等不及的提醒：越急心跳越密，出手前只吸一次氣
import { describe, expect, it } from 'vitest'
import { FELT, Heartbeat, Inhale, INHALE_MS, Menace } from '../client/game/menace.js'

const foe = (charge: number, of = 20_000, id = 'boss') => ({
	id,
	k: charge,
	left: of * (1 - charge),
})
/** 用固定的蓄力跑一段時間，數響了幾下 */
function beats(charge: number, ms = 10_000) {
	let n = 0
	const m = new Menace([new Heartbeat(() => n++)])
	for (let t = 0; t < ms; t += 16) m.step(16, [foe(charge)], false)
	return n
}

describe('等不及的提醒', () => {
	it('剛開始想的時候完全安靜，之後越來越密', () => {
		expect(beats(FELT)).toBe(0)
		expect(beats(0.6)).toBeGreaterThan(5)
		expect(beats(0.98)).toBeGreaterThan(beats(0.6) * 1.5)
	})

	it('每個敵人每次蓄力只吸一次氣，在出手前兩秒', () => {
		const heard: [string, number][] = []
		let t = 0
		const m = new Menace([new Inhale((id: string) => heard.push([id, t]))])
		for (let round = 0; round < 2; round++)
			for (t = 0; t < 20_000; t += 16)
				m.step(16, [foe(t / 20_000), foe(t / 28_000, 28_000, 'left')], false)
		expect(heard.map((h) => h[0])).toEqual(['boss', 'boss'])
		expect(heard[0][1]).toBeGreaterThanOrEqual(20_000 - INHALE_MS)
		expect(heard[0][1]).toBeLessThan(20_000 - INHALE_MS + 50)
	})

	it('正在演出時不出聲，但畫面的強度照算', () => {
		let n = 0
		const m = new Menace([new Heartbeat(() => n++)])
		for (let t = 0; t < 3000; t += 16) m.step(16, [foe(0.95)], true)
		expect(n).toBe(0)
		expect(m.level).toBeGreaterThan(0.7)
	})
})
