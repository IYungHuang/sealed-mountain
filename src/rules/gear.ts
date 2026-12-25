// 裝備。定義（這裡）和玩家擁有的那一件（Owned）分開：後者只記哪一種、演化走了哪條路，
// 數值永遠從定義算出來。新的一件＝多一個子類別加登記；新的效果＝多一個 Trait。
import type { Resists } from './resist.js'
import type { StatusHost, StatusId } from './status.js'
import type { Element } from './surfaces.js'

export type GearId = 'gateShield'
export type GearSlot = 'weapon' | 'armor'
/** 玩家手上的一件。path 是演化選過的路，選了就不能回頭 */
export interface Owned {
	def: GearId
	path: readonly string[]
}

/** 加在英雄本身的數值上；同一種先相加，最後才乘一次 */
export interface Bonus {
	/** 比例：0.1 是多一成 */
	might?: number
	riposte?: number
	/** 公尺 */
	ward?: number
	stride?: number
	resists?: Resists
}
/** 算減傷時看得到的自己 */
export interface Bearer {
	/** 這回合自己走了幾步 */
	hops: number
	hp: number
	maxHp: number
}
/** 出手的這一下：站在哪、打的是誰 */
export interface Swing {
	/** 這回合換過位置 */
	moved: boolean
	/** 從側面或背後 */
	flank: boolean
	foe: StatusHost
}
/** 效果能動用的規則核心功能，都是對自己；和 ItemContext 同一種寫法 */
export interface TraitContext {
	heal(points: number): void
	give(status: StatusId): void
	/** 沾在身上的這種元素退掉幾層；不會疊的整個拿掉 */
	ease(element: Element, stacks: number): void
	/** 下回合多幾點 */
	rally(points: number): void
}
/** 一個效果。只在固定的時機被問或被呼叫，不直接改房間；預覽、AI 與結算問同一份 */
export abstract class Trait {
	readonly bonus: Bonus = {}
	/** 挨打時傷害幾成 */
	taken(_who: Bearer): number {
		return 1
	}
	/** 打出去的傷害幾倍 */
	dealt(_swing: Swing): number {
		return 1
	}
	/** 救起隊友時多回最大血量的幾成 */
	readonly mercy: number = 0
	/** 輪到自己 */
	onTurn(_ctx: TraitContext): void {}
	/** 整套格擋下來 */
	onParried(_ctx: TraitContext): void {}
}
class Plain extends Trait {
	constructor(override readonly bonus: Bonus) {
		super()
	}
}
/** 這回合沒有走動：盾立穩了，傷害少一點 */
class Planted extends Trait {
	constructor(private readonly share: number) {
		super()
	}
	override taken({ hops }: Bearer): number {
		return hops ? 1 : this.share
	}
}

/** 演化的一條路：選了就換一種打法 */
export interface Branch {
	id: string
	name: string
	/** 選之前看得到的一句話：得到什麼、付出什麼 */
	gist: string
	traits: readonly Trait[]
}
export abstract class Gear {
	abstract readonly id: GearId
	abstract readonly name: string
	abstract readonly slot: GearSlot
	/** 哪幾位英雄拿得動 */
	abstract readonly heroes: readonly string[]
	/** 原本就有的效果，演化之後還在 */
	abstract readonly traits: readonly Trait[]
	/** 每一段演化有哪幾條路。第 25 層以前只有第一段 */
	abstract readonly stages: readonly (readonly Branch[])[]

	/** 照 path 走過的演化；路對不上就停在那一段 */
	taken(path: readonly string[]): readonly Branch[] {
		const out: Branch[] = []
		for (const [i, id] of path.entries()) {
			const hit = this.stages[i]?.find((b) => b.id === id)
			if (!hit) break
			out.push(hit)
		}
		return out
	}
	traitsOf(path: readonly string[]): readonly Trait[] {
		return [...this.traits, ...this.taken(path).flatMap((b) => b.traits)]
	}
}

/** 布倫的盾：鎖上山門的人留下的。立著不動才擋得住 */
class GateShield extends Gear {
	readonly id = 'gateShield'
	readonly name = '門衛的盾'
	readonly slot = 'armor'
	readonly heroes = ['paladin']
	readonly traits = [new Planted(0.9)]
	readonly stages = [
		[
			// 留下來守的人：護得更遠、風吹不動，走得更慢
			{
				id: 'keep',
				name: '守門',
				gist: '護得更遠，風吹不動；走不遠',
				traits: [new Plain({ ward: 1.2, stride: -0.25, resists: { wind: 0.3 } })],
			},
			// 把門撞開的人：反擊更痛，顧不到隊友
			{
				id: 'break',
				name: '破門',
				gist: '反擊更痛；護不到隊友，怕風',
				traits: [new Plain({ riposte: 0.45, ward: -1.2, resists: { wind: -0.1 } })],
			},
		],
	]
}

export const GEAR: Record<GearId, Gear> = { gateShield: new GateShield() }
const known = (id: unknown): id is GearId => typeof id === 'string' && Object.hasOwn(GEAR, id)

/** 穿不穿得上：英雄拿得動，而且一個欄位一件。不認得的種類是 null */
export function wearable(hero: string, id: unknown): Gear | null {
	return known(id) && GEAR[id].heroes.includes(hero) ? GEAR[id] : null
}
/** 換上一件，同一欄位原本那件拿下來 */
export const equip = (worn: readonly Owned[], next: Owned): Owned[] => [
	...worn.filter((o) => GEAR[o.def].slot !== GEAR[next.def].slot),
	next,
]
/** 往前演化一段；沒有下一段、沒有這條路就是 null。永遠只會變長，不會改掉走過的 */
export function evolve(own: Owned, branch: unknown): Owned | null {
	const { stages } = GEAR[own.def]
	const next = stages[own.path.length]?.find((b) => b.id === branch)
	return next ? { ...own, path: [...own.path, next.id] } : null
}
export const traitsOf = (worn: readonly Owned[] = []): readonly Trait[] =>
	worn.flatMap((o) => GEAR[o.def].traitsOf(o.path))
