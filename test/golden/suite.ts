import { expect, it } from 'vitest'
import golden from './trace.json'
import { PARTIES, trace } from './trace.js'

/** 每種打法一個檔，vitest 會同時跑 */
export const goldenSuite = (policy: string) =>
	it.each(PARTIES)(
		`${policy} %i 真人 %i AI：整場結果與紀錄一致`,
		(players, bots) =>
			expect(trace(policy, players, bots)).toBe(
				(golden as Record<string, string>)[`${policy} ${players}+${bots}`],
			),
		240_000,
	)
