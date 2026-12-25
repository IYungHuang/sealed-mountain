import { describe, expect, it } from 'vitest'
// @ts-ignore 用戶端是 JS
import { LIVERIES as RAW, Livery } from '../client/game/livery.js'
import { HEROES } from '../src/rules/heroes.js'
import { loadHero } from './helpers.js'

const LIVERIES = RAW as any[]

describe('衣服', () => {
	it('每位英雄一套，模型都在', async () => {
		expect(LIVERIES).toHaveLength(HEROES.length)
		for (const l of LIVERIES)
			expect((await loadHero(l.file.replace('.glb', ''))).scene).toBeTruthy()
	})
	it('待機不亮；起手只有徽記，出手時內裡才亮，之後退掉', () => {
		const worn = LIVERIES[0].wear()
		const { crest, lining } = worn.flare
		const run = (ms: number, beat: any) => {
			for (let t = 0; t < ms; t += 16) worn.step(16, beat && { ...beat, t: beat.t + t })
		}
		run(500, null)
		expect(crest.value).toBe(0)
		run(900, { t: 0, impactT: null })
		expect(crest.value).toBeGreaterThan(1)
		expect(lining.value).toBeLessThan(0.1)
		run(300, { t: 900, impactT: 900 })
		expect(lining.value).toBeGreaterThan(1)
		run(3000, null)
		expect(crest.value).toBeLessThan(0.02)
	})
	it('同一套衣服兩個人穿，各亮各的', () => {
		const a = LIVERIES[0].wear(),
			b = LIVERIES[0].wear()
		a.step(200, { t: 500, impactT: null })
		expect(b.flare.crest.value).toBe(0)
	})
	it('沒有會亮的部位就什麼都不做', () => {
		const worn = new Livery().wear()
		expect(() => worn.step(16, { t: 0, impactT: null })).not.toThrow()
	})
	it.each([
		['hero_knight', 'hero_knight_courier'],
		['hero_mage', 'hero_mage_timer'],
		['hero_archer', 'hero_archer_warden'],
	])('%s 改裝沒有動到骨架與動作', async (from, to) => {
		const [before, after] = [await loadHero(from), await loadHero(to)]
		const clips = (m: any) => m.animations.map((a: any) => [a.name, a.duration, a.tracks.length])
		// 走路是改裝之後才加的，原本的模型沒有；其餘要一模一樣
		const added = ['Walk']
		expect(clips(after).filter(([name]: [string]) => !added.includes(name))).toEqual(clips(before))
	})
})
