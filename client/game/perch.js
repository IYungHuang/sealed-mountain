// 站在高處的敵人：蹲在屋頂、鷹架、床板上，直到規則說他下來了。
// Descent 是下來的方式：自己跳的、站不住摔的；要別的下法就多一個子類別。
import { BossCine } from './core.js'

const { clamp, lerp } = BossCine

/** 從一個高處到地面的一趟 */
export class Descent {
	constructor({ from, to }) {
		Object.assign(this, { from, to, t: 0 })
		this.ms = this.length(Math.max(0, from.y - to.y))
	}
	/** 掉這麼高要多久（毫秒） */
	length(_fall) {
		throw new Error('沒有寫要多久')
	}
	/** 走到 k（0～1）時的高度 */
	heightAt(_k) {
		throw new Error('沒有寫高度')
	}
	/** 這段演哪個動作 { clip, t }；沒有是 null */
	pose() {
		return null
	}
	/** 落地多重 0～1 */
	get weight() {
		return 0.5
	}
	get done() {
		return this.t >= this.ms
	}
	/** 走 dv 毫秒；回傳現在的位置 */
	step(dv) {
		this.t += dv
		const k = clamp(this.t / this.ms, 0, 1)
		return {
			x: lerp(this.from.x, this.to.x, k),
			z: lerp(this.from.z, this.to.z, k),
			y: this.heightAt(k),
		}
	}
}
/** 看準了跳下來：先往上提一點 */
export class Leap extends Descent {
	length(fall) {
		return 420 + Math.sqrt(fall) * 170
	}
	heightAt(k) {
		return lerp(this.from.y, this.to.y, k * k) + Math.sin(k * Math.PI) * 0.45
	}
}
/** 腳下沒了：越掉越快，摔得重 */
export class Slip extends Descent {
	length(fall) {
		return 260 + Math.sqrt(fall) * 260
	}
	heightAt(k) {
		return lerp(this.from.y, this.to.y, k ** 2.2)
	}
	pose() {
		return { clip: 'Hit', t: Math.min(0.3, this.t / 1000) }
	}
	get weight() {
		return 1
	}
}

/** 記得一個敵人現在踩在多高，下來的時候演一趟 */
export class Perch {
	constructor() {
		this.y = null
		this.way = null
		/** 出招躍下來之前站多高 */
		this.high = null
	}
	get falling() {
		return !!this.way
	}
	/** 現在的腳比地面高多少 */
	over(ground) {
		return Math.max(0, (this.y ?? 0) - ground)
	}
	/** 規則說的高度：第一次看到直接站上去；變低了就演下來。hurt：這一下有沒有掉血 */
	follow(y, at, spot, ground, hurt) {
		if (this.y === null || y >= this.y) {
			this.y = y
			return
		}
		if (this.way) return
		const Way = hurt ? Slip : Leap
		this.way = new Way({ from: { ...at, y: this.y }, to: { ...spot, y: ground } })
	}
	/** 出招躍下來的：跟著那一招走了 k（0～1），落地就不在高處了 */
	leave(k) {
		if (!this.y) return
		this.high ??= this.y
		this.y = this.high * (1 - k)
		if (k >= 1) this.high = null
	}
	/** 下來的那一段；回傳位置，落地那一刻 landed 是那一下多重 */
	step(dv) {
		const { way } = this,
			now = way.step(dv)
		this.y = now.y
		if (!way.done) return { ...now, landed: 0 }
		this.way = null
		this.y = 0
		return { ...now, landed: way.weight }
	}
}
