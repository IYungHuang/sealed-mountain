// 身上的狀態。房間裡只存 { id, left }，行為寫在這裡的登錄表；新增一種狀態就是多一個子類別。
import type { ResistSource } from './resist.js'
import type { Element } from './surfaces.js'

export type StatusId =
	| 'frozen'
	| 'thawed'
	| 'burning'
	| 'oiled'
	| 'wet'
	| 'chilled'
	| 'guarded'
	| 'rallied'
	| 'opened'
	| 'warmed'
	| 'kindled'
	| 'firebrand'
	| 'rimed'
	| 'poisoned'
	| 'proofed'
	| 'envenomed'
	| 'snared'
	| 'mending'
	| 'fleet'
	| 'crusted'
	| 'keen'
	| 'mortared'
	| 'dusted'
	| 'rattled'
	| 'daunted'
	| 'limber'
	| 'caked'
	| 'dazed'
/** 身上最多沾幾種，新的擠掉最舊的；抗性不算 */
export const MAX_STATUSES = 2
/** 各放各的格子：沾上的東西擠不掉增益，喝藥也洗不掉身上的火 */
/** edge 是附在兵器上的，potion 是喝下去的：各只留最新的一種 */
/** coat 是沾在身上的；venom 是滲進身體的，沾別的東西沖不掉 */
export type Shelf = 'coat' | 'venom' | 'boon' | 'bane' | 'potion' | 'edge'
const SOILS: readonly Shelf[] = ['coat', 'venom']
const ROOM: Record<Shelf, number> = {
	coat: MAX_STATUSES,
	venom: 1,
	boon: 2,
	bane: 2,
	potion: 1,
	edge: 1,
}

/** 存在房間裡、會送到前端的部分 */
export interface StatusState {
	id: StatusId
	/** 還剩幾回合，可以有零頭；null 是用掉才消失 */
	left: number | null
	/** 被油助燃：燒得更旺 */
	fed?: boolean
	/** 疊了幾層；沒寫就是不會疊的 */
	stack?: number
	/** 用掉才消失的狀態有多重；沒寫是 1 */
	power?: number
	/** 誰給的（uid）。只給畫面用：守護在每個人腳邊長成施放者的樣子 */
	by?: string
}
/** 能帶狀態的人或魔王 */
export interface StatusHost {
	statuses: StatusState[]
}

export abstract class StatusEffect {
	abstract readonly id: StatusId
	/** 血條旁的一個字 */
	abstract readonly mark: string
	/** 佔哪一種格子 */
	readonly shelf: Shelf = 'coat'
	/** 持續幾回合；null 是用掉才消失 */
	readonly turns: number | null = null
	/** 身上沾著哪種元素；沒寫就不是沾上去的 */
	readonly coat: Element | null = null
	/** 會一層層疊上去 */
	readonly stacks: boolean = false
	/** 份量受哪些抗性影響，各占一份；沾上去的看 coat */
	readonly kins: readonly Element[] = []
	/** 份量不到一半時改成這一種；提早退掉的零頭也變成這一種 */
	readonly milder: StatusId | null = null
	/** 不佔位置，也不會被擠掉 */
	readonly steady: boolean = false
	/** 帶著它就出不了快刀 */
	readonly slows: boolean = false
	/** 1 點走得到的距離變成幾成 */
	readonly pace: number = 1
	/** 腳被纏住：敵人轉不了身，也走不過來 */
	readonly binds: boolean = false
	/** 每次輪到我方時回多少血 */
	readonly mends: number = 0
	/** 輪到自己行動時少幾點，扣完就解除 */
	readonly tax: number = 0
	/** 帶著它的時候，不會再染上哪些狀態 */
	readonly blocks: readonly StatusId[] = []
	/** 打出去的傷害倍率 */
	readonly dealt: number = 1
	/** 挨到的傷害倍率 */
	readonly taken: number = 1
	/** 撐著的時候多出來的抗性 */
	readonly source: ResistSource | null = null
	/** 兵器帶著哪種元素：打中就沾到對手身上 */
	readonly edge: Element | null = null
	/** 打中一次就用掉 */
	readonly once: boolean = false
	/** 替自己挨過一下就碎了 */
	readonly brittle: boolean = false
	/** 有方向的防護舉不起來，見 guards.ts */
	readonly unguarded: boolean = false
	/** 翅膀太沉，飛不起來 */
	readonly grounds: boolean = false
	/** 每回合第一次走動省幾點 */
	readonly glide: number = 0
	/** 看錯人：把「打哪一邊」往人少的那邊推多少 */
	readonly confuse: number = 0
	/** 不是沾上去的東西碰到元素：洗掉，或多撐幾回合（最多到 cap）。敵我都一樣 */
	readonly touched: Partial<Record<Element, 'rinsed' | { more: number; cap: number }>> = {}
	/** 格擋的時機寬多少毫秒 */
	readonly slack: number = 0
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
	override readonly slows = true
	override readonly then = 'thawed'
	override readonly tax = 2
	override readonly kins = ['ice', 'water'] as const
	override readonly milder = 'chilled'
	override readonly grounds = true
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
	override readonly steady = true
	override readonly blocks = ['frozen'] as const
}

/** 著火：每次出手後掉血 */
class Burning extends StatusEffect {
	readonly id = 'burning'
	readonly mark = '燒'
	override readonly turns = 2
	override readonly coat = 'fire'
}
/** 沾油：碰到火就爆燃 */
class Oiled extends StatusEffect {
	readonly id = 'oiled'
	readonly mark = '油'
	override readonly turns = 2
	override readonly grounds = true
	override readonly coat = 'oil'
}
/** 濕身：滅了身上的火，等著結冰 */
class Wet extends StatusEffect {
	readonly id = 'wet'
	readonly mark = '濕'
	override readonly turns = 2
	override readonly coat = 'water'
}
/** 沾冰：還沒凍住，只是變慢 */
class Chilled extends StatusEffect {
	readonly id = 'chilled'
	readonly mark = '寒'
	override readonly turns = 2
	override readonly coat = 'ice'
	override readonly slows = true
	override readonly pace = 0.75
}

/** 守護：撐到下一次輪到自己 */
class Guarded extends StatusEffect {
	readonly id = 'guarded'
	readonly mark = '守'
	override readonly shelf = 'boon'
	override readonly turns = 1
	override readonly taken = 0.5
	override readonly slack = 45
}
/** 戰吼：這回合剩下的時間，加上之後兩回合 */
class Rallied extends StatusEffect {
	readonly id = 'rallied'
	readonly mark = '吼'
	override readonly shelf = 'boon'
	override readonly turns = 3
	override readonly dealt = 1.35
}
/** 門戶大開：盾舉不起來。出手時染上的撐過下一個我方回合；我方打出來的只到這回合結束 */
class Opened extends StatusEffect {
	readonly id = 'opened'
	readonly mark = '破'
	override readonly shelf = 'bane'
	override readonly turns = 2
	override readonly unguarded = true
}
/** 喝了暖身酒 */
class Warmed extends StatusEffect {
	readonly id = 'warmed'
	readonly mark = '暖'
	override readonly shelf = 'potion'
	override readonly turns = 4
	override readonly source = { origin: 'potion', resists: { ice: 0.45, water: 0.2 } } as const
}
/** 箭尖沾了火：只有這回合的下一箭 */
class Kindled extends StatusEffect {
	readonly id = 'kindled'
	readonly mark = '火'
	override readonly shelf = 'edge'
	override readonly turns = 1
	override readonly edge = 'fire'
	override readonly once = true
}
/** 塗在兵器上的油脂：整場有效，換一種就蓋掉 */
class Firebrand extends StatusEffect {
	readonly id = 'firebrand'
	readonly mark = '焰'
	override readonly shelf = 'edge'
	override readonly edge = 'fire'
}
class Rimed extends StatusEffect {
	readonly id = 'rimed'
	readonly mark = '霜'
	override readonly shelf = 'edge'
	override readonly edge = 'ice'
}

/** 中毒：一層層疊，每次出手後掉血；碰到火全部炸開 */
class Poisoned extends StatusEffect {
	readonly id = 'poisoned'
	readonly mark = '毒'
	override readonly shelf = 'venom'
	override readonly turns = 3
	override readonly coat = 'poison'
	override readonly stacks = true
}
/** 服了解毒散 */
class Proofed extends StatusEffect {
	readonly id = 'proofed'
	readonly mark = '解'
	override readonly shelf = 'potion'
	override readonly turns = 3
	override readonly source = { origin: 'potion', resists: { poison: 0.4 } } as const
}
class Envenomed extends StatusEffect {
	readonly id = 'envenomed'
	readonly mark = '蝕'
	override readonly shelf = 'edge'
	override readonly edge = 'poison'
}

/** 根鬚纏住腳：敵人不能轉身，人走不遠；碰到火就燒起來 */
class Snared extends StatusEffect {
	readonly id = 'snared'
	readonly mark = '纏'
	override readonly turns = 2
	override readonly coat = 'wood'
	override readonly pace = 0.6
	override readonly binds = true
}
/** 敷了青苔 */
class Mending extends StatusEffect {
	readonly id = 'mending'
	readonly mark = '癒'
	override readonly shelf = 'potion'
	override readonly turns = 3
	override readonly mends = 14
	/** 青苔喝了水，多撐一回合 */
	override readonly touched = { water: { more: 1, cap: 4 } } as const
}

/** 抹了羽粉：腳步輕，走得遠 */
class Fleet extends StatusEffect {
	readonly id = 'fleet'
	readonly mark = '輕'
	override readonly shelf = 'potion'
	override readonly turns = 3
	override readonly pace = 1.35
}
/** 身上結了一層鹽殼：下一次挨打輕一半，挨過就碎 */
class Crusted extends StatusEffect {
	readonly id = 'crusted'
	readonly mark = '殼'
	override readonly shelf = 'potion'
	override readonly taken = 0.5
	override readonly brittle = true
	override readonly touched = { water: 'rinsed' } as const
}
/** 喝了濃茶：看得清刀怎麼來 */
class Keen extends StatusEffect {
	readonly id = 'keen'
	readonly mark = '醒'
	override readonly shelf = 'potion'
	override readonly turns = 3
	override readonly slack = 35
}
/** 糊了灰漿：打不痛也推不動，但走不遠 */
class Mortared extends StatusEffect {
	readonly id = 'mortared'
	readonly mark = '漿'
	override readonly shelf = 'potion'
	override readonly turns = 3
	override readonly taken = 0.8
	override readonly pace = 0.75
	override readonly source = { origin: 'potion', resists: { wind: 0.3 } } as const
	override readonly touched = { water: 'rinsed' } as const
}
/** 沾了滿身石灰：哪裡有縫看得一清二楚 */
class Dusted extends StatusEffect {
	readonly id = 'dusted'
	readonly mark = '灰'
	override readonly shelf = 'bane'
	override readonly turns = 2
	override readonly taken = 1.2
	override readonly touched = { water: 'rinsed' } as const
}
/** 耳鳴：格擋與閃避的時機變窄。出手時染上的撐到下一次挨打 */
class Rattled extends StatusEffect {
	readonly id = 'rattled'
	readonly mark = '鳴'
	override readonly shelf = 'bane'
	override readonly turns = 2
	override readonly slack = -30
	override readonly touched = { water: 'rinsed' } as const
}
/** 手在抖：下一回合打不重 */
class Daunted extends StatusEffect {
	readonly id = 'daunted'
	readonly mark = '懼'
	override readonly shelf = 'bane'
	override readonly turns = 2
	override readonly dealt = 0.82
	override readonly touched = { water: 'rinsed' } as const
}

/** 靴子上了油：每回合第一步省力，但油怕火 */
class Limber extends StatusEffect {
	readonly id = 'limber'
	readonly mark = '滑'
	override readonly shelf = 'potion'
	override readonly turns = 3
	override readonly glide = 1
	override readonly source = { origin: 'potion', resists: { fire: -0.25 } } as const
}
/** 糊了一身耐火泥：不怕火，水一沖就沒了 */
class Caked extends StatusEffect {
	readonly id = 'caked'
	readonly mark = '泥'
	override readonly shelf = 'potion'
	override readonly turns = 4
	override readonly source = { origin: 'potion', resists: { fire: 0.45, oil: 0.15 } } as const
	override readonly touched = { water: 'rinsed' } as const
}
/** 吸進迷菇粉：看見不在那裡的人 */
class Dazed extends StatusEffect {
	readonly id = 'dazed'
	readonly mark = '眩'
	override readonly shelf = 'bane'
	override readonly turns = 2
	override readonly confuse = 0.35
	override readonly touched = { water: 'rinsed' } as const
}

export const STATUSES: Record<StatusId, StatusEffect> = {
	frozen: new Frozen(),
	thawed: new Thawed(),
	burning: new Burning(),
	oiled: new Oiled(),
	wet: new Wet(),
	chilled: new Chilled(),
	guarded: new Guarded(),
	rallied: new Rallied(),
	opened: new Opened(),
	warmed: new Warmed(),
	kindled: new Kindled(),
	firebrand: new Firebrand(),
	rimed: new Rimed(),
	poisoned: new Poisoned(),
	proofed: new Proofed(),
	envenomed: new Envenomed(),
	snared: new Snared(),
	mending: new Mending(),
	fleet: new Fleet(),
	crusted: new Crusted(),
	keen: new Keen(),
	mortared: new Mortared(),
	dusted: new Dusted(),
	rattled: new Rattled(),
	daunted: new Daunted(),
	limber: new Limber(),
	caked: new Caked(),
	dazed: new Dazed(),
}

export const hasStatus = (h: StatusHost, id: StatusId): boolean =>
	h.statuses.some((s) => s.id === id)
/** 這一回合有多重：滿一回合是 1，最後的零頭只算零頭 */
export const heftOf = (s: StatusState): number =>
	s.left === null ? (s.power ?? 1) : Math.min(1, s.left)
/** 加上狀態後的清單；被擋下就原樣回傳。不改動傳入的資料，推算與正式結算共用 */
export function withStatus(
	list: readonly StatusState[],
	id: StatusId,
	more: Partial<Omit<StatusState, 'id'>> = {},
): StatusState[] {
	if (list.some((s) => STATUSES[s.id].blocks.includes(id))) return [...list]
	let out = [...list.filter((s) => s.id !== id), { id, left: STATUSES[id].turns, ...more }]
	while (!STATUSES[id].steady) {
		const { shelf } = STATUSES[id]
		const held = out.filter((s) => STATUSES[s.id].shelf === shelf && !STATUSES[s.id].steady)
		if (held.length <= ROOM[shelf]) break
		out = without(out, held[0].id)
	}
	return out
}
/** 拿掉一種；它結束後會接著變成別的 */
export function without(list: readonly StatusState[], id: StatusId): StatusState[] {
	const out = list.filter((s) => s.id !== id)
	const next = STATUSES[id].then
	return next && out.length < list.length ? withStatus(out, next) : out
}
export function addStatus(
	h: StatusHost,
	id: StatusId,
	more: Partial<Omit<StatusState, 'id'>> = {},
): void {
	h.statuses = withStatus(h.statuses, id, more)
}
export function endStatus(h: StatusHost, id: StatusId): void {
	h.statuses = without(h.statuses, id)
}
/** 沾上去的，不是增益與減益 */
const clings = (s: StatusState): boolean => SOILS.includes(STATUSES[s.id].shelf)
/** 身上沾著什麼 */
export const soiled = (h: StatusHost): boolean => h.statuses.some(clings)
/** 沾上的全部拿掉，只留增益與減益 */
export const cleansed = (h: StatusHost): StatusState[] => h.statuses.filter((s) => !clings(s))
/** 身上有沒有減益 */
export const ailing = (h: StatusHost): boolean =>
	h.statuses.some((s) => STATUSES[s.id].shelf === 'bane')
/** 減益全部退掉 */
export const soothed = (h: StatusHost): StatusState[] =>
	h.statuses.filter((s) => STATUSES[s.id].shelf !== 'bane')
/** 全部狀態乘起來的倍率 */
export const dealtWith = (h: StatusHost): number =>
	h.statuses.reduce((k, s) => k * STATUSES[s.id].dealt, 1)
export const takenWith = (h: StatusHost): number =>
	h.statuses.reduce((k, s) => k * STATUSES[s.id].taken, 1)
export const slackWith = (h: StatusHost): number =>
	h.statuses.reduce((n, s) => n + STATUSES[s.id].slack, 0)
/** 狀態帶來的抗性，和本身、裝備的一起算 */
export const sourcesWith = (h: StatusHost): ResistSource[] =>
	h.statuses.flatMap((s) => STATUSES[s.id].source ?? [])
/** 兵器上帶著的元素 */
export const edgeOn = (h: StatusHost): StatusEffect | undefined =>
	h.statuses.map((s) => STATUSES[s.id]).find((s) => s.edge)
/** 身上原本就有的藥、粉與泥，被這種元素碰到之後剩下什麼 */
export const touchedBy = (list: readonly StatusState[], element: Element): StatusState[] =>
	list.flatMap((s) => {
		const fate = STATUSES[s.id].touched[element]
		if (!fate) return [s]
		if (fate === 'rinsed') return []
		if (s.left === null || s.left >= fate.cap) return [s]
		return [{ ...s, left: Math.min(fate.cap, s.left + fate.more) }]
	})
/** 每回合第一次走動省幾點 */
export const glideWith = (h: StatusHost): number =>
	h.statuses.reduce((n, s) => Math.max(n, STATUSES[s.id].glide), 0)
/** 看錯人的程度，0 是看得清楚 */
export const confusedBy = (h: StatusHost): number =>
	h.statuses.reduce((n, s) => Math.max(n, STATUSES[s.id].confuse * heftOf(s)), 0)
/** 挨了一下：脆的狀態碎掉 */
export function shatter(h: StatusHost): void {
	for (const s of [...h.statuses]) if (STATUSES[s.id].brittle) endStatus(h, s.id)
}
export const unguarded = (h: StatusHost): boolean =>
	h.statuses.some((s) => STATUSES[s.id].unguarded)
/** 飛不起來 */
export const weighedDown = (h: StatusHost): boolean =>
	h.statuses.some((s) => STATUSES[s.id].grounds)
/** 腳被纏住 */
export const boundBy = (h: StatusHost): boolean => h.statuses.some((s) => STATUSES[s.id].binds)
/** 這次輪到我方時回多少血 */
export const mendingOf = (h: StatusHost): number =>
	Math.round(h.statuses.reduce((n, s) => n + STATUSES[s.id].mends * heftOf(s), 0) * 10) / 10
/** 帶著會變慢的狀態 */
export const slowed = (h: StatusHost): boolean => h.statuses.some((s) => STATUSES[s.id].slows)
/** 1 點走得到的距離還剩幾成 */
export const paceWith = (h: StatusHost): number =>
	h.statuses.reduce((k, s) => k * (1 - (1 - STATUSES[s.id].pace) * heftOf(s)), 1)
/** 扣不成整數的零頭：下一回合帶著比較輕的那一種 */
function linger(h: StatusHost, id: StatusId, rest: number): void {
	const { milder } = STATUSES[id]
	if (!milder || rest < 0.01) return
	const left = Math.round((1 + rest) * 100) / 100
	const old = h.statuses.find((s) => s.id === milder)
	// 已經有更久的就留著
	if (!old || (old.left !== null && old.left < left))
		h.statuses = withStatus(h.statuses, milder, { left })
}
/** 開始行動時被扣掉幾點；扣過的狀態就解除 */
export function payTax(h: StatusHost): number {
	let sum = 0
	for (const s of [...h.statuses]) {
		if (!STATUSES[s.id].tax) continue
		const all = STATUSES[s.id].tax * heftOf(s)
		const whole = Math.floor(all + 1e-6)
		sum += whole
		endStatus(h, s.id)
		linger(h, s.id, all - whole)
	}
	return sum
}
/** 過一回合 */
export function tickStatuses(h: StatusHost): void {
	h.statuses = h.statuses.map((s) =>
		s.left === null ? s : { ...s, left: Math.round((s.left - 1) * 100) / 100 },
	)
	for (const s of h.statuses.filter((s) => s.left !== null && s.left <= 0)) endStatus(h, s.id)
}
/** 出手段數經過所有狀態後還剩幾段 */
export const strikesWith = (h: StatusHost, n: number): number =>
	h.statuses.reduce((k, s) => STATUSES[s.id].strikes(k), n)
/** 這次出手用掉了哪些狀態 */
export function spendStrikes(h: StatusHost, n: number): void {
	for (const s of [...h.statuses]) {
		if (STATUSES[s.id].strikes(n) >= n) continue
		endStatus(h, s.id)
		linger(h, s.id, heftOf(s) - 1)
	}
}
