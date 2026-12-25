// 元素從哪裡來。每一種來源是一個類別：現在能不能用、付什麼代價、怎麼送出去。
// 規則、AI 與畫面都只問來源，不認得任何一種；之後的捲軸、裝備、毒與風都加在這裡。
import type { Element } from './surfaces.js'

/** 送出去的方式，畫面照這個演 */
export type Delivery = 'spell' | 'throw' | 'shove' | 'arrow' | 'blade' | 'tread' | 'gust'
export type Flasks = Partial<Record<Element, number>>
/** 身上帶著來源的人 */
export interface Carrier {
	ap: number
	/** 這回合施過幾次法 */
	casts: number
	/** 腰上每種瓶子剩幾個；用完也留著 0，畫面才看得到空瓶 */
	flasks: Flasks
}

/** 用一次元素花幾點 */
export const CAST_COST = 1

export abstract class ElementSource {
	constructor(readonly element: Element) {}
	abstract readonly delivery: Delivery
	/** 最遠多少公尺 */
	abstract readonly range: number
	/** 用完就沒有了：AI 會留著等好時機 */
	readonly scarce: boolean = false
	/** 還能用幾次 */
	abstract left(p: Carrier): number
	protected abstract spend(p: Carrier): void
	ready(p: Carrier): boolean {
		return this.left(p) > 0 && p.ap >= CAST_COST
	}
	pay(p: Carrier): void {
		p.ap -= CAST_COST
		this.spend(p)
	}
}

/** 施法：每回合都有，次數有限 */
export class Spell extends ElementSource {
	readonly delivery = 'spell'
	constructor(
		element: Element,
		readonly range: number,
		private readonly perTurn: number,
	) {
		super(element)
	}
	left(p: Carrier): number {
		return this.perTurn - p.casts
	}
	protected spend(p: Carrier): void {
		p.casts += 1
	}
}

/** 腰上的瓶子：丟出去就沒了，這一場不會補 */
export class Flask extends ElementSource {
	readonly delivery = 'throw'
	readonly range = 7
	override readonly scarce = true
	left(p: Carrier): number {
		return p.flasks[this.element] ?? 0
	}
	protected spend(p: Carrier): void {
		p.flasks = { ...p.flasks, [this.element]: this.left(p) - 1 }
	}
}
