import { afterEach, describe, expect, it, vi } from 'vitest'
import { readingTime, Speech, StagedVoice, Voice } from '../client/game/voice.js'
import { VOICES } from '../client/game/voices.js'

const spoken = (v: any, n: number, stage: number, hero = 'mage') =>
	Array.from({ length: n }, () => v.next(stage, hero))

describe('敵人開口', () => {
	afterEach(() => vi.useRealTimers())
	it('抽象的不能直接用', () => {
		expect(() => new Voice()).toThrow()
	})
	it('同一階段說完一輪才重複；沒說過話的階段不出聲', () => {
		const v = new StagedVoice([['a', 'b'], ['c']])
		expect(spoken(v, 3, 0)).toEqual(['a', 'b', 'a'])
		expect(v.next(1, 'mage')).toBe('c')
		expect(new StagedVoice([[]]).next(0, 'mage')).toBeNull()
	})
	it('認得的英雄先聽到說給他的那一句', () => {
		const v = new StagedVoice([['a']], { knight: [['你']] })
		expect(spoken(v, 2, 0, 'knight')).toEqual(['你', 'a'])
	})
	it('每個人每個階段至少六句，都不超過一行', () => {
		for (const [id, v] of Object.entries(VOICES) as any[])
			for (const [i, lines] of v.stages.entries()) {
				expect(new Set(lines).size, `${id} ${i}`).toBeGreaterThanOrEqual(6)
				for (const line of lines) expect(line.length, line).toBeLessThanOrEqual(26)
			}
	})
	it('讀得完就收掉；不會說話的敵人什麼都不顯示', () => {
		vi.useFakeTimers()
		const on = new Set()
		const el = {
			textContent: '',
			classList: { add: (c: string) => on.add(c), remove: (c: string) => on.delete(c) },
		}
		const speech = new Speech(el, { brann: new StagedVoice([['退後。']]) })
		speech.say('horse', 0, 'knight')
		expect(on.size).toBe(0)
		speech.say('brann', 0, 'knight')
		expect([el.textContent, on.has('on')]).toEqual(['退後。', true])
		vi.advanceTimersByTime(readingTime('退後。') + 1)
		expect(on.has('on')).toBe(false)
	})
})
