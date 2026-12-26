// 換階段時場地怎麼變。階段只是一串這裡的元件，規則核心在下一回合預告之前依序套用。
import type { Vec } from './arena.js'
import type { PropKind } from './props.js'
import type { Element } from './surfaces.js'

/** 場地變化能動用的規則核心功能 */
export interface ArenaContext {
	/** 場地上叫這個名字的落點 */
	spots(mark: string): readonly Vec[]
	/** 在附近立起一個東西；沒空位或會堵住路就算了 */
	raise(kind: PropKind, near: Vec): void
	/** 這附近立著的這種東西倒下 */
	fell(kind: PropKind, near: Vec): void
	/** 這一區的掩護垮掉 */
	collapse(zone: string): void
	leave(element: Element, at: Vec): void
	/** 倒下的這種敵人重新站起來，帶著幾成血量 */
	rouse(kind: string, share: number): void
	/** 這一個敵人進場或重新站起來：到第幾階段、血條多長、站在哪個落點 */
	rise(id: string, stage: number, share: number, mark?: string): void
	/** 站在高處的這個敵人摔到落點：少 share 成滿血，下一回合出不了手 */
	tumble(id: string, share: number, mark: string): void
	/** 倒著的群眾全部站起來，燈交到這一個人手上，不再往下傳；他滿血進入第 stage 階段 */
	muster(bearer: string, stage: number): void
	/** 換到另一個 Layout：人移到最近空位，懸空的東西清掉 */
	reshape(layout: string): void
	/** 下一回合才換到這個 Layout：先讓人看見它要垮了 */
	loom(layout: string): void
}
export abstract class ArenaChange {
	/** 用到場地的哪些落點 */
	get marks(): readonly string[] {
		return []
	}
	abstract apply(ctx: ArenaContext): void
}

/** 山崖上的東西被震下來 */
export class Drop extends ArenaChange {
	constructor(
		private readonly kind: PropKind,
		private readonly mark: string,
	) {
		super()
	}
	override get marks(): readonly string[] {
		return [this.mark]
	}
	apply(ctx: ArenaContext): void {
		for (const at of ctx.spots(this.mark)) ctx.raise(this.kind, at)
	}
}
/** 原本立著的東西垮掉 */
export class Topple extends ArenaChange {
	constructor(
		private readonly kind: PropKind,
		private readonly mark: string,
	) {
		super()
	}
	override get marks(): readonly string[] {
		return [this.mark]
	}
	apply(ctx: ArenaContext): void {
		for (const at of ctx.spots(this.mark)) ctx.fell(this.kind, at)
	}
}
export class Collapse extends ArenaChange {
	constructor(private readonly zone: string) {
		super()
	}
	apply(ctx: ArenaContext): void {
		ctx.collapse(this.zone)
	}
}
export class Erupt extends ArenaChange {
	constructor(
		private readonly element: Element,
		private readonly mark: string,
	) {
		super()
	}
	override get marks(): readonly string[] {
		return [this.mark]
	}
	apply(ctx: ArenaContext): void {
		for (const at of ctx.spots(this.mark)) ctx.leave(this.element, at)
	}
}
/** 換到另一個 Layout。地面本身變了，上面的人與東西跟著處理 */
export class Reshape extends ArenaChange {
	constructor(private readonly layout: string) {
		super()
	}
	apply(ctx: ArenaContext): void {
		ctx.reshape(this.layout)
	}
}
/** 先預告、隔一回合才換 Layout：站在上面的人有一回合可以下來 */
export class Loom extends ArenaChange {
	constructor(private readonly layout: string) {
		super()
	}
	apply(ctx: ArenaContext): void {
		ctx.loom(this.layout)
	}
}
/** 首領把倒下的部下重新喚起；還站著的不受影響 */
export class Rouse extends ArenaChange {
	constructor(
		private readonly kind: string,
		private readonly share: number,
	) {
		super()
	}
	apply(ctx: ArenaContext): void {
		ctx.rouse(this.kind, this.share)
	}
}
/** 還沒到場的走進來，或倒下的重新站起來。share 是開場血量的幾成，會變成新的滿血 */
export class Rise extends ArenaChange {
	constructor(
		readonly id: string,
		private readonly stage: number,
		private readonly share = 1,
		private readonly mark?: string,
	) {
		super()
	}
	override get marks(): readonly string[] {
		return this.mark ? [this.mark] : []
	}
	apply(ctx: ArenaContext): void {
		ctx.rise(this.id, this.stage, this.share, this.mark)
	}
}
/** 站在高處的敵人摔下來，或自己跳下來（share 是 0） */
export class Tumble extends ArenaChange {
	constructor(
		readonly id: string,
		private readonly share: number,
		private readonly mark: string,
	) {
		super()
	}
	override get marks(): readonly string[] {
		return [this.mark]
	}
	apply(ctx: ArenaContext): void {
		ctx.tumble(this.id, this.share, this.mark)
	}
}
/** 群眾全部站起來，最後一個人接過燈 */
export class Muster extends ArenaChange {
	constructor(
		readonly bearer: string,
		private readonly stage: number,
	) {
		super()
	}
	apply(ctx: ArenaContext): void {
		ctx.muster(this.bearer, this.stage)
	}
}
