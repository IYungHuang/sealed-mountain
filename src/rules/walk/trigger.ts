// 走到哪裡會發生什麼。新的一種＝多一個子類別；走路的核心只認得 Trigger，不認得任何一種。
import type { GearId } from '../gear.js'
import type { Pack } from '../items.js'
import { type Box, inBox, type Spot } from './ground.js'

/** 觸發的時候能動用的 */
export interface WalkContext {
	/** 每個人各自的收藏；拿過了是 false */
	collect(uid: string, what: { gear?: GearId; items?: Pack }): boolean
	/** 全隊只發生一次的事；已經發生過是 false */
	happen(): boolean
	/** 還在場的真人是不是都站在這一塊裡 */
	gathered(zone: Box): boolean
	/** 走完這一段 */
	leave(): void
}

export abstract class Trigger {
	/** touch：要自己伸手；step：走進去就算 */
	abstract readonly by: 'touch' | 'step'
	constructor(
		readonly id: string,
		readonly zone: Box,
	) {}
	reaches(p: Spot): boolean {
		return inBox(this.zone, p)
	}
	/** 回傳有沒有真的發生 */
	abstract fire(ctx: WalkContext, uid: string): boolean
}

const around = ({ x, z }: Spot, r: number): Box => ({ x0: x - r, x1: x + r, z0: z - r, z1: z + r })

/** 地上、桌上撿得起來的東西；每個人各撿各的，撿過就沒有了 */
export class Find extends Trigger {
	readonly by = 'touch'
	constructor(
		id: string,
		readonly at: Spot,
		readonly what: { gear?: GearId; items?: Pack },
	) {
		super(id, around(at, 1.5))
	}
	fire(ctx: WalkContext, uid: string): boolean {
		return ctx.collect(uid, this.what)
	}
}
/** 坐下來整理身上的東西。畫面打開裝備欄，規則沒有要做的 */
export class Rest extends Trigger {
	readonly by = 'touch'
	constructor(
		id: string,
		readonly at: Spot,
	) {
		super(id, around(at, 2))
	}
	fire(): boolean {
		return true
	}
}
/** 一段劇情：第一個走進來的人觸發，全隊一起看 */
export class Moment extends Trigger {
	readonly by = 'step'
	fire(ctx: WalkContext): boolean {
		return ctx.happen()
	}
}
/** 出口：真人到齊才走 */
export class Exit extends Trigger {
	readonly by = 'step'
	fire(ctx: WalkContext): boolean {
		if (!ctx.gathered(this.zone)) return false
		ctx.leave()
		return true
	}
}
