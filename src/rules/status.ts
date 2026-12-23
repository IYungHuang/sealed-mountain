// 身上的狀態。房間裡只存 { id, left }，行為寫在這裡的登錄表；新增一種狀態就是多一個子類別。
export type StatusId = 'frozen' | 'thawed'

/** 存在房間裡、會送到前端的部分 */
export interface StatusState {
	id: StatusId
	/** 還剩幾回合；null 是用掉才消失 */
	left: number | null
}
/** 能帶狀態的人或魔王 */
export interface StatusHost {
	statuses: StatusState[]
}

export abstract class StatusEffect {
	abstract readonly id: StatusId
	/** 血條旁的一個字 */
	abstract readonly mark: string
	/** 持續幾回合；null 是用掉才消失 */
	readonly turns: number | null = null
	/** 帶著它的時候，不會再染上哪些狀態 */
	readonly blocks: readonly StatusId[] = []
	/** 下一次出手打幾段 */
	strikes(n: number): number {
		return n
	}
	/** 消失之後接著變成什麼 */
	readonly then: StatusId | null = null
}

/** 凍結：下一個多段招式少一段，用掉就解除 */
class Frozen extends StatusEffect {
	readonly id = 'frozen'
	readonly mark = '凍'
	override readonly then = 'thawed'
	override strikes(n: number): number {
		return n > 1 ? n - 1 : n
	}
}
/** 剛解凍：下一個我方回合凍不住他 */
class Thawed extends StatusEffect {
	readonly id = 'thawed'
	readonly mark = '抗'
	// 出手時加上，隨即進入我方回合先扣 1
	override readonly turns = 2
	override readonly blocks = ['frozen'] as const
}

export const STATUSES: Record<StatusId, StatusEffect> = {
	frozen: new Frozen(),
	thawed: new Thawed(),
}

export const hasStatus = (h: StatusHost, id: StatusId): boolean =>
	h.statuses.some((s) => s.id === id)
/** 加上狀態後的清單；被擋下就原樣回傳。不改動傳入的資料，推算與正式結算共用 */
export function withStatus(list: readonly StatusState[], id: StatusId): StatusState[] {
	if (list.some((s) => STATUSES[s.id].blocks.includes(id))) return [...list]
	return [...list.filter((s) => s.id !== id), { id, left: STATUSES[id].turns }]
}
export function addStatus(h: StatusHost, id: StatusId): void {
	h.statuses = withStatus(h.statuses, id)
}
export function endStatus(h: StatusHost, id: StatusId): void {
	if (!hasStatus(h, id)) return
	h.statuses = h.statuses.filter((s) => s.id !== id)
	const next = STATUSES[id].then
	if (next) addStatus(h, next)
}
/** 過一回合 */
export function tickStatuses(h: StatusHost): void {
	for (const s of h.statuses) if (s.left !== null) s.left -= 1
	for (const s of h.statuses.filter((s) => s.left !== null && s.left <= 0)) endStatus(h, s.id)
}
/** 出手段數經過所有狀態後還剩幾段 */
export const strikesWith = (h: StatusHost, n: number): number =>
	h.statuses.reduce((k, s) => STATUSES[s.id].strikes(k), n)
/** 這次出手用掉了哪些狀態 */
export function spendStrikes(h: StatusHost, n: number): void {
	for (const { id } of [...h.statuses]) if (STATUSES[id].strikes(n) < n) endStatus(h, id)
}
