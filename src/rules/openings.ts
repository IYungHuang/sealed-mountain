// 同一個場地可以有好幾種開場：誰站哪、誰在高處、誰還沒到、誰背對著人。
// 開場是資料（Opening），怎麼挑是 Casting 的子類別；規則核心只問 pick，不認得任何一關。
import type { Vec } from './arena.js'

/** 這種開場裡，某個敵人和平常哪裡不同；沒寫的照 Encounter.foes */
export interface Stance {
	at?: Vec
	/** 站在離地多高的地方：下來之前不走動，近戰也搆不到 */
	perch?: number
	/** 面朝哪（弧度）；沒寫就是朝著來的人 */
	facing?: number
	/** 還沒到，等事件叫牠進來 */
	absent?: boolean
}
export interface Opening {
	readonly id: string
	/** 英雄的站位，依座位 */
	readonly start: readonly Vec[]
	readonly foes?: Readonly<Record<string, Stance>>
}
/** 這支隊伍在這裡的經歷 */
export interface Past {
	readonly won: number
	readonly lost: number
}
export const FRESH: Past = { won: 0, lost: 0 }

export abstract class Casting {
	abstract readonly openings: readonly [Opening, ...Opening[]]
	/** roll：0～1，同一場問幾次都一樣 */
	abstract pick(past: Past, roll: number): Opening
}

/** 照這支隊伍的經歷：第一次來、輸過一次、打贏之後再來，各有各的開場 */
export class Remembered extends Casting {
	readonly openings: readonly [Opening, ...Opening[]]
	/** often：打贏之後有幾成的機會換成 after */
	constructor(
		private readonly first: Opening,
		private readonly beaten: Opening,
		private readonly after: Opening,
		private readonly often = 0.5,
	) {
		super()
		this.openings = [first, beaten, after]
	}
	pick({ won, lost }: Past, roll: number): Opening {
		if (won) return roll < this.often ? this.after : this.first
		return lost ? this.beaten : this.first
	}
}
/** 每次都隨機一種 */
export class Shuffled extends Casting {
	constructor(readonly openings: readonly [Opening, ...Opening[]]) {
		super()
	}
	pick(_past: Past, roll: number): Opening {
		return this.openings[
			Math.min(this.openings.length - 1, Math.floor(roll * this.openings.length))
		]
	}
}
/** 永遠同一種：測試與模擬各種開場時用 */
export class Always extends Casting {
	readonly openings: readonly [Opening]
	constructor(one: Opening) {
		super()
		this.openings = [one]
	}
	pick(): Opening {
		return this.openings[0]
	}
}
