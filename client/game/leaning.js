// 站著的時候手撐在牆上，偶爾敲一下。手由 pose/press.ts 釘在這裡給的位置。
/** 從收手到敲到牆，多久（毫秒） */
export const RAP = 280
/** 敲之前手往後收多少（公尺） */
const DRAW = 0.24
/** 手放上去、放下來各要多久（毫秒） */
const REST = 700

export class Leaning {
	/** at：手腕撐在哪（舞台座標），牆在 -z 那邊 */
	constructor({ at }) {
		this.at = at
		/** 撐得多牢 0～1 */
		this.k = 0
		this.time = Infinity
	}
	rap() {
		this.time = 0
	}
	step(dv, on) {
		this.time += dv
		this.k = Math.max(0, Math.min(1, this.k + (on ? dv : -dv) / REST))
	}
	/** 手離牆多遠：慢慢收、快快敲 */
	get off() {
		const k = this.time / RAP
		if (k >= 1) return 0
		return DRAW * (k < 0.7 ? Math.sin((k / 0.7) * (Math.PI / 2)) : (1 - k) / 0.3)
	}
	wrist(to) {
		return to.set(this.at.x, this.at.y, this.at.z + this.off)
	}
}
