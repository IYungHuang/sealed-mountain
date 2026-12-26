// 玩家能操作的機關。呼叫的一方只認得 Device；新機關＝新的子類別，加上登記。
import type { Shape, Vec } from './arena.js'
import { dist } from './arena.js'
import type { ArenaDef } from './bossdata.js'
import type { DeviceSpot } from './layout.js'

export interface DeviceActor {
	x: number
	z: number
	ap: number
}

export interface DeviceUse {
	ok: boolean
}

/** 機關能動用的規則核心功能 */
export interface DeviceContext {
	hurt(at: Vec, r: number, dmg: number, foot: boolean): void
	breakShield(): void
	spill(element: 'oil' | 'fire' | 'water', at: Vec): void
	leave(kind: 'load', at: Vec): void
	/** 把飛在空中的敵人扯到地上，順便傷牠 */
	bringDown(dmg: number): void
	/** 割斷弦：吊著的地塊垮掉，站在上面的敵人摔下去，扣掉滿血的 share 成 */
	sever(string: string, share: number): void
	/** 陷阱現在就發動；這回合不會再發一次 */
	loose(trap: string): void
	/** 動力轉著就停下、停著就重開；回傳現在轉不轉 */
	toggle(power: string): boolean
	/** 把操作的人送到另一個地方，不管隔了幾層 */
	carry(to: Vec): void
}
/** 用之前看得到的局勢 */
export interface DeviceView {
	/** 有敵人飛在搆不著的高度 */
	aloft: boolean
	/** 還站著、只打得到近處的有幾人 */
	melee: number
	/** 這條弦還繃著：吊著的地上敵人滿血加起來多少、有幾個自己人；斷了就是 null */
	hung(string: string): { foeHp: number; heroes: number } | null
	/** 這個陷阱這回合上了膛：現在發動，敵人一共掉多少血、打到幾個自己人；沒上膛是 null */
	aimed(trap: string): { foeHp: number; heroes: number } | null
	/** 靠這個動力、這回合會發動的陷阱：敵人一共掉多少血、打到幾個自己人；停著是 null */
	driven(power: string): { foeHp: number; heroes: number } | null
}

export abstract class Device {
	constructor(readonly spec: DeviceSpot) {}
	get id(): string {
		return this.spec.id
	}
	get at(): Vec {
		return this.spec.at
	}
	get cost(): number {
		return this.spec.cost
	}
	get uses(): number {
		return this.spec.uses
	}
	/** 從哪幾個地方操作得到 */
	posts(): readonly Vec[] {
		return [this.at]
	}
	/** 誰能用：站在操作點附近、點數夠、還有次數 */
	canUse(who: DeviceActor, spent: number): boolean {
		return (
			spent < this.uses &&
			who.ap >= this.cost &&
			this.posts().some((at) => dist(who, at) <= this.spec.reach)
		)
	}
	/** 現在用了有沒有意義；沒有就不讓人浪費 */
	wanted(_view: DeviceView): boolean {
		return true
	}
	/** 折合成幾點傷害的好處，AI 用；0 是 AI 不碰 */
	worth(_view: DeviceView): number {
		return 0
	}
	preview(): Shape[] {
		const hit = this.spec.hit
		return hit ? [{ type: 'disc', ...hit }] : []
	}
	/** who：誰在操作；spent：之前用過幾次 */
	abstract apply(ctx: DeviceContext, who: Vec, spent: number): void
}

/** 放下吊著的東西：砸中落點、破盾，裡面裝什麼就潑什麼，留下掩體 */
export class DropLoad extends Device {
	apply(ctx: DeviceContext): void {
		const hit = this.spec.hit
		if (!hit) return
		ctx.hurt(hit, hit.r, this.spec.dmg ?? 0, true)
		ctx.breakShield()
		ctx.spill(this.spec.spill ?? 'oil', hit)
		if (this.spec.leaves !== false) ctx.leave('load', hit)
	}
}

/** 絞盤上的鉤索：把飛著的敵人扯下來 */
export class Harpoon extends Device {
	override wanted({ aloft }: DeviceView): boolean {
		return aloft
	}
	override worth({ aloft, melee }: DeviceView): number {
		return aloft ? (this.spec.dmg ?? 0) + 12 * melee : 0
	}
	apply(ctx: DeviceContext): void {
		ctx.bringDown(this.spec.dmg ?? 0)
	}
}

/** 割弦。他跳到那塊地上時割，連人帶地一起掉下去 */
export class CutString extends Device {
	override wanted(view: DeviceView): boolean {
		return !!view.hung(this.spec.string ?? '')
	}
	override worth(view: DeviceView): number {
		const on = view.hung(this.spec.string ?? '')
		// 上面沒有敵人時留著：板子斷了自己也少一條路
		return on && !on.heroes ? (this.spec.share ?? 0) * on.foeHp : 0
	}
	apply(ctx: DeviceContext): void {
		ctx.sever(this.spec.string ?? '', this.spec.share ?? 0)
	}
}

/** 拉鏈子：不等敵人出手，現在就放箭 */
export class PullChain extends Device {
	override wanted(view: DeviceView): boolean {
		return !!view.aimed(this.spec.trap ?? '')
	}
	override worth(view: DeviceView): number {
		const on = view.aimed(this.spec.trap ?? '')
		return on && !on.heroes ? on.foeHp : 0
	}
	apply(ctx: DeviceContext): void {
		ctx.loose(this.spec.trap ?? '')
	}
}

/** 水閘：關了，靠它的陷阱與升降都停；再拉一次就重開 */
export class Sluice extends Device {
	/** 少挨一箭折合幾點傷害 */
	static SPARED = 14
	/** 樓上一個、街上一條拉繩 */
	override posts(): readonly Vec[] {
		return this.spec.to ? [this.at, this.spec.to] : [this.at]
	}
	override worth(view: DeviceView): number {
		const on = view.driven(this.spec.power ?? '')
		return on ? Math.max(0, on.heroes * Sluice.SPARED - on.foeHp) : 0
	}
	/** 沒地方去的水漫出來 */
	apply(ctx: DeviceContext): void {
		const runs = ctx.toggle(this.spec.power ?? '')
		if (!runs && this.spec.hit) ctx.spill('water', this.spec.hit)
	}
}

/** 載人的東西：一頭在 at，一頭在 to，籃子（車、鉤子）只會在其中一頭 */
export abstract class Carrier extends Device {
	get to(): Vec {
		return this.spec.to ?? this.at
	}
	override posts(): readonly Vec[] {
		return [this.at, this.to]
	}
	/** 用過 spent 次之後停在哪一頭 */
	abstract berth(spent: number): Vec
	/** 站在這裡操作，人會到哪裡；籃子不在這一頭時只是把它叫過來 */
	ride(who: Vec, spent: number): Vec | null {
		const here = dist(who, this.at) < dist(who, this.to) ? this.at : this.to
		if (dist(here, this.berth(spent)) > 0.01) return null
		return here === this.at ? this.to : this.at
	}
	apply(ctx: DeviceContext, who: Vec, spent: number): void {
		const to = this.ride(who, spent)
		if (to) ctx.carry(to)
	}
}
/** 配重吊籃：每拉一次就換一頭 */
export class Basket extends Carrier {
	berth(spent: number): Vec {
		return spent % 2 ? this.to : this.at
	}
}

const KINDS: Record<string, new (spec: DeviceSpot) => Device> = {
	dropLoad: DropLoad,
	harpoon: Harpoon,
	cutString: CutString,
	pullChain: PullChain,
	basket: Basket,
	sluice: Sluice,
}

export function deviceOf(spec: DeviceSpot): Device {
	const C = KINDS[spec.kind]
	if (!C) throw new Error(`沒有叫「${spec.kind}」的機關`)
	return new C(spec)
}

export const devicesOf = (def: ArenaDef): readonly DeviceSpot[] =>
	def.devices ?? layoutsDevices(def)

const layoutsDevices = (def: ArenaDef): readonly DeviceSpot[] => def.layouts?.[0]?.devices ?? []
