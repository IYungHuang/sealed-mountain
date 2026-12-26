// 搭著東西走的一段路：人踏進籃子，籃子上去，再踏出來。
// 跟走路的 Route、被風推的 Buffet 同一個介面（step 回傳這一刻的動作，走完回傳 null）。
import { BossCine } from './core.js'

const { clamp, lerp, smooth } = BossCine
const flat = (a, b) => Math.hypot(b.x - a.x, b.z - a.z)

export class Ride {
	/** 踏進去或踏出來每公尺多久、最短多久（毫秒） */
	static PACE = 260
	static LEAST = 280
	/** from、to：人從哪到哪；low、high：載具在兩頭停在哪；都是場上座標，y 是高度 */
	constructor({ from, to, low, high }) {
		if (new.target === Ride) throw new Error('Ride 是抽象的')
		this.up = to.y > from.y
		Object.assign(this, { from: { ...from }, to: { ...to }, low, high })
		this.t = 0
		const [a, b] = this.up ? [low, high] : [high, low]
		this.on = a
		this.off = b
		this.legs = [flat(from, a), 0, flat(b, to)].map((d, i) =>
			i === 1 ? this.length : Math.max(Ride.LEAST, d * Ride.PACE),
		)
	}
	/** 載具動多久（毫秒）
	 * @returns {number} */
	get length() {
		throw new Error('Ride.length 要由子類別實作')
	}
	/** 走到 k（0～1）時，載具在兩頭之間的幾成
	 * @returns {number} */
	along(_k) {
		throw new Error('Ride.along 要由子類別實作')
	}
	get done() {
		return this.t >= this.legs[0] + this.legs[1] + this.legs[2]
	}
	/** 載具現在幾成高：0 在底下、1 在上面 */
	get height() {
		const k = this.along(clamp((this.t - this.legs[0]) / this.legs[1], 0, 1))
		return this.up ? k : 1 - k
	}
	step(dv, home) {
		this.t += dv
		if (this.done) {
			Object.assign(home, this.to)
			return null
		}
		const [a, b, c] = this.legs,
			walk = (p, q, k) => {
				home.x = lerp(p.x, q.x, k)
				home.z = lerp(p.z, q.z, k)
				home.y = lerp(p.y, q.y, smooth(0, 1, k)) + Math.sin(k * Math.PI) * 0.12
				return {
					clip: 'Run',
					clipT: (k * 0.32) % 0.633,
					yaw: Math.atan2(q.x - p.x, q.z - p.z),
					turn: 0.02,
				}
			}
		if (this.t < a) return walk(this.from, this.on, this.t / a)
		if (this.t < a + b) {
			const k = this.height
			for (const axis of ['x', 'y', 'z']) home[axis] = lerp(this.low[axis], this.high[axis], k)
			return { clip: null, clipT: 0, yaw: Math.atan2(-home.x, 1), turn: 0.004 }
		}
		return walk(this.off, this.to, (this.t - a - b) / c)
	}
	ladderWithin() {
		return null
	}
}
/** 配重吊籃：先頓一下，配重一沉就衝上去，到頂再晃停 */
export class BasketRide extends Ride {
	get length() {
		return 1350
	}
	along(k) {
		return smooth(0.06, 0.92, k) + Math.sin(clamp((k - 0.8) / 0.2, 0, 1) * Math.PI) * 0.02
	}
}
