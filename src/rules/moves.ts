// 魔王招式的附加效果。招式本身是資料，效果是可以自由組合的元件，規則核心只負責在對的時機呼叫。
import type { PropKind } from './props.js'
import type { StatusId } from './status.js'
import type { Element } from './surfaces.js'
import { Dash, Leap, type Travel } from './travel.js'

/** 效果能動用的規則核心功能；元件不直接改房間 */
export interface MoveContext {
	/** 把人拉到離魔王 to 公尺以內 */
	pull(uid: string, to: number): void
	/** 下回合少幾點 */
	stagger(uid: string, points: number): void
	shield(): void
	/** 挨打的人染上一種減益 */
	afflict(uid: string, status: StatusId): void
	/** 把元素潑在挨打的人身上 */
	douse(uid: string, element: Element): void
	/** 在這次實際打到的圓形範圍圓心留下元素 */
	leave(element: Element): void
	/** 照這一招的走法換位置，之後就站在那裡；回傳有沒有撞上東西 */
	land(): boolean
	/** 出手的敵人自己染上一種狀態 */
	suffer(status: StatusId): void
	/** 飛到場地上叫這個名字的地方、多高；飛不起來就留在地上 */
	soar(mark: string, y: number): void
	/** 跳到場地上叫這個名字的其中一處站定；照順序輪，已經垮掉的跳過 */
	hop(mark: string): void
	/** 落到地上 */
	alight(): void
	/** 從自己身上往外把人推開 */
	blow(uid: string, force: number): void
	/** 把地上的火、毒與蒸汽往外吹散 */
	sweep(force: number): void
	/** 倒著的群眾立刻站起來 */
	muster(): void
	/** 把瞄準的那台車推出去 */
	heave(): void
	/** 在同樣的位置立起一個東西；沒空位或會堵住路就算了 */
	raise(kind: PropKind): void
	/** 讓停著的動力重新轉起來；這回合的陷阱結算完才生效 */
	restart(power: string): void
}

export abstract class MoveEffect {
	/** 這一招會換位置；沒有就留在原地 */
	readonly travel: Travel | null = null
	/** 靠手邊的車：車先被人推走，這一招就落空 */
	readonly carts: boolean = false
	/** 會把哪種元素弄到人身上 */
	readonly soaks: Element | null = null
	/** 這一招是去重開哪一個動力；打不到人也值得做 */
	readonly tends: string | null = null
	/** 有人至少挨了一下而且還站著 */
	onStruck(_ctx: MoveContext, _uid: string): void {}
	/** 整招打完，反擊之前 */
	onSwung(_ctx: MoveContext): void {}
	/** 反擊、燃燒都結算之後 */
	onDone(_ctx: MoveContext): void {}
}

/** 把軌道上的車朝人推過去 */
export class Heave extends MoveEffect {
	override readonly carts = true
	override onSwung(ctx: MoveContext): void {
		ctx.heave()
	}
}
/** 把倒著的同伴全部叫起來 */
export class Summon extends MoveEffect {
	override onDone(ctx: MoveContext): void {
		ctx.muster()
	}
}
/** 去拉繩子，讓停著的動力重新轉起來 */
export class Restart extends MoveEffect {
	constructor(override readonly tends: string) {
		super()
	}
	override onDone(ctx: MoveContext): void {
		ctx.restart(this.tends)
	}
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
/** 挨了這一下的人身上沾到元素 */
export class Splash extends MoveEffect {
	constructor(override readonly soaks: Element) {
		super()
	}
	override onStruck(ctx: MoveContext, uid: string): void {
		ctx.douse(uid, this.soaks)
	}
}
/** 挨了這一下，心裡或耳裡留下東西 */
export class Afflict extends MoveEffect {
	constructor(private readonly status: StatusId) {
		super()
	}
	override onStruck(ctx: MoveContext, uid: string): void {
		ctx.afflict(uid, this.status)
	}
}
export class RaiseShield extends MoveEffect {
	override onSwung(ctx: MoveContext): void {
		ctx.shield()
	}
}
/** 躍砸：打到哪就落在哪，不會走路的敵人靠它移動 */
export class Pounce extends MoveEffect {
	override readonly travel = new Leap()
	override onSwung(ctx: MoveContext): void {
		ctx.land()
	}
}
/** 從高處直落到圓形範圍上，之後就留在地上 */
export class Stoop extends Pounce {
	override onSwung(ctx: MoveContext): void {
		super.onSwung(ctx)
		ctx.alight()
	}
}
/** 出完手飛到有名字的位置，停在 y 公尺高 */
export class Soar extends MoveEffect {
	constructor(
		readonly mark: string,
		private readonly y: number,
	) {
		super()
	}
	override onSwung(ctx: MoveContext): void {
		ctx.soar(this.mark, this.y)
	}
}
/** 出完手盪到下一個落腳處；下一站是固定順序，看得出來 */
export class Hop extends MoveEffect {
	constructor(readonly mark: string) {
		super()
	}
	override onDone(ctx: MoveContext): void {
		ctx.hop(this.mark)
	}
}
/** 沒擋住的人被吹開，和場地的風同一套規則 */
export class Blow extends MoveEffect {
	constructor(private readonly force: number) {
		super()
	}
	override onStruck(ctx: MoveContext, uid: string): void {
		ctx.blow(uid, this.force)
	}
}
export class Sweep extends MoveEffect {
	constructor(private readonly force: number) {
		super()
	}
	override onDone(ctx: MoveContext): void {
		ctx.sweep(this.force)
	}
}
/** 直衝到底；撞上柱子就把它撞斷 */
export class Bolt extends MoveEffect {
	override readonly travel = new Dash()
	override onSwung(ctx: MoveContext): void {
		this.crashed(ctx, ctx.land())
	}
	protected crashed(_ctx: MoveContext, _hit: boolean): void {}
}
/** 持盾直衝：撞斷柱子自己也門戶大開，等下一個我方回合過完才舉得起盾 */
export class Rush extends Bolt {
	protected override crashed(ctx: MoveContext, hit: boolean): void {
		if (hit) ctx.suffer('opened')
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
