// 裝備。定義（這裡）和玩家擁有的那一件（Owned）分開：後者只記哪一種、演化走了哪條路，
// 數值永遠從定義算出來。新的一件＝多一個子類別加登記；新的效果＝多一個 Trait。
import type { Resists } from './resist.js'
import { STATUSES, type StatusHost, type StatusId } from './status.js'
import type { Element } from './surfaces.js'

export type GearId =
	| 'gateShield'
	| 'gateBar'
	| 'emptyHook'
	| 'birdCage'
	| 'blackQuill'
	| 'ragDoll'
	| 'windingKey'
	| 'foremanBand'
	| 'chalkStub'
/** charm 是掛在腰上的配件，誰都戴得了 */
export type GearSlot = 'weapon' | 'armor' | 'charm'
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

/** 合乎條件的那一下更痛 */
class Opening extends Trait {
	constructor(
		private readonly boost: number,
		private readonly when: (swing: Swing) => boolean,
	) {
		super()
	}
	override dealt(swing: Swing): number {
		return this.when(swing) ? this.boost : 1
	}
}
/** 整套格擋下來就得到一點什麼 */
class Answer extends Trait {
	constructor(override readonly onParried: (ctx: TraitContext) => void) {
		super()
	}
}
/** 每次輪到自己就做一件事 */
class Habit extends Trait {
	constructor(override readonly onTurn: (ctx: TraitContext) => void) {
		super()
	}
}
/** 血剩不多時傷害少一點；越低越有效，沒有一刀切的門檻 */
class Cornered extends Trait {
	/** below：血剩幾成開始有用；share：見底時傷害剩幾成 */
	constructor(
		private readonly below: number,
		private readonly share: number,
	) {
		super()
	}
	override taken({ hp, maxHp }: Bearer): number {
		const deep = Math.max(0, 1 - hp / maxHp / this.below)
		return 1 - (1 - this.share) * deep
	}
}
class Merciful extends Trait {
	constructor(override readonly mercy: number) {
		super()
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
	/** 大廳裡的一句話，戰鬥畫面不出現 */
	abstract readonly gist: string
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
	readonly gist = '擋住別人的那一下，自己也站得更穩'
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

/** 山門的門閂磨成的劍：盾一舉不起來，就從縫裡撬進去 */
class GateBar extends Gear {
	readonly id = 'gateBar'
	readonly name = '橫閂大劍'
	readonly gist = '盾沒舉著時打得更重，走不遠'
	readonly slot = 'weapon'
	readonly heroes = ['knight']
	readonly traits = [
		new Plain({ might: 0.06, stride: -0.15 }),
		new Opening(1.2, ({ foe }) => foe.statuses.some((s) => STATUSES[s.id].unguarded)),
	]
	readonly stages = []
}
/** 腰上的配件：每一件只有一個效果，都來自某一層的人留下的東西 */
abstract class Charm extends Gear {
	readonly slot = 'charm'
	readonly heroes = ['knight', 'mage', 'archer', 'paladin']
	readonly stages = []
}
/** 牌架上 4,112 個空鉤的其中一個 */
class EmptyHook extends Charm {
	readonly id = 'emptyHook'
	readonly name = '空掛鉤'
	readonly gist = '整套擋下來，回 8 點血'
	readonly traits = [new Answer((ctx) => ctx.heal(8))]
}
/** 礦工拿來試毒氣的籠子，鳥早就不在了 */
class BirdCage extends Charm {
	readonly id = 'birdCage'
	readonly name = '鳥籠'
	readonly gist = '每回合退一層毒'
	readonly traits = [
		new Plain({ resists: { poison: 0.12 } }),
		new Habit((ctx) => ctx.ease('poison', 1)),
	]
}
class BlackQuill extends Charm {
	readonly id = 'blackQuill'
	readonly name = '黑羽'
	readonly gist = '走動過再出手，多一成'
	readonly traits = [new Opening(1.1, ({ moved }) => moved)]
}
/** 孩子坑道裡撿到的；救人的時候會多撐一會兒 */
class RagDoll extends Charm {
	readonly id = 'ragDoll'
	readonly name = '布偶'
	readonly gist = '救起來的人多兩成血'
	readonly traits = [new Merciful(0.2)]
}
class WindingKey extends Charm {
	readonly id = 'windingKey'
	readonly name = '發條鑰匙'
	readonly gist = '整套擋下來，下回合多一點'
	readonly traits = [new Answer((ctx) => ctx.rally(1))]
}
/** 赫蘭換下王冠之後戴的那一個 */
class ForemanBand extends Charm {
	readonly id = 'foremanBand'
	readonly name = '工頭的鐵箍'
	readonly gist = '血越少，挨得越輕'
	readonly traits = [new Cornered(0.6, 0.7)]
}
/** 有人用它在牆上一路做記號，剩這麼一小截 */
class ChalkStub extends Charm {
	readonly id = 'chalkStub'
	readonly name = '石灰筆頭'
	readonly gist = '從側面下手，多一成'
	readonly traits = [new Opening(1.1, ({ flank }) => flank)]
}

export const GEAR: Record<GearId, Gear> = {
	gateShield: new GateShield(),
	gateBar: new GateBar(),
	emptyHook: new EmptyHook(),
	birdCage: new BirdCage(),
	blackQuill: new BlackQuill(),
	ragDoll: new RagDoll(),
	windingKey: new WindingKey(),
	foremanBand: new ForemanBand(),
	chalkStub: new ChalkStub(),
}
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
