// 一種材料只登記一次。零件只說名字，不自己填 flat／tint／gain
import { describe, expect, it } from 'vitest'
import { MATTERS, matterOf } from '../client/gfx/matter/index.js'

describe('Matter', () => {
	it('直橋現用的材料都登記了，而且參數跟現在同一份', () => {
		expect(matterOf('flagstone').ink).toEqual({ brush: 1.6, rim: 0.8 })
		expect(matterOf('bridgeRock').ink).toMatchObject({
			flat: 0.5,
			sat: 0.25,
			tint: 0x7d8fb4,
			tintBy: 0.8,
			gain: 0.95,
			brush: 3,
			rim: 0.8,
		})
		expect(matterOf('fieldRock').ink).toMatchObject({
			flat: 0.5,
			sat: 0.25,
			tint: 0x5f78a8,
			tintBy: 0.85,
			gain: 0.8,
		})
		expect(matterOf('pillar').ink).toMatchObject({ tint: 0x9aa3bd, gain: 1.1, rim: 1.4 })
		expect(matterOf('gate').ink).toMatchObject({ tint: 0x7f8dab, gain: 0.85, brush: 9 })
		expect(matterOf('timber').ink).toMatchObject({ gain: 2, brush: 7, rim: 1.4 })
		expect(matterOf('ladder').ink).toMatchObject({ gain: 1.7, brush: 9, rim: 0.8 })
		expect(matterOf('chain').ink).toMatchObject({ gain: 0.5, brush: 8, rim: 1.5 })
		expect(matterOf('earth').id).toBe('earth')
		expect(matterOf('cloth').id).toBe('cloth')
	})

	it('沒登記的名字直接報錯；登記表裡每一種都有 id', () => {
		expect(() => matterOf('nope')).toThrow(/沒有叫/)
		for (const [id, m] of Object.entries(MATTERS)) expect(m.id).toBe(id)
	})
})
