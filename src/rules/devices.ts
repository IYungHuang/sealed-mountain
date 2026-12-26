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
	/** 誰能用：站在操作點附近、點數夠、還有次數 */
	canUse(who: DeviceActor, spent: number): boolean {
		return spent < this.uses && who.ap >= this.cost && dist(who, this.at) <= this.spec.reach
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
	abstract apply(ctx: DeviceContext): void
}

/** 放下吊著的重物：砸中落點、破盾、潑油，留下掩體 */
export class DropLoad extends Device {
	apply(ctx: DeviceContext): void {
		const hit = this.spec.hit
		if (!hit) return
		ctx.hurt(hit, hit.r, this.spec.dmg ?? 0, true)
		ctx.breakShield()
		ctx.spill('oil', hit)
		ctx.leave('load', hit)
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

const KINDS: Record<string, new (spec: DeviceSpot) => Device> = {
	dropLoad: DropLoad,
	harpoon: Harpoon,
	cutString: CutString,
	pullChain: PullChain,
}

export function deviceOf(spec: DeviceSpot): Device {
	const C = KINDS[spec.kind]
	if (!C) throw new Error(`沒有叫「${spec.kind}」的機關`)
	return new C(spec)
}

export const devicesOf = (def: ArenaDef): readonly DeviceSpot[] =>
	def.devices ?? layoutsDevices(def)

const layoutsDevices = (def: ArenaDef): readonly DeviceSpot[] => def.layouts?.[0]?.devices ?? []
