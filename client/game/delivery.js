// 元素怎麼從人身上到目標：用哪一招動作、飛多久、走什麼路線。新的送法補一個 Delivery 子類別、登記進 DELIVERIES。
export class Delivery {
	/** core.js 的 MOVES 裡的哪一招 */
	move = ''
	/** 帶著瓶子 */
	vessel = false
	constructor() {
		if (new.target === Delivery) throw new Error('Delivery 是抽象的')
	}
	/** 離手後飛多久（毫秒） */
	flight(_dist) {
		throw new Error('Delivery.flight 要由子類別實作')
	}
	/** 路線最高點比直線高多少 */
	rise(_dist) {
		return 0
	}
	/** 飛到 k（0～1）時在哪 */
	place(out, from, to, k) {
		const d = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z)
		return out.set(
			from.x + (to.x - from.x) * k,
			from.y + (to.y - from.y) * k + this.rise(d) * 4 * k * (1 - k),
			from.z + (to.z - from.z) * k,
		)
	}
}
/** 動作到第 t 秒，東西在哪根骨頭、沿骨頭多遠 */
export function holdAt(move, t) {
	if (!move.slide) return move.from
	const [near, until] = move.slide,
		k = Math.min(1, Math.max(0, (t - move.grab) / (until - move.grab)))
	return [move.from[0], near + (move.from[1] - near) * k * k * (3 - 2 * k)]
}
/** 拋：弧線，越遠越高、越久 */
class Lob extends Delivery {
	move = 'throw'
	vessel = true
	flight(dist) {
		return 260 + 42 * dist
	}
	rise(dist) {
		return 0.18 + 0.1 * dist
	}
}
/** 施法：一道光幾乎直直飛過去 */
class Bolt extends Delivery {
	move = 'invoke'
	flight(dist) {
		return 150 + 26 * dist
	}
	rise(dist) {
		return 0.03 * dist
	}
}
export const DELIVERIES = { throw: new Lob(), spell: new Bolt() }
