// 場上立著的東西。房間裡只存 { kind, x, z, standing }；擋不擋路、能不能躲、能不能推倒由這裡的類別決定。
import type { Vec } from './arena.js'
import type { Element } from './surfaces.js'

export type PropKind =
	'pillar' | 'boulder' | 'rack' | 'barrel' | 'load' | 'course' | 'brace' | 'vine' | 'cart'
export interface PropState extends Vec {
	kind: PropKind
	standing: boolean
	/** 著火了，還會燒幾回合 */
	burn?: number
}

/** 著火或燒完之後變成什麼樣子 */
export interface PropFate {
	standing: boolean
	burn?: number
	/** 在原地潑出的元素，依序 */
	pours?: readonly Element[]
	/** 燒的是木頭：火更旺，會往外蔓延 */
	fed?: boolean
}

/** 擋路形狀的一小塊：離中心多遠、多大 */
export interface Foot extends Vec {
	r: number
}
/** 頂板塌下來：砸到誰、多痛。敵人塊頭大，波及的範圍也遠 */
export interface Cavein {
	/** 這麼近的敵人會被砸到（從身體邊緣算） */
	foes: number
	/** 這麼近的人會被砸到，也砸得到矮的東西 */
	near: number
	hurt: number
}

export abstract class TerrainProp {
	abstract readonly kind: PropKind
	abstract readonly name: string
	/** 擋路與擋刀的半徑（公尺） */
	abstract readonly radius: number
	/** 躲在後面多近才算有掩護；0 是擋不了 */
	readonly cover: number = 0
	/** 擋路的形狀：長條的東西用幾個小圓排起來；沒寫就是一個 radius 大的圓 */
	readonly feet: readonly Foot[] = []
	/** 推倒之後不是砸過去，而是原地塌下來 */
	readonly cavein: Cavein | null = null
	/** 替人擋了一下也不會壞 */
	readonly sturdy: boolean = false
	/** 有輪子，沿著軌道跑，見 rails.ts：推了不會倒。數字是撞到自己人多痛 */
	readonly rolls: number = 0
	/** 推向魔王的傷害；0 是推不動 */
	readonly topple: number = 0
	/** 被火碰到；null 是燒不起來。direct：有人親手點的，不是火自己蔓延過來 */
	catchFire(_direct: boolean): PropFate | null {
		return null
	}
	/** 燒到最後一回合 */
	burnOut(): PropFate {
		return { standing: false }
	}
	/** 推到魔王腳邊會潑出什麼，依序 */
	load(_burning: boolean): readonly Element[] {
		return []
	}
}

class Pillar extends TerrainProp {
	readonly kind = 'pillar'
	readonly name = '石柱'
	readonly radius = 0.55
	override readonly cover = 2.6
	override readonly topple = 40
}

/** 石雨留下的落石：矮，要貼近才躲得住，推過去也輕一點 */
class Boulder extends TerrainProp {
	readonly kind = 'boulder'
	readonly name = '落石'
	readonly radius = 0.6
	override readonly cover = 2
	override readonly topple = 24
}

/** 木架燒幾回合才垮；燒著的時候擋不了刀 */
export const RACK_BURN = 2
/** 釘死的木架：擋刀，但怕火。燒起來就沒得躲，推過去則是一團火 */
class Rack extends TerrainProp {
	readonly kind: PropKind = 'rack'
	readonly name: string = '木架'
	readonly radius = 0.6
	override readonly cover = 2.2
	override readonly topple: number = 20
	override catchFire(): PropFate {
		return { standing: true, burn: RACK_BURN, pours: ['fire'], fed: true }
	}
	override load(burning: boolean): readonly Element[] {
		return burning ? ['fire'] : []
	}
}

/** 藤蔓：灌了水的根鬚竄起來的一叢。擋刀，怕火，太軟推不動 */
class Vine extends Rack {
	override readonly kind: PropKind = 'vine'
	override readonly name = '藤蔓'
	override readonly topple = 0
}

/** 油桶：擋不了刀。碰到火就炸，推過去潑出一片油 */
class Barrel extends TerrainProp {
	readonly kind = 'barrel'
	readonly name = '油桶'
	readonly radius = 0.45
	override readonly topple = 14
	override catchFire(direct: boolean): PropFate {
		return direct ? this.burnOut() : { standing: true, burn: 1 }
	}
	override burnOut(): PropFate {
		return { standing: false, pours: ['oil', 'fire'] }
	}
	override load(burning: boolean): readonly Element[] {
		return burning ? ['oil', 'fire'] : ['oil']
	}
}

/** 礦斗砸下後留在原地的鐵斗：矮，貼近才躲得住 */
class Load extends TerrainProp {
	readonly kind = 'load'
	readonly name = '礦斗'
	readonly radius = 0.8
	override readonly cover = 2
}

/** 砌到一半的矮牆：擋刀也擋路，推得倒 */
class Course extends TerrainProp {
	readonly kind = 'course'
	readonly name = '矮牆'
	readonly radius = 1.1
	override readonly cover = 2.4
	override readonly topple = 26
	override readonly feet = [-0.75, 0, 0.75].map((x) => ({ x, z: 0, r: 0.36 }))
}
/** 撐著頂板的木頭：太細，擋不了刀。拆掉就塌，敵我都砸，旁邊的矮牆也一起垮 */
class Brace extends TerrainProp {
	readonly kind = 'brace'
	readonly name = '撐木'
	readonly radius = 0.35
	override readonly topple = 44
	override readonly cavein = { foes: 3.7, near: 2.2, hurt: 14 }
}

/** 礦車燒幾回合：裡面是煤 */
const COAL_BURN = 3
/** 軌道上的礦車：推了就往前衝，撞到人才停。裡面有煤，點得著，燒完還是一台車 */
class Cart extends TerrainProp {
	readonly kind = 'cart'
	readonly name = '礦車'
	readonly radius = 0.75
	override readonly cover = 2
	override readonly topple = 34
	override readonly rolls = 16
	override readonly sturdy = true
	override catchFire(): PropFate {
		return { standing: true, burn: COAL_BURN }
	}
	override burnOut(): PropFate {
		return { standing: true }
	}
	override load(burning: boolean): readonly Element[] {
		return burning ? ['fire'] : []
	}
}

export const PROPS: Record<PropKind, TerrainProp> = {
	pillar: new Pillar(),
	boulder: new Boulder(),
	rack: new Rack(),
	barrel: new Barrel(),
	load: new Load(),
	course: new Course(),
	brace: new Brace(),
	vine: new Vine(),
	cart: new Cart(),
}
/** 現在躲在後面多近才算有掩護：燒起來的東西擋不了 */
export const shelterOf = (p: PropState): number => (p.burn ? 0 : propOf(p).cover)
export const propOf = (p: Pick<PropState, 'kind'>): TerrainProp => PROPS[p.kind]
