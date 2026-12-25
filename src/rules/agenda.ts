// 排好的行程：提前公布接下來幾回合要用什麼招、打哪裡。公布了就不改，所以打哪裡不看人站在哪。
// 地點永遠是真的，時間不一定：牠越走越快，會把下一項提前一起打。被冰拖慢的時候快不起來。
import type { Shape } from './arena.js'

/** 行程上的一項。只放一個範圍：兩項疊在一起時畫面才畫得下 */
export interface Errand {
	move: string
	shapes: Shape[]
}
export abstract class Agenda {
	/** 公布幾項 */
	abstract readonly ahead: number
	/** 這一幕打到第 beats 回合時，把下一項提前的機率 */
	abstract haste(beats: number): number
	/** 這回合的兩種可能：只打第一項，或連下一項一起 */
	options([now, next]: readonly Errand[]): [Shape[], Shape[]] {
		return [now.shapes, next ? [...now.shapes, ...next.shapes] : now.shapes]
	}
	/** 打完之後劃掉幾項 */
	done(pick: 0 | 1): number {
		return pick + 1
	}
}
/** 上緊的發條：每回合快一點，快到一個頭 */
export class Clockwork extends Agenda {
	constructor(
		readonly ahead: number,
		private readonly from: number,
		private readonly step: number,
		private readonly most: number,
	) {
		super()
	}
	haste(beats: number): number {
		return Math.min(this.most, this.from + this.step * beats)
	}
}
