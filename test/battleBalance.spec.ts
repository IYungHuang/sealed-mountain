import { describe, expect, it } from 'vitest'
import { POLICIES, simulate } from './battleBalance.js'

// 固定習慣不可勝過看局勢：勝率不輸（容許抽樣誤差），而且打得更快
describe.each([1, 2, 4])('%i 人平衡', (players) => {
	it('看局勢最好，站樁明顯較差', () => {
		const run = (k: string) => simulate(POLICIES[k], 0.6, { players, n: 60 })
		const best = run('mixed')
		for (const k of Object.keys(POLICIES).filter((k) => k !== 'mixed')) {
			const r = run(k)
			expect(r.win, k).toBeLessThanOrEqual(best.win + 0.03)
			if (r.win > best.win - 0.05) expect(r.turns, k).toBeGreaterThan(best.turns * 1.1)
		}
		expect(run('neverMove').win).toBeLessThan(best.win - 0.4)
		// 走位要分散：沒有一塊地占掉一半以上的時間
		expect(Math.max(...Object.values(best.zones))).toBeLessThan(0.5)
	})
})
