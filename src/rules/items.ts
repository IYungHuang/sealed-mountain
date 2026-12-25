// 帶在身上的藥與油脂。每一種是一個類別：現在能不能用、用了會怎樣、值不值得用。
// 效果一律變成 status.ts 的狀態或回血，規則、AI 與畫面只問 Item，不認得任何一種。
import type { DecoyKind } from './decoys.js'
import type { StatusHost, StatusId } from './status.js'
import { ailing, hasStatus, STATUSES } from './status.js'
import type { Element } from './surfaces.js'

export type ItemId =
	| 'salve'
	| 'warmth'
	| 'pitch'
	| 'frostSalt'
	| 'antidote'
	| 'venom'
	| 'shade'
	| 'moss'
	| 'quill'
	| 'crust'
	| 'tea'
	| 'mortar'
	| 'lime'
	| 'fan'
	| 'dubbin'
	| 'clay'
	| 'spore'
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
}
/** 道具能動用的規則核心功能 */
export interface ItemContext {
	heal(points: number): void
	give(status: StatusId): void
	/** 把沾在身上的這種元素去掉 */
	cure(element: Element): void
	/** 減益全部退掉 */
	soothe(): void
	/** 在他站的地方留下一個假人 */
	mimic(kind: DecoyKind): void
	/** 朝他搧一陣風，把一般東西推多遠（公尺） */
	gust(force: number): void
}
/** 丟在敵人身上之前，看得出來的事 */
export interface Mark {
	/** 照行程走，不看人站哪 */
	readonly set: boolean
}

/** 這場的敵人會把哪些元素弄到人身上 */
export interface Threat {
	readonly soaks: ReadonlySet<Element>
	/** 他站的地方被幾個預告範圍蓋住；已經有假人在場就是 0 */
	readonly beset?: number
	/** 還站著幾個自己人 */
	readonly allies?: number
	/** 對敵人：兩個預告範圍裡的人數差幾個 */
	readonly tilt?: number
	/** 對敵人：這陣風吹過去，折合成幾點傷害 */
	readonly draft?: number
}

export abstract class Item {
	abstract readonly id: ItemId
	abstract readonly name: string
	/** 花幾點 */
	readonly cost: number = 1
	/** 只能用在自己身上：抹在自己的兵器上 */
	readonly own: boolean = false
	/** 丟在敵人身上；搆得到多遠（公尺） */
	readonly hurls: number = 0
	/** 搧過去的風多強；沿路的火、毒氣與冰屑都跟著走 */
	readonly force: number = 0
	/** 對他有沒有用；沒用就不讓人浪費 */
	abstract helps(who: Patient, mark?: Mark): boolean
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

/** 被幾個範圍蓋住就值幾分 */
abstract class Ward extends Coating {
	protected abstract readonly each: number
	worth(_who: Patient, { beset = 0 }: Threat): number {
		return this.each * Math.min(beset, 2)
	}
}
/** 羽粉：走得遠 */
class Quill extends Ward {
	readonly id = 'quill'
	readonly name = '羽粉'
	readonly status = 'fleet'
	protected readonly each = 4
}
/** 鹽殼：下一次挨打輕一半 */
class Crust extends Ward {
	readonly id = 'crust'
	readonly name = '鹽殼'
	readonly status = 'crusted'
	protected readonly each = 6
}
/** 濃茶：把耳鳴與手抖壓下去，接下來幾回合更擋得住 */
class Tea extends Ward {
	readonly id = 'tea'
	readonly name = '濃茶'
	readonly status = 'keen'
	protected readonly each = 4
	override helps(who: Patient): boolean {
		return ailing(who) || super.helps(who)
	}
	override use(ctx: ItemContext): void {
		ctx.soothe()
		super.use(ctx)
	}
	override worth(who: Patient, foe: Threat): number {
		return super.worth(who, foe) + (ailing(who) ? 6 : 0)
	}
}
/** 灰漿：站定了挨打才划算 */
class Mortar extends Ward {
	readonly id = 'mortar'
	readonly name = '灰漿'
	readonly status = 'mortared'
	protected readonly each = 5
}
/** 石灰粉：撒在敵人身上，這回合與下回合全隊都打得更痛 */
class Lime extends Coating {
	readonly id = 'lime'
	readonly name = '石灰粉'
	readonly status = 'dusted'
	override readonly hurls = 7
	worth(who: Patient, { allies = 1 }: Threat): number {
		return who.hp > 40 ? 5 + 4 * allies : 0
	}
}

/** 迷菇粉：敵人看見不在那裡的人，偏向打人少的那一邊。照行程走的不吃這套 */
class Spore extends Coating {
	readonly id = 'spore'
	readonly name = '迷菇粉'
	readonly status = 'dazed'
	override readonly hurls = 7
	override helps(who: Patient, mark?: Mark): boolean {
		return !mark?.set && super.helps(who)
	}
	worth(_who: Patient, { tilt = 0 }: Threat): number {
		return 8 * tilt
	}
}
/** 爐扇：搧得敵人轉過身去，也把沿路的火、毒氣與冰屑往牠那邊吹 */
class Fan extends Item {
	readonly id = 'fan'
	readonly name = '爐扇'
	override readonly hurls = 5
	override readonly force = 2.4
	helps(): boolean {
		return true
	}
	use(ctx: ItemContext): void {
		ctx.gust(this.force)
	}
	worth(_who: Patient, { draft = 0 }: Threat): number {
		return draft
	}
}
/** 靴油：接下來幾回合，每回合第一步省 1 點 */
class Dubbin extends Ward {
	readonly id = 'dubbin'
	readonly name = '靴油'
	readonly status = 'limber'
	protected readonly each = 5
}
/** 耐火泥：身上的火先悶熄，之後幾回合不怕燒 */
class Clay extends Coating {
	readonly id = 'clay'
	readonly name = '耐火泥'
	readonly status = 'caked'
	private readonly smothers: Element = 'fire'
	private burning(who: Patient): boolean {
		return who.statuses.some((s) => STATUSES[s.id].coat === this.smothers)
	}
	override helps(who: Patient): boolean {
		return this.burning(who) || super.helps(who)
	}
	override use(ctx: ItemContext): void {
		ctx.cure(this.smothers)
		super.use(ctx)
	}
	worth(who: Patient, { soaks }: Threat): number {
		return (this.burning(who) ? 8 : 0) + (soaks.has(this.smothers) ? 5 : 0)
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
	quill: new Quill(),
	crust: new Crust(),
	tea: new Tea(),
	mortar: new Mortar(),
	lime: new Lime(),
	fan: new Fan(),
	dubbin: new Dubbin(),
	clay: new Clay(),
	spore: new Spore(),
}
/** 帶著的每一種，用完的也在；順序就是按鈕的順序 */
export const itemsOf = (p: { items: Pack }): readonly Item[] =>
	(Object.keys(ITEMS) as ItemId[]).filter((id) => p.items[id] !== undefined).map((id) => ITEMS[id])
