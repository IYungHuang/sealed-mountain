// 一場遭遇戰分成幾幕。一幕的目標達成還不算贏，換到下一幕接著打；最後一幕達成才算贏。
// 沒有分幕的遭遇戰不受影響。
import type { ArenaChange } from './arenaChanges.js'
import type { Goal } from './goals.js'

export interface Act {
	id: string
	/** 這一幕怎樣算打完 */
	goal: Goal
	/** 進入這一幕時依序發生的事：場地、誰進場、誰站起來 */
	enter?: readonly ArenaChange[]
	/** 進入這一幕的演出多長（毫秒）；演完之前敵人不蓄力，AI 也不動 */
	curtain?: number
}

export const CURTAIN_MS = 4000
export const curtainOf = (act: Act): number => act.curtain ?? CURTAIN_MS
