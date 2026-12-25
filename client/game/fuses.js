// 還剩多少時間：敵人身上的光、地上的範圍、招名、選招環、行動列、心跳，全部讀這裡的同一組引信。
import { chargeOf, fuseOf, graceOf, livingFoes } from '../../src/rules/battle.js'

/** 剩多少毫秒算最後一段：吸氣、定格都從這裡開始 */
export const BRINK_MS = 3000
/** 蓄到幾成進入第 1、2 段 */
export const STEPS = [0.3, 0.6]
/** 從容時沒有人在催，只有逾時前這麼久才提醒 */
export const GRACE_SHOWN_MS = 10_000

/** 0 放鬆、1 盯上、2 發怒、3 要出手了 */
export function stageOf(charge, left) {
	if (charge <= 0) return 0
	if (left <= BRINK_MS) return 3
	return STEPS.filter((s) => charge >= s).length
}

/** 每個敵人的引信：{ id, k（燒掉幾成 0～1）, left（剩幾毫秒）, stage } */
export function fusesOf(room, now) {
	const grace = graceOf(room, now)
	return livingFoes(room).map(({ id, echo }, i, foes) => {
		if (grace !== null) {
			const k = Math.max(0, Math.min(1, 1 - grace / GRACE_SHOWN_MS))
			return { id, echo, k, left: grace, stage: k > 0 ? (grace <= BRINK_MS ? 3 : 2) : 0 }
		}
		const k = chargeOf(room, foes[i], now),
			left = fuseOf(room, foes[i], now)
		return { id, echo, k, left, stage: stageOf(k, left) }
	})
}

/** 最急的一條；沒有人在蓄力回傳 null */
export const mostUrgent = (fuses) =>
	fuses.reduce((a, b) => (b.k > 0 && (!a || b.left < a.left) ? b : a), null)
