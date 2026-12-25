// 帶在身上的藥與油脂。每一種是一個類別：現在能不能用、用了會怎樣、值不值得用。
// 效果一律變成 status.ts 的狀態或回血，規則、AI 與畫面只問 Item，不認得任何一種。
import type { DecoyKind } from './decoys.js'
import type { StatusHost, StatusId } from './status.js'
import { hasStatus, STATUSES } from './status.js'
import type { Element } from './surfaces.js'

export type ItemId =
	'salve' | 'warmth' | 'pitch' | 'frostSalt' | 'antidote' | 'venom' | 'shade' | 'moss'
export type Pack = Partial<Record<ItemId, number>>

/** 關卡發的加上自己帶的 */
export const packed = (issued: Pack = {}, own: Pack = {}): Pack => {
	const out: Pack = { ...issued }
	for (const id of Object.keys(own) as ItemId[]) if (own[id]) out[id] = (out[id] ?? 0) + own[id]!
	return out
}

/** 用在誰身上 */
export interface Patient extends StatusHost {
	hp: number
	maxHp: number
	downed: boolean
}
/** 道具能動用的規則核心功能 */
export interface ItemContext {
	heal(points: number): void
	give(status: StatusId): void
	/** 把沾在身上的這種元素去掉 */
	cure(element: Element): void
	/** 在他站的地方留下一個假人 */
	mimic(kind: DecoyKind): void
}

/** 這場的敵人會把哪些元素弄到人身上 */
export interface Threat {
	readonly soaks: ReadonlySet<Element>
	/** 他站的地方被幾個預告範圍蓋住；已經有假人在場就是 0 */
	readonly beset?: number
}

export abstract class Item {
	abstract readonly id: ItemId
	abstract readonly name: string
	/** 花幾點 */
	readonly cost: number = 1
	/** 只能用在自己身上：抹在自己的兵器上 */
	readonly own: boolean = false
	/** 對他有沒有用；沒用就不讓人浪費 */
	abstract helps(who: Patient): boolean
	abstract use(ctx: ItemContext, who: Patient): void
	/** 折合成幾點傷害的好處，AI 用 */
	abstract worth(who: Patient, foe: Threat): number
}

/** 止血膏：傷得越重越值得 */
class Salve extends Item {
	readonly id = 'salve'
	readonly name = '止血膏'
	private readonly points = 35
	helps(who: Patient): boolean {
		return who.hp < who.maxHp
	}
	use(ctx: ItemContext): void {
		ctx.heal(this.points)
	}
	worth(who: Patient): number {
		const got = Math.min(this.points, who.maxHp - who.hp)
		return got * (who.hp < who.maxHp * 0.4 ? 1.1 : 0.5)
	}
}
/** 換上一種狀態的：藥水與塗在兵器上的油脂 */
abstract class Coating extends Item {
	abstract readonly status: StatusId
	helps(who: Patient): boolean {
		return !hasStatus(who, this.status)
	}
	use(ctx: ItemContext): void {
		ctx.give(this.status)
	}
}
/** 暖身酒：幾回合內不怕冷 */
class Warmth extends Coating {
	readonly id = 'warmth'
	readonly name = '暖身酒'
	readonly status = 'warmed'
	worth(_who: Patient, { soaks }: Threat): number {
		return soaks.has('ice') ? 7 : 0
	}
}
/** 解毒散：身上的毒全清掉，之後幾回合不容易再中 */
class Antidote extends Coating {
	readonly id = 'antidote'
	readonly name = '解毒散'
	readonly status = 'proofed'
	private readonly cures: Element = 'poison'
	private stacks(who: Patient): number {
		return who.statuses.find((s) => STATUSES[s.id].coat === this.cures)?.stack ?? 0
	}
	override helps(who: Patient): boolean {
		return this.stacks(who) > 0 || super.helps(who)
	}
	override use(ctx: ItemContext): void {
		ctx.cure(this.cures)
		super.use(ctx)
	}
	worth(who: Patient, { soaks }: Threat): number {
		return this.stacks(who) * 7 + (soaks.has(this.cures) ? 3 : 0)
	}
}
/** 苔敷：接下來幾回合慢慢回血，總量比止血膏多，救不了急 */
class Moss extends Coating {
	readonly id = 'moss'
	readonly name = '苔敷'
	readonly status = 'mending'
	override helps(who: Patient): boolean {
		return who.hp < who.maxHp && super.helps(who)
	}
	worth(who: Patient): number {
		const { mends, turns } = STATUSES[this.status]
		return Math.min(mends * (turns ?? 1), who.maxHp - who.hp) * 0.45
	}
}
abstract class Grease extends Coating {
	override readonly own = true
	/** 已經塗了別種就不換 */
	worth(who: Patient): number {
		return who.statuses.some((s) => STATUSES[s.id].shelf === 'edge') ? 0 : 14
	}
}
/** 火脂：兵器帶火 */
class Pitch extends Grease {
	readonly id = 'pitch'
	readonly name = '火脂'
	readonly status = 'firebrand'
}
/** 霜鹽：兵器帶冰 */
class FrostSalt extends Grease {
	readonly id = 'frostSalt'
	readonly name = '霜鹽'
	readonly status = 'rimed'
}

/** 蝕脂：兵器帶毒，一擊多一層 */
class Venom extends Grease {
	readonly id = 'venom'
	readonly name = '蝕脂'
	readonly status = 'envenomed'
}

/** 影灰：在原地留下一個自己，趁牠看錯走開 */
class Shade extends Item {
	readonly id = 'shade'
	readonly name = '影灰'
	override readonly own = true
	helps(): boolean {
		return true
	}
	use(ctx: ItemContext): void {
		ctx.mimic('likeness')
	}
	worth(_who: Patient, { beset = 0 }: Threat): number {
		return 7 * Math.min(beset, 2)
	}
}

export const ITEMS: Record<ItemId, Item> = {
	salve: new Salve(),
	warmth: new Warmth(),
	pitch: new Pitch(),
	frostSalt: new FrostSalt(),
	antidote: new Antidote(),
	venom: new Venom(),
	shade: new Shade(),
	moss: new Moss(),
}
/** 帶著的每一種，用完的也在；順序就是按鈕的順序 */
export const itemsOf = (p: { items: Pack }): readonly Item[] =>
	(Object.keys(ITEMS) as ItemId[]).filter((id) => p.items[id] !== undefined).map((id) => ITEMS[id])
