// 敵人身上有方向的防護。規則、AI 與預覽只問它「這個角度過得去幾成」；新的防護＝新的子類別。

export abstract class FoeGuard {
	/** 偏離正面幾弧度起算繞到側面，吃得到側擊的加成 */
	abstract readonly flank: number
	/** 偏離正面 off 弧度（0～π）打過去，傷害過得去幾成 */
	abstract through(off: number): number
}

/** 舉在身前的盾：正對著最厚，越往旁邊越擋不到。沒有哪個角度是零 */
export class FrontShield extends FoeGuard {
	constructor(
		/** 正面擋掉幾成 */
		private readonly block: number,
		/** 到這個角度為止都是最厚 */
		private readonly full: number,
		/** 從這個角度起完全擋不到 */
		private readonly bare: number,
	) {
		super()
	}
	get flank(): number {
		return this.bare
	}
	through(off: number): number {
		const k = Math.max(0, Math.min(1, (this.bare - off) / (this.bare - this.full)))
		return 1 - this.block * k
	}
}
