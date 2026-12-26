// 材料放久了的樣子：參數由資料決定，烤出來的顆粒接得起來
import { describe, expect, it } from 'vitest'
import * as aging from '../client/gfx/matter/aging.js'
import { CRUMB_PERIOD, crumble, PERIOD, swell } from '../client/gfx/grain.js'
import { MATTERS } from '../client/gfx/matter/index.js'

const kinds = Object.values(aging).filter(
	(k) => typeof k === 'function' && k.prototype instanceof aging.Aging,
) as unknown as (new (o?: object) => Record<string, unknown>)[]

describe('Aging', () => {
	it('抽象類別不能直接用；每一種都實作了 leave', () => {
		expect(() => new aging.Aging()).toThrow()
		expect(kinds.length).toBeGreaterThan(6)
		for (const K of kinds) expect(K.prototype.leave).not.toBe(aging.Aging.prototype.leave)
	})

	it('呼叫端給的參數不會被預設值蓋掉', () => {
		for (const K of kinds)
			for (const key of ['power', ...Object.keys((K as unknown as { traits: object }).traits)])
				expect(new K({ [key]: 0.123 })[key]).toBe(0.123)
	})

	it('石、木、鐵、布、紙都會老', () => {
		for (const id of [
			'flagstone',
			'townWall',
			'timber',
			'ladder',
			'chain',
			'wrought',
			'pillar',
			'cloth',
			'dyed',
			'sacking',
			'paper',
		])
			expect(MATTERS[id as keyof typeof MATTERS].aged.length).toBeGreaterThan(0)
	})

	it('顆粒的兩端接得起來', () => {
		for (const [x, y, z] of [
			[0.3, 1.7, 2.2],
			[3.9, 0.1, 1.1],
		]) {
			expect(swell(x + PERIOD, y, z)).toBeCloseTo(swell(x, y, z), 6)
			expect(crumble(x, y - CRUMB_PERIOD, z)).toBeCloseTo(crumble(x, y, z), 6)
		}
	})
})
