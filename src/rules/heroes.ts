// 英雄：血量、腳程、身上帶的元素、傷害的脾氣都在這裡。規則核心與畫面只問 heroOf，不認得任何一位英雄。
import { STRIDE } from './arena.js'
import type { Resists } from './resist.js'
import { type ElementSource, Flask, type Flasks, Spell } from './sources.js'
import type { Element } from './surfaces.js'

/** 近戰離開近身、遠程踏進近身都打八折 */
export const OFF_RANGE = 0.8
/** 站著不走會被看穿：連續幾回合沒換位置，傷害打幾折 */
export const STAY_MULT: readonly number[] = [1, 0.85, 0.7]

export abstract class Hero {
	abstract readonly id: string
	abstract readonly name: string
	/** 近戰只打得到近處，近身全額；遠程相反 */
	abstract readonly melee: boolean
	/** 開場腰上帶的瓶子 */
	abstract readonly flasks: Flasks
	/** 不靠瓶子就會的 */
	readonly spells: readonly ElementSource[] = []
	/** 普通出招也是魔力：會被魔力抗性減輕 */
	readonly arcane: boolean = false
	/** 能把箭尖探進火裡，下一箭帶火 */
	readonly kindles: boolean = false
	readonly maxHp: number = 100
	/** 天生的抗性與弱點 */
	readonly resists: Resists = {}
	/** 一點行動點走幾公尺 */
	readonly stride: number = STRIDE
	/** 爬上高處不必多花點數 */
	readonly nimble: boolean = false
	/** 出招傷害倍率 */
	readonly might: number = 1
	/** 全段格擋後反擊的倍率 */
	readonly riposte: number = 1
	/** 替多近的隊友擋下一段（公尺）；0 是不會 */
	readonly ward: number = 0
	/** 站在不拿手的距離，傷害打幾折 */
	protected readonly offRange: number = OFF_RANGE
	/** 連續幾回合沒換位置的折扣 */
	protected readonly staleness: readonly number[] = STAY_MULT
	/** 這回合換過位置的倍率 */
	protected readonly onTheMove: number = 1

	atRange(near: boolean): number {
		return this.melee === near ? 1 : this.offRange
	}
	/** moved：這回合走得夠遠；stay：在這之前連續幾回合沒走 */
	footing(moved: boolean, stay: number): number {
		return moved ? this.onTheMove : this.staleness[Math.min(stay, this.staleness.length - 1)]
	}
}

/** 貼身搏命：反擊最痛，離開近身就使不上力 */
class Knight extends Hero {
	readonly id = 'knight'
	readonly name = '騎士'
	readonly melee = true
	readonly flasks = { oil: 2, fire: 1 }
	override readonly maxHp = 110
	override readonly resists = {
		fire: 0.18,
		ice: -0.22,
		water: -0.06,
		oil: 0.05,
		poison: 0.08,
		wind: 0.12,
	}
	override readonly riposte = 1.3
	protected override readonly offRange = 0.7
}
/** 遠處布局：冰與水靠施法，放得遠、放得多，被貼身就施展不開 */
class Mage extends Hero {
	readonly id = 'mage'
	readonly name = '法師'
	readonly melee = false
	override readonly arcane = true
	readonly flasks = { fire: 1 }
	override readonly spells = [new Spell('ice', 10, 2), new Spell('water', 10, 2)]
	override readonly maxHp = 82
	override readonly might = 1.1
	override readonly resists = {
		fire: -0.2,
		ice: 0.25,
		water: 0.08,
		oil: -0.1,
		poison: -0.16,
		wind: -0.18,
	}
	protected override readonly offRange = 0.6
}
/** 遊走：跑得快，換過位置那一箭更痛，站著不動很快就沒用 */
class Archer extends Hero {
	readonly id = 'archer'
	readonly name = '弓手'
	readonly melee = false
	readonly flasks = { oil: 1 }
	override readonly kindles = true
	override readonly maxHp = 85
	override readonly resists = {
		fire: -0.05,
		ice: 0.06,
		water: 0.2,
		oil: -0.18,
		poison: 0.12,
		wind: -0.1,
	}
	override readonly stride = 3
	override readonly nimble = true
	protected override readonly onTheMove = 1.2
	protected override readonly staleness = [1, 0.75, 0.55]
}
/** 護住隊友：最耐打，走得慢、打得輕，替身旁的人擋一段 */
class Paladin extends Hero {
	readonly id = 'paladin'
	readonly name = '聖騎士'
	readonly melee = true
	readonly flasks = { water: 2 }
	override readonly maxHp = 120
	override readonly resists = {
		fire: 0.08,
		ice: -0.05,
		water: -0.15,
		oil: 0.22,
		poison: -0.04,
		wind: 0.3,
	}
	override readonly stride = 2
	override readonly might = 0.8
	override readonly ward = 3.2
}

/** 順序就是房間裡 hero 的編號，只能往後加 */
export const HEROES: readonly Hero[] = [new Knight(), new Mage(), new Archer(), new Paladin()]
export const heroOf = (p: { hero: number }): Hero => HEROES[p.hero]

const ORDER: readonly Element[] = ['oil', 'fire', 'water', 'ice', 'poison', 'wood']
const FLASKS = new Map(ORDER.map((e) => [e, new Flask(e)]))
/** 這個人身上全部的元素來源，用完的也在；順序就是按鈕的順序 */
export const sourcesOf = (p: { hero: number; flasks: Flasks }): readonly ElementSource[] => [
	...heroOf(p).spells,
	...ORDER.filter((e) => p.flasks[e] !== undefined).map((e) => FLASKS.get(e)!),
]
