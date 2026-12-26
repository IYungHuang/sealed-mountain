// 鏡頭可用的空間：哪裡放得下、兩點之間看不看得到、能轉多少。呼叫的一方只認得 CameraSpace。
import { Relief } from '../relief.js'

const missing = (name) => {
	throw new Error(`CameraSpace.${name} 要由子類別實作`)
}

/** 舞台座標裡的鏡頭空間。新場地＝新的子類別或一份資料 */
export class CameraSpace {
	bounds = { box: { x0: 0, x1: 0, z0: 0, z1: 0 }, ceiling: 0 }
	orbit = { yaw: 0, sweep: 0, zoom: [1, 1], tilt: [0, 0] }
	shadow = { left: 0, right: 0, top: 0, bottom: 0, near: 0, far: 0 }
	version = 0
	ledge = 0
	duelEdge = 0
	/** 巨型敵人的鏡頭要不要跟著英雄轉。直橋維持正面，已定案的分鏡不動 */
	aimGiant = false
	/** @param {{ x: number, y: number, z: number }} _p @param {number} [_r] */
	free(_p, _r) {
		missing('free')
	}
	/** @param {number} _x @param {number} _z @param {number} _belowY */
	floorAt(_x, _z, _belowY) {
		missing('floorAt')
	}
	hits() {
		missing('hits')
	}
	sweep() {
		missing('sweep')
	}
	lift() {
		missing('lift')
	}
	/** @param {{ x: number, z: number }} _p */
	crowd(_p) {
		missing('crowd')
	}
	/** @param {{ x: number, z?: number }} _home */
	edge(_home) {
		missing('edge')
	}
	/** @param {{ x: number, z?: number }} _home */
	guardWall(_home) {
		missing('guardWall')
	}
	/** @param {{ x: number, z?: number }} _home */
	menuCap(_home) {
		missing('menuCap')
	}
	/** @param {{ x: number, z?: number }} _home */
	offLedge(_home) {
		missing('offLedge')
	}
	/** 四面都是實牆的場地：特寫不能退到牆外。{ x0, x1, z0, z1 }；沒有就不限 */
	walls = null
	/** 從 p 往 angle 退，到牆前還有多遠 */
	roomBehind({ x, z }, angle) {
		if (!this.walls) return Infinity
		const { x0, x1, z0, z1 } = this.walls,
			s = Math.sin(angle),
			c = Math.cos(angle),
			to = (at, dir, lo, hi) => (Math.abs(dir) < 1e-6 ? Infinity : ((dir > 0 ? hi : lo) - at) / dir)
		return Math.max(0, Math.min(to(x, s, x0, x1), to(z, c, z0, z1)))
	}
	/** 玩家轉視角時機位最多到哪裡：左右不穿過牆，正面那道牆本來就讓開 */
	keep(eye) {
		if (!this.walls) return eye
		// 貼著牆拍，牆會佔掉半個畫面
		const { x0, x1 } = this.walls,
			off = 1.8
		return { ...eye, x: Math.max(x0 + off, Math.min(x1 - off, eye.x)) }
	}
	/** 俯視走位的鏡頭：拉近幾倍、看著哪裡（沒寫就照預設） */
	overhead = { near: 1, centre: {} }
}

/** 一般場地：界、高度圖、擠不擠都讀這一份數字。新場地＝子類別改數字 */
export class ArenaSpace extends CameraSpace {
	ledge = 3.2
	duelEdge = 4.4
	wall = 4.55
	crowdX = 4
	crowdZ = -3.4
	/**
	 * @param {{ zones?: readonly { at: { x0: number, x1: number, z0: number, z1: number }, y?: number, cover?: number }[], relief?: Relief }} [opts]
	 */
	constructor({ zones = [], relief } = {}) {
		super()
		this.zones = zones
		const { box } = this.bounds
		this.relief = relief || new Relief(box.x0, box.x1, box.z0, box.z1)
	}
	free(p, r = 0) {
		const { box, ceiling } = this.bounds
		return (
			p.x >= box.x0 + r &&
			p.x <= box.x1 - r &&
			p.z >= box.z0 + r &&
			p.z <= box.z1 - r &&
			p.y <= ceiling
		)
	}
	floorAt(x, z, belowY) {
		const h = this.relief.at(x, z)
		return h <= belowY ? h : 0
	}
	hits(a, b, r = 0) {
		const out = []
		const far = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1
		const n = Math.max(1, Math.ceil(far / 0.25))
		for (let i = 0; i <= n; i++) {
			const k = i / n,
				x = a.x + (b.x - a.x) * k,
				y = a.y + (b.y - a.y) * k,
				z = a.z + (b.z - a.z) * k
			if (!this.free({ x, y, z }, r) || this.relief.at(x, z) + 0.15 > y) out.push({ x, y, z, t: k })
		}
		return out
	}
	sweep(a, b, r = 0) {
		const far = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
		if (!far) return 0
		const n = Math.max(1, Math.ceil(far / 0.25))
		for (let i = 1; i <= n; i++) {
			const k = i / n
			if (
				!this.free(
					{ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k },
					r,
				)
			)
				return ((i - 1) / n) * far
		}
		return far
	}
	lift(p, targets, max) {
		const y = this.relief.clear(p, targets)
		const up = y - p.y
		return up > max ? null : Math.max(0, up)
	}
	crowd(p) {
		let n = Math.max(0, Math.abs(p.x) - this.crowdX) * 1.5 + Math.max(0, this.crowdZ - p.z)
		for (const { at, y, cover } of this.zones)
			if (y || cover)
				if (p.x > at.x0 - 0.5 && p.x < at.x1 + 0.5 && p.z > at.z0 - 0.5 && p.z < at.z1 + 0.5) n += 1
		return n
	}
	edge(home) {
		return Math.abs(home.x) > this.ledge ? Math.abs(home.x) + 2.4 : this.wall
	}
	guardWall(home) {
		return Math.max(3.75, Math.abs(home.x) + 1.2)
	}
	menuCap(home) {
		return Math.max(4.9, home.x + 1.7)
	}
	offLedge(home) {
		return Math.abs(home.x) > this.ledge
	}
}

/** 直橋：原樣包住現在寫死的數字，畫面不能變 */
export class BridgeSpace extends CameraSpace {
	ledge = 3.2
	duelEdge = 4.4
	wall = 4.55
	crowdX = 4
	crowdZ = -3.4
	bounds = { box: { x0: -7, x1: 7, z0: -5, z1: 11 }, ceiling: 16 }
	orbit = { yaw: 0, sweep: Math.PI / 6, zoom: [0.55, 1], tilt: [-0.03, 0.32] }
	shadow = { left: -13, right: 13, top: 13, bottom: -13, near: 2, far: 52 }
	/**
	 * @param {{ zones?: readonly { at: { x0: number, x1: number, z0: number, z1: number }, y?: number, cover?: number }[], relief?: Relief }} [opts]
	 */
	constructor({ zones = [], relief } = {}) {
		super()
		this.zones = zones
		const { box } = this.bounds
		this.relief = relief || new Relief(box.x0, box.x1, box.z0, box.z1)
	}
	free(p, r = 0) {
		const { box, ceiling } = this.bounds
		return (
			p.x >= box.x0 + r &&
			p.x <= box.x1 - r &&
			p.z >= box.z0 + r &&
			p.z <= box.z1 - r &&
			p.y <= ceiling
		)
	}
	floorAt(x, z, belowY) {
		const h = this.relief.at(x, z)
		return h <= belowY ? h : 0
	}
	hits(a, b, r = 0) {
		const out = []
		const far = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z) || 1
		const n = Math.max(1, Math.ceil(far / 0.25))
		for (let i = 0; i <= n; i++) {
			const k = i / n,
				x = a.x + (b.x - a.x) * k,
				y = a.y + (b.y - a.y) * k,
				z = a.z + (b.z - a.z) * k
			if (!this.free({ x, y, z }, r) || this.relief.at(x, z) + 0.15 > y) out.push({ x, y, z, t: k })
		}
		return out
	}
	sweep(a, b, r = 0) {
		const far = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z)
		if (!far) return 0
		const n = Math.max(1, Math.ceil(far / 0.25))
		for (let i = 1; i <= n; i++) {
			const k = i / n
			if (
				!this.free(
					{ x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k, z: a.z + (b.z - a.z) * k },
					r,
				)
			)
				return ((i - 1) / n) * far
		}
		return far
	}
	lift(p, targets, max) {
		const y = this.relief.clear(p, targets)
		const up = y - p.y
		return up > max ? null : Math.max(0, up)
	}
	crowd(p) {
		let n = Math.max(0, Math.abs(p.x) - this.crowdX) * 1.5 + Math.max(0, this.crowdZ - p.z)
		for (const { at, y, cover } of this.zones)
			if (y || cover)
				if (p.x > at.x0 - 0.5 && p.x < at.x1 + 0.5 && p.z > at.z0 - 0.5 && p.z < at.z1 + 0.5) n += 1
		return n
	}
	edge(home) {
		return Math.abs(home.x) > this.ledge ? Math.abs(home.x) + 2.4 : this.wall
	}
	guardWall(home) {
		return Math.max(3.75, Math.abs(home.x) + 1.2)
	}
	menuCap(home) {
		return Math.max(4.9, home.x + 1.7)
	}
	offLedge(home) {
		return Math.abs(home.x) > this.ledge
	}
}

/** 卸貨場：比直橋寬，巨型鏡頭跟著英雄轉 */
export class YardSpace extends ArenaSpace {
	aimGiant = true
	ledge = 7.2
	duelEdge = 12
	wall = 12
	crowdX = 8
	crowdZ = -5
	bounds = { box: { x0: -13, x1: 13, z0: -6, z1: 14 }, ceiling: 16 }
	orbit = { yaw: 0, sweep: Math.PI / 3, zoom: [0.55, 1], tilt: [-0.03, 0.32] }
	shadow = { left: -20, right: 20, top: 20, bottom: -20, near: 2, far: 64 }
	constructor(opts = {}) {
		super(opts)
		// 子類別的 bounds 在 super 之後才寫上，高度圖要照真正的界重做
		if (!opts.relief) {
			const { box } = this.bounds
			this.relief = new Relief(box.x0, box.x1, box.z0, box.z1)
		}
	}
}

/** 山門大廳：三面有牆的長方形。側牆擋到時會淡出，所以鏡頭可以退到牆外一點 */
export class HallSpace extends YardSpace {
	aimGiant = false
	overhead = { near: 0.82, centre: { z: 0.9 } }
	bounds = { box: { x0: -11, x1: 11, z0: -6.3, z1: 15 }, ceiling: 16 }
	shadow = { left: -15, right: 15, top: 17, bottom: -15, near: 2, far: 60 }
	constructor(opts = {}) {
		super(opts)
		if (!opts.relief) {
			const { box } = this.bounds
			this.relief = new Relief(box.x0, box.x1, box.z0, box.z1)
		}
	}
}

/** 礦工住處：三面是岩壁上的屋面，場中立著矮屋。巷子窄，俯視要拉得更正才看得到牆根 */
export class QuartersSpace extends HallSpace {
	overhead = { near: 0.86, centre: { z: 1.6 } }
	bounds = { box: { x0: -11, x1: 11, z0: -6, z1: 16 }, ceiling: 16 }
}

/** 舊地城：街寬、東側立著洗衣房，頭上有大拱 */
export class TownSpace extends HallSpace {
	overhead = { near: 0.93, centre: { y: 0.5, z: 0.4 } }
	bounds = { box: { x0: -11, x1: 11, z0: -6.6, z1: 15 }, ceiling: 16 }
}

/** 孩子坑道：矮而窄，鏡頭壓低一點，兩側岩壁擋到就淡出 */
export class CradleSpace extends HallSpace {
	overhead = { near: 0.76, centre: { z: 1.6 } }
	bounds = { box: { x0: -8.4, x1: 8.4, z0: -6.6, z1: 13 }, ceiling: 14 }
	shadow = { left: -13, right: 13, top: 13, bottom: -13, near: 1, far: 34 }
}

/** 封牆前面的矮廳：鏡頭從進來的那一側看進去 */
export class QueueSpace extends CradleSpace {
	overhead = { near: 0.72, centre: { z: 0.6 } }
	bounds = { box: { x0: -8.4, x1: 8.4, z0: -6, z1: 13 }, ceiling: 14 }
}

/** 卸貨場：矮而寬，兩條軌道從近處通到最裡面 */
export class FreightSpace extends CradleSpace {
	overhead = { near: 0.76, centre: { z: 0.4 } }
	bounds = { box: { x0: -8.6, x1: 8.6, z0: -5.9, z1: 13.4 }, ceiling: 14 }
}

/** 風井：四面井壁，中間懸空。飛獸在空中時鏡頭要抬得夠高，人與獸都在畫面裡 */
export class ShaftSpace extends HallSpace {
	aimGiant = true
	overhead = { near: 0.58, centre: { z: 0.8 } }
	bounds = { box: { x0: -13, x1: 13, z0: -12.5, z1: 13.5 }, ceiling: 22 }
	walls = { x0: -10.4, x1: 10.4, z0: -10.4, z1: 10.4 }
	shadow = { left: -16, right: 16, top: 18, bottom: -16, near: 2, far: 72 }
	orbit = {
		yaw: 0,
		sweep: Math.PI / 3.4,
		zoom: [0.5, 1.05],
		tilt: [-0.08, 0.42],
		// 井不大：往後退會看到牆的斷面
		pan: { x: [-3.5, 3.5], z: [-6, 0.6] },
	}
	constructor(opts = {}) {
		super(opts)
		if (!opts.relief) {
			const { box } = this.bounds
			this.relief = new Relief(box.x0, box.x1, box.z0, box.z1)
		}
	}
}

/** 門後的豎井：三面井壁，南側是鏡頭進來的地方；弦橫在頭上，鏡頭不必躲 */
export class WellSpace extends HallSpace {
	overhead = { near: 0.7, centre: { z: 0.2 } }
	bounds = { box: { x0: -7.2, x1: 8.2, z0: -9.2, z1: 13.4 }, ceiling: 17 }
	shadow = { left: -14, right: 14, top: 15, bottom: -15, near: 1, far: 40 }
	orbit = {
		yaw: 0,
		sweep: Math.PI / 3.8,
		zoom: [0.5, 1.02],
		tilt: [-0.06, 0.4],
		pan: { x: [-2.6, 2.6], z: [-4.6, 0.8] },
	}
}

/** 砌死坑道：窄長坑道與兩個側洞，越打越窄，鏡頭不能穿出岩壁與封牆 */
export class SealedSpace extends HallSpace {
	aimGiant = true
	ledge = 4.2
	duelEdge = 3.9
	wall = 3.95
	crowdX = 3.6
	crowdZ = -4.2
	overhead = { near: 0.72, centre: { z: 0.4 } }
	bounds = { box: { x0: -7.4, x1: 7.4, z0: -8, z1: 12.6 }, ceiling: 14 }
	walls = { x0: -4.4, x1: 4.4, z0: -7.8, z1: 12.4 }
	shadow = { left: -12, right: 12, top: 14, bottom: -14, near: 1, far: 42 }
	orbit = {
		yaw: 0,
		sweep: Math.PI / 4.4,
		zoom: [0.55, 1],
		tilt: [-0.06, 0.36],
		pan: { x: [-2.2, 2.2], z: [-4.2, 1.4] },
	}
	constructor(opts = {}) {
		super(opts)
		if (!opts.relief) {
			const { box } = this.bounds
			this.relief = new Relief(box.x0, box.x1, box.z0, box.z1)
		}
	}
	keep(eye) {
		if (!this.walls) return eye
		const { x0, x1, z0, z1 } = this.walls
		return {
			...eye,
			x: Math.max(x0 + 1.1, Math.min(x1 - 1.1, eye.x)),
			z: Math.max(z0 + 0.6, Math.min(z1 - 0.4, eye.z)),
		}
	}
	edge(home) {
		return Math.abs(home.x) > this.ledge ? Math.min(6.8, Math.abs(home.x) + 1.1) : this.wall
	}
	guardWall(home) {
		return Math.abs(home.x) > this.ledge
			? Math.min(6.6, Math.abs(home.x) + 0.9)
			: Math.min(3.85, Math.max(3.1, Math.abs(home.x) + 0.85))
	}
	menuCap(home) {
		return Math.min(3.95, Math.max(3.2, home.x + 1.1))
	}
}

let current = new BridgeSpace()
export const space = () => current
export function useSpace(next) {
	current = next
	return current
}
