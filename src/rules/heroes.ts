// 英雄：血量、腳程、元素、傷害的脾氣都在這裡。規則核心與畫面只問 heroOf，不認得任何一位英雄。
import { STRIDE } from './arena.js'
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
	/** 帶的兩種元素，自己的兩種就能互相反應 */
	abstract readonly elements: readonly [Element, Element]
	readonly maxHp: number = 100
	/** 一點行動點走幾公尺 */
	readonly stride: number = STRIDE
	/** 一回合能放幾次元素 */
	readonly casts: number = 1
	/** 元素能放多遠 */
	readonly castRange: number = 7
	/** 出招傷害倍率 */
	readonly might: number = 1
	/** 全段格擋後反擊的倍率 */
	readonly riposte: number = 1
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

class Knight extends Hero {
	readonly id = 'knight'
	readonly name = '騎士'
	readonly melee = true
	readonly elements = ['oil', 'fire'] as const
}
class Mage extends Hero {
	readonly id = 'mage'
	readonly name = '法師'
	readonly melee = false
	readonly elements = ['ice', 'water'] as const
}
class Archer extends Hero {
	readonly id = 'archer'
	readonly name = '弓手'
	readonly melee = false
	readonly elements = ['fire', 'oil'] as const
}
class Paladin extends Hero {
	readonly id = 'paladin'
	readonly name = '聖騎士'
	readonly melee = true
	readonly elements = ['water', 'fire'] as const
}

/** 順序就是房間裡 hero 的編號，只能往後加 */
export const HEROES: readonly Hero[] = [new Knight(), new Mage(), new Archer(), new Paladin()]
export const heroOf = (p: { hero: number }): Hero => HEROES[p.hero]
