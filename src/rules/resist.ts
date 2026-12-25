// 抗性：反應規則先算出「原本會怎樣」，最後才來這裡問這個人實際受多少影響。
// 每一種來源各出一個比例，相加後夾在上下限內，所以先後順序不影響結果，也疊不出免疫。
import type { Element } from './surfaces.js'

/** 擋得了什麼。心智（說服、壓力）不在這裡：那一類只存在伺服器，見 docs/element-bodies.md */
/** wind 是站不站得穩：被吹、被撞開的距離 */
export type ResistKind = Element | 'magic' | 'wind'
/** 正的是抗性，負的是弱點；0.25 是少受四分之一 */
export type Resists = Partial<Record<ResistKind, number>>

export const RESIST_MIN = -0.5
export const RESIST_MAX = 0.75

/** 同一類來源有好幾個時怎麼算 */
abstract class Stack {
	abstract total(list: readonly number[]): number
}
class Sum extends Stack {
	total(list: readonly number[]): number {
		return list.reduce((n, v) => n + v, 0)
	}
}
/** 只算影響最大的那一個 */
class Strongest extends Stack {
	total(list: readonly number[]): number {
		return list.reduce((n, v) => (Math.abs(v) > Math.abs(n) ? v : n), 0)
	}
}
/** 本身、裝備與符文、藥水、增益、減益 */
export const ORIGINS = {
	nature: new Sum(),
	gear: new Sum(),
	potion: new Strongest(),
	boon: new Strongest(),
	bane: new Strongest(),
} satisfies Record<string, Stack>
export interface ResistSource {
	origin: keyof typeof ORIGINS
	resists: Resists
}

export function resistOf(sources: readonly ResistSource[], kind: ResistKind): number {
	let sum = 0
	for (const origin of Object.keys(ORIGINS) as (keyof typeof ORIGINS)[])
		sum += ORIGINS[origin].total(
			sources.filter((s) => s.origin === origin).map((s) => s.resists[kind] ?? 0),
		)
	return Math.max(RESIST_MIN, Math.min(RESIST_MAX, sum))
}
/** 一件事同時牽涉好幾種元素時，各占一份 */
export const resistAll = (
	sources: readonly ResistSource[],
	kinds: readonly ResistKind[],
): number => (kinds.length ? kinds.reduce((n, k) => n + resistOf(sources, k), 0) / kinds.length : 0)

// 沒有門檻：抗性差 1%，傷害與回合就差 1%。血量留到小數一位，回合留到小數兩位，畫面自己取整數
export const roundHp = (n: number): number => Math.round(n * 10) / 10
const roundTurns = (n: number): number => Math.round(n * 100) / 100
/** 抗性過後的傷害 */
export const eased = (dmg: number, resist: number): number =>
	roundHp(Math.round(dmg) * (1 - resist))
/** 抗性過後狀態留幾回合。零頭是最後一回合的份量，見 status.ts 的 heftOf */
export const lasting = (turns: number, resist: number): number => roundTurns(turns * (1 - resist))
