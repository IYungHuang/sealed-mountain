import { describe, expect, it } from 'vitest'
import { POLICIES, simulate } from './battleBalance.js'

/** 固定習慣不可勝過看局勢；不防守贏不了；四成格擋率要有得打。人數分檔，vitest 會同時跑 */
export function balanceSuite(players: number, n: number, fair: [number, number]) {
	const run = (k: string, skill = 0.6, defend: 'parry' | 'dodge' = 'parry', games = n) =>
		simulate(POLICIES[k], skill, { players, n: games, defend })
	describe(`${players} 人平衡`, () => {
		const best = run('mixed')
		it.each(Object.keys(POLICIES).filter((k) => k !== 'mixed'))('看局勢勝過 %s', (k) => {
			const r = run(k)
			expect(r.win).toBeLessThanOrEqual(best.win + 0.03)
			if (r.win > best.win - 0.05) expect(r.turns).toBeGreaterThan(best.turns * 1.1)
		})
		it('走位要分散：沒有一塊地占掉一半以上的時間', () => {
			expect(Math.max(...Object.values(best.zones))).toBeLessThan(0.5)
		})
		it('完全不防守，光靠走位與元素贏不了', () => {
			for (const k of ['mixed', 'alwaysDodge', 'dodgeCast'])
				expect(run(k, 0).win, k).toBeLessThan(0.2)
		})
		it('四成格擋率的勝率落在目標範圍', () => {
			// 看絕對的勝率，場數太少光是運氣就差一成
			const { win } = run('mixed', 0.4, 'parry', Math.max(n, 80))
			expect(win).toBeGreaterThanOrEqual(fair[0])
			expect(win).toBeLessThanOrEqual(fair[1])
		}, 200_000)
		it('只會閃避不比格擋好', () => {
			expect(run('mixed', 0.6, 'dodge').win).toBeLessThanOrEqual(best.win + 0.03)
		})
	})
}

/** 帶 AI 隊友：他們是幫手，不能替真人打贏 */
export function helperSuite(bots: number, n: number) {
	const run = (k: string, skill: number) =>
		simulate(POLICIES[k], skill, { players: 1, bots, n }).win
	describe(`1 真人＋${bots} AI 平衡`, () => {
		it('站著不動又不擋，AI 帶不贏', () => {
			expect(run('neverMove', 0)).toBeLessThan(0.2)
		})
		it('會走位但完全不擋，輸多贏少', () => {
			expect(run('mixed', 0)).toBeLessThan(0.5)
		})
		it('四成格擋率的勝率落在目標範圍', () => {
			const win = run('mixed', 0.4)
			expect(win).toBeGreaterThanOrEqual(0.45)
			expect(win).toBeLessThanOrEqual(0.92)
		})
	})
}
