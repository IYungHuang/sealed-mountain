// 走路：一條路線、上面的梯子、走到哪了。英雄與敵人都用這一份，只差在速度、步伐與會不會爬梯。梯子見 ladder.js
import { BossCine } from './core.js'

const { lerp } = BossCine

export class Route {
	/**
	 * speed：每秒幾公尺；longest：整條最久走幾毫秒，太遠就加快；
	 * climbMs：爬一把梯子多久；ladders：會爬的才給；inclines：石階與坡道，見 incline.js
	 */
	constructor({ speed, lift, ladders = [], inclines = [], climbMs = 0, longest = Infinity }) {
		Object.assign(this, { speed, lift, ladders, inclines, climbMs, longest })
		this.segs = []
		this.gone = 0
		this.rate = 1
	}
	get done() {
		return !this.segs.length
	}
	costOf(s) {
		return s.ladder ? this.climbMs : (s.len / this.speed) * 1000
	}
	/** 接在目前的路線後面；from：現在站的地方 */
	add(from, path) {
		const tail = this.segs[this.segs.length - 1]
		let at = tail ? tail.b : { x: from.x, z: from.z },
			y = tail ? tail.y : this.lift(from.x, from.z)
		const run = (b) => {
			const len = Math.hypot(b.x - at.x, b.z - at.z)
			if (len <= 0.02) return
			// 正好從石階的一頭到另一頭：高度跟著階面走
			const slope = this.inclines.find((l) => l.way(at, b)),
				way = slope?.way(at, b)
			this.segs.push({ a: at, b: { x: b.x, z: b.z }, len, y, t: 0, slope, way })
			if (slope) y = this.segs.at(-1).y = way > 0 ? slope.y : slope.base
			at = { x: b.x, z: b.z }
		}
		path.forEach((b, n) => {
			const next = path[n + 1],
				ladder = next && this.ladders.find((l) => l.is(b))
			if (!ladder) return run(b)
			// 下一段踩在梯子哪一頭的高度，就是往哪邊去；兩頭都不是就只是路過
			const mid = this.lift((b.x + next.x) / 2, (b.z + next.z) / 2),
				up = Math.abs(mid - ladder.y) < Math.abs(mid - ladder.base)
			if (Math.abs(y - (up ? ladder.y : ladder.base)) < 0.2) return
			run(up ? ladder.foot : ladder.ledge)
			y = up ? ladder.y : ladder.base
			at = up ? ladder.ledge : ladder.foot
			this.segs.push({ ladder, up, b: at, y, t: 0 })
		})
		const total = this.segs.reduce((n, s) => n + this.costOf(s), 0)
		this.rate = Math.max(1, total / this.longest)
		this.gone = 0
		return this
	}
	/**
	 * 推進 home，回傳這一刻在做什麼；走完回傳 null。
	 * 走：{ gone, yaw }；爬：{ ladder, at, yaw }
	 */
	step(dv, home) {
		let left = dv * this.rate
		while (this.segs.length) {
			const s = this.segs[0],
				full = this.costOf(s),
				go = Math.min(left, full - s.t)
			s.t += go
			left -= go
			const k = full ? s.t / full : 1
			if (s.ladder) {
				// at：爬到哪了，0 在地上、1 在台面上；往下爬就是倒著走
				const at = s.up ? k : 1 - k
				Object.assign(home, s.ladder.body(at))
				if (k < 1) return { ladder: s.ladder, at, yaw: s.ladder.yaw }
			} else {
				this.gone += (this.speed * go) / 1000
				home.x = lerp(s.a.x, s.b.x, k)
				home.z = lerp(s.a.z, s.b.z, k)
				home.y = s.slope ? s.slope.height(k, s.way) : s.y || this.lift(home.x, home.z)
				if (k < 1) return { gone: this.gone, yaw: Math.atan2(s.b.x - s.a.x, s.b.z - s.a.z) }
			}
			this.segs.shift()
		}
		return null
	}
	/** 正在爬，或再走 near 公尺就要爬的那把梯子 */
	ladderWithin(near) {
		const [a, b] = this.segs
		if (a?.ladder) return a.ladder
		return b?.ladder && a.len * (1 - a.t / this.costOf(a)) < near ? b.ladder : null
	}
}
