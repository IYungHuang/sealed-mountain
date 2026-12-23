// 魔王招式的附加效果。招式本身是資料，效果是可以自由組合的元件，規則核心只負責在對的時機呼叫。
import type { PropKind } from './props.js'
import type { Element } from './surfaces.js'

/** 效果能動用的規則核心功能；元件不直接改房間 */
export interface MoveContext {
	/** 把人拉到離魔王 to 公尺以內 */
	pull(uid: string, to: number): void
	/** 下回合少幾點 */
	stagger(uid: string, points: number): void
	shield(): void
	/** 在這次實際打到的圓形範圍圓心留下元素 */
	leave(element: Element): void
	/** 跳到這次實際打到的圓形範圍，之後就站在那裡 */
	land(): void
	/** 在同樣的位置立起一個東西；沒空位或會堵住路就算了 */
	raise(kind: PropKind): void
}

export abstract class MoveEffect {
	/** 這一招會躍到落點 */
	readonly leaps: boolean = false
	/** 有人至少挨了一下而且還站著 */
	onStruck(_ctx: MoveContext, _uid: string): void {}
	/** 整招打完，反擊之前 */
	onSwung(_ctx: MoveContext): void {}
	/** 反擊、燃燒都結算之後 */
	onDone(_ctx: MoveContext): void {}
}

export class Pull extends MoveEffect {
	constructor(private readonly to: number) {
		super()
	}
	override onStruck(ctx: MoveContext, uid: string): void {
		ctx.pull(uid, this.to)
	}
}
export class Stagger extends MoveEffect {
	constructor(private readonly points: number) {
		super()
	}
	override onStruck(ctx: MoveContext, uid: string): void {
		ctx.stagger(uid, this.points)
	}
}
export class RaiseShield extends MoveEffect {
	override onSwung(ctx: MoveContext): void {
		ctx.shield()
	}
}
/** 躍砸：打到哪就落在哪，不會走路的敵人靠它移動 */
export class Pounce extends MoveEffect {
	override readonly leaps = true
	override onSwung(ctx: MoveContext): void {
		ctx.land()
	}
}
export class Leave extends MoveEffect {
	constructor(private readonly element: Element) {
		super()
	}
	override onDone(ctx: MoveContext): void {
		ctx.leave(this.element)
	}
}
export class Raise extends MoveEffect {
	constructor(private readonly kind: PropKind) {
		super()
	}
	override onDone(ctx: MoveContext): void {
		ctx.raise(this.kind)
	}
}
