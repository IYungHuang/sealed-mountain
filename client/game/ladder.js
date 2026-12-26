// 梯子：靠在平台的哪一邊由平台的矩形算出來；爬的人身體、手、腳在哪也由它決定。
// 梯子模型、走位、姿勢與鏡頭都讀這一份，換一把梯子只換數字。座標都是場上的位置，地面是 0；
// 梯子可以架在任何一層上，從 base 爬到 y。
import { BossCine } from './core.js'

const { clamp, lerp, smooth } = BossCine

/** ladder.glb 本身的尺寸 */
export const RAIL = {
	/** 橫檔從哪個高度開始、隔多遠、幾根 */
	first: 0.24,
	gap: 0.267,
	rungs: 7,
	/** 立柱原本到哪；從 neck 以上拉長，跨上台面時手才有東西扶 */
	neck: 1.95,
	stretch: 1.8,
	top: 1.95 + (2.156 - 1.95) * 1.8,
	/** 左右離中線多遠 */
	half: 0.3,
	/** 往平台斜多少（每公尺） */
	lean: 0.09,
	/** 模型放在平台邊緣外多遠；左右放大多少 */
	out: 0.14,
	wide: 1.15,
}
/** 腳踝比踩著的橫檔高多少、往外多少 */
const ANKLE = { up: 0.07, out: 0.1 }
/** 走到梯子前、換手換腳往上、翻上台面，各在什麼時候結束 */
const REACH = 0.1,
	CLIMB = 0.76

export class Ladder {
	/** 爬之前站在多外面、爬的時候身體離邊緣多遠、爬完站在多裡面 */
	static FOOT = 0.65
	static HANG = 0.5
	static LEDGE = 0.73
	/** deck：平台的矩形；at：梯口；y：台面多高；base：梯腳踩在多高的地方 */
	constructor(deck, at, y, base = 0) {
		const edges = [
			[at.x - deck.x0, -1, 0],
			[deck.x1 - at.x, 1, 0],
			[at.z - deck.z0, 0, -1],
			[deck.z1 - at.z, 0, 1],
		]
		const [, nx, nz] = edges.reduce((a, b) => (b[0] < a[0] ? b : a))
		/** 從平台往外的方向 */
		this.out = { x: nx, z: nz }
		this.x = at.x
		this.z = at.z
		this.y = y
		this.base = base
		this.foot = this.off(Ladder.FOOT)
		this.ledge = this.off(-Ladder.LEDGE)
		/** 爬的人面向平台 */
		this.yaw = Math.atan2(-nx, -nz)
		/** 模型直的放大多少：最上面那根橫檔剛好跟台面一樣高，才跨得過去 */
		this.tall = (y - base || 1.5) / (RAIL.first + RAIL.gap * (RAIL.rungs - 1))
		this.top = base + RAIL.top * this.tall
	}
	/** 往外 d 公尺、往側邊 side 公尺的地方 */
	off(d, side = 0) {
		const { x, z } = this.out
		return { x: this.x + x * d - z * side, z: this.z + z * d + x * side }
	}
	is(p) {
		return Math.hypot(p.x - this.x, p.z - this.z) < 0.02
	}
	/** 第 n 根橫檔多高；-1 以下是梯腳，超出去是台面 */
	rung(n) {
		return n < 0 ? this.base : Math.min(this.y, this.base + (RAIL.first + RAIL.gap * n) * this.tall)
	}
	/** 梯子在這個高度離平台邊緣多遠 */
	face(y) {
		return RAIL.out + 0.02 - (RAIL.lean * (y - this.base)) / this.tall
	}
	/** 爬到第幾步、這一步走了多少 */
	beat(at) {
		const steps = RAIL.rungs,
			s = clamp((at - REACH) / (CLIMB - REACH), 0, 1) * steps,
			n = Math.min(steps - 1, Math.floor(s))
		return { n, k: smooth(0, 1, s - n), over: clamp((at - CLIMB) / (1 - CLIMB), 0, 1) }
	}
	/** 身體在哪：y 是腳底的高度 */
	body(at) {
		const { n, k, over } = this.beat(at),
			near = lerp(Ladder.FOOT, Ladder.HANG, smooth(0, REACH, at)),
			d = lerp(near, -Ladder.LEDGE, smooth(0.12, 1, over)),
			y = lerp(this.rung(n - 2), this.rung(n - 1), k)
		return { ...this.off(d), y: lerp(y, this.y, smooth(0, 0.6, over)) }
	}
	/** 踩在第 n 根橫檔上的腳踝；超過最上面就踩在台面上 */
	step(n, side) {
		if (n < 0) return { ...this.off(Ladder.FOOT - 0.1, side), y: this.base + ANKLE.up }
		if (n >= RAIL.rungs)
			return { ...this.off(n > RAIL.rungs ? -0.72 : -0.42, side), y: this.y + ANKLE.up }
		const y = this.rung(n)
		return { ...this.off(this.face(y) + ANKLE.out, side), y: y + ANKLE.up }
	}
	/** 兩隻腳踝在哪；side：1 或 -1。單數步是左腳，雙數步是右腳 */
	ankle(at, side) {
		const { n, k, over } = this.beat(at),
			odd = side > 0 ? 1 : 0,
			x = side * 0.11
		// 正在跨的那一步；翻上台面算最後兩步
		const step = over ? (over < 0.5 ? RAIL.rungs : RAIL.rungs + 1) : n,
			go = over ? smooth(0, 1, (over % 0.5) * 2 || (over === 1 ? 1 : 0)) : k
		const last = step % 2 === odd ? step - 2 : step - 1
		if (step % 2 !== odd) return this.step(last, x)
		const a = this.step(last, x),
			b = this.step(step, x),
			lift = Math.sin(go * Math.PI) * 0.07
		return {
			x: lerp(a.x, b.x, go),
			y: lerp(a.y, b.y, go) + lift,
			z: lerp(a.z, b.z, go),
			// 抬腳時先往外收一點，才不會踢到橫檔
			out: Math.sin(go * Math.PI) * 0.06,
		}
	}
	/** 手抓在立柱的哪裡；跟對側的腳一起換 */
	grip(at, side) {
		const { n, k, over } = this.beat(at),
			odd = side > 0 ? 0 : 1,
			tall = (m) => Math.min(this.top - 0.06, this.rung(m - 1) + 1.32),
			y = n % 2 === odd && !over ? lerp(tall(n - 2), tall(n), k) : tall(n % 2 === odd ? n : n - 1)
		return { ...this.off(this.face(y), side * RAIL.half * RAIL.wide), y }
	}
	/** 手放開了沒：1 抓著，0 收回去 */
	hold(at) {
		return smooth(0.02, REACH, at) * (1 - smooth(0.86, 0.95, at))
	}
	/** 整個人有多少是在爬 */
	share(at) {
		return smooth(0, REACH, at) * (1 - smooth(0.88, 1, at))
	}
}
/** lift(x, z)：地面多高 */
export const laddersOf = (floor, lift) =>
	floor.flatMap((r) =>
		(r.ladders || []).map((g) => {
			// 疊好幾層時，量這一塊自己梯口的兩邊，不量正中央
			const l = new Ladder(r, g, 0)
			return new Ladder(r, g, lift(l.ledge.x, l.ledge.z), lift(l.foot.x, l.foot.z))
		}),
	)
