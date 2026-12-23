// 示範時鐘：畫面、判定、按鍵共用同一條時間，停在該按的瞬間
import { describe, expect, it } from 'vitest'
import { lookOf } from '../client/game/bosses.js'
import { GuardCoach, HoldCoach, TapCoach } from '../client/game/lesson.js'
import { ENCOUNTERS, judgeDefense } from '../src/rules/battle.js'

type Coachy = { advance(el: number, real: number, s: object): number }
/** 每幀 16 毫秒走 real 毫秒 */
const run = (c: Coachy, s: object, real: number, el = 0) => {
	for (let t = 0; t < real; t += 16) el = c.advance(el, 16, s)
	return el
}
const guard = (hits: number[], extra = {}) => ({
	hits,
	results: hits.map(() => null) as (string | null)[],
	heavy: hits.map(() => false),
	feintAt: null,
	...extra,
})

describe('示範時鐘', () => {
	it('停在該按的瞬間，等多久都不會過頭；這時按下一定判定成功', () => {
		const c = new GuardCoach(true, ['parry'])
		const s = guard([1300])
		const el = run(c, s, 60_000)
		expect(el).toBe(1260)
		expect(c.lit(el, s)).toBe('parry')
		expect(c.accepts('parry', el, s)).toBe(true)
		expect(judgeDefense(s.hits, [{ at: el, mode: 'parry' }]).results).toEqual(['parry'])
	})
	it('分頁切走再回來（一幀很長）也不會跳過', () => {
		const c = new GuardCoach(true, ['dodge'])
		expect(c.advance(0, 30_000, guard([1300]))).toBe(1260)
	})
	it('按下之後繼續走，停在下一段', () => {
		const c = new GuardCoach(true, ['parry'])
		const s = guard([1200, 2050], { heavy: [false, true] })
		s.results[0] = 'parry'
		expect(run(c, s, 20_000, 1160)).toBe(2010)
		s.results[1] = 'parry'
		expect(c.advance(2010, 16, s)).toBe(2026)
		expect(c.lit(2010, s)).toBe(null)
	})
	it('示範時太早按、按到沒在教的鍵都不算數；兩種都教時兩種都收，重擊只收格擋', () => {
		const s = guard([1300])
		expect(new GuardCoach(true, ['parry']).accepts('dodge', 1260, s)).toBe(false)
		const c = new GuardCoach(true, ['parry', 'dodge'])
		expect(c.accepts('parry', 900, s)).toBe(false)
		expect(c.accepts('dodge', 1260, s)).toBe(true)
		expect(c.accepts('dodge', 1260, guard([1300], { heavy: [true] }))).toBe(false)
	})
	it('假動作時慢下來，但什麼鍵都不亮', () => {
		const c = new GuardCoach(true, ['parry', 'dodge'])
		const s = guard([1200, 2720], { feintAt: 1900 })
		s.results[0] = 'parry'
		expect(c.lit(1900, s)).toBe(null)
		expect(c.advance(1900, 16, s) - 1900).toBeLessThan(8)
		expect(c.lit(2600, s)).toBe('parry')
	})
	it('實做時照實際速度，不亮鍵；只擋掉這一課不教的鍵', () => {
		const c = new GuardCoach(false, ['dodge'])
		const s = guard([1300])
		expect(run(c, s, 1600)).toBe(1600)
		expect(c.lit(1290, s)).toBe(null)
		expect(c.accepts('dodge', 200, s)).toBe(true)
		expect(c.accepts('parry', 1300, s)).toBe(false)
	})
	it('連拍逐拍停；按住型停在放開的那一刻', () => {
		const tap = { pat: { type: 'tap', beats: [760, 1010], perfect: 75 }, grades: ['perfect'] }
		expect(run(new TapCoach(true), tap, 20_000, 750)).toBe(998)
		const hold = { pat: { type: 'draw', full: 820, perfect: 80 }, waiting: false, released: null }
		const c = new HoldCoach(true)
		expect(run(c, hold, 20_000)).toBe(820)
		expect(c.accepts('release', 500, hold)).toBe(false)
		expect(c.accepts('release', 820, hold)).toBe(true)
		expect(c.lit(0, { ...hold, waiting: true })).toBe('hold')
	})
})

it('每種敵人都有自己的外觀，每一招的斬波不多於段數', () => {
	const kinds = new Map(
		Object.values(ENCOUNTERS).flatMap((b) => b.foes.map(({ foe }) => [foe.id, foe] as const)),
	)
	const seen = [...kinds.values()].map((foe) => {
		const look = lookOf(foe.id)
		// 站在地上的敵人才有落腳的大小，畫面也才用會走動的那一種
		expect(look.walks).toBe(!!foe.body)
		for (const m of foe.moves) {
			const w = look.wavesOf(m.id)
			if (w !== look.anyWave) expect(w.length).toBeLessThanOrEqual(m.hitOffsetsMs.length)
		}
		return look
	})
	expect(new Set(seen).size).toBe(seen.length)
})
