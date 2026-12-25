// 風帶得動的東西：繩、布條、塵絮。新場景掛同一套，只換位置與讀風的方式。
import { drift, gale } from '../world/air.js'

const missing = (name) => {
	throw new Error(`WindBorne.${name} 要由子類別實作`)
}

/** 會被風推動的一件。呼叫的一方只問 blow，不認得是繩還是布 */
export class WindBorne {
	constructor(object) {
		this.object = object
	}
	/** gust：{ angle, force } 或 null；dt 秒 */
	blow(_gust, _dt) {
		missing('blow')
	}
}

/** 循環裡目前這陣的下一陣；對不上就回傳循環的第一陣有風的 */
export function nextGust(gale, now) {
	if (!gale?.gusts?.length) return null
	const gusts = gale.gusts
	const same = (g) =>
		now
			? g.force > 0 && Math.abs(g.angle - now.angle) < 1e-6 && Math.abs(g.force - now.force) < 1e-6
			: g.force === 0
	let i = gusts.findIndex(same)
	if (i < 0) i = 0
	for (let k = 1; k <= gusts.length; k++) {
		const g = gusts[(i + k) % gusts.length]
		if (g.force > 0) return g
	}
	return null
}

const lean = (gust) => {
	if (!gust || !gust.force) return { x: 0, z: 0, k: 0 }
	return { x: Math.sin(gust.angle), z: Math.cos(gust.angle), k: Math.min(1, gust.force / 3.2) }
}

/** 垂著的繩：下端順著風偏 */
export class RopeSway extends WindBorne {
	constructor(object, drop = 1.2) {
		super(object)
		this.drop = drop
		this.home = object.rotation.clone()
		this.x = 0
		this.z = 0
	}
	blow(gust, dt) {
		const w = lean(gust)
		const wantX = w.z * w.k * 0.55
		const wantZ = -w.x * w.k * 0.55
		const a = 1 - Math.exp(-dt * 4)
		this.x += (wantX - this.x) * a
		this.z += (wantZ - this.z) * a
		this.object.rotation.x = this.home.x + this.x
		this.object.rotation.z = this.home.z + this.z
	}
}

/** 布條：根釘住，面朝風向翻 */
export class ClothStrip extends WindBorne {
	constructor(object) {
		super(object)
		this.home = object.rotation.clone()
		this.yaw = 0
		this.flap = 0
		this.stream = 0.12
	}
	blow(gust, dt) {
		const w = lean(gust)
		const want = Math.atan2(w.x, w.z)
		const a = 1 - Math.exp(-dt * 5)
		let d = want - this.yaw
		while (d > Math.PI) d -= Math.PI * 2
		while (d < -Math.PI) d += Math.PI * 2
		this.yaw += d * a
		this.flap += ((w.k ? 0.35 + w.k * 0.4 : 0.04) - this.flap) * a
		// 風大時布條往下風躺平，俯視才看得到指向
		this.stream += ((w.k ? 0.95 + w.k * 0.4 : 0.12) - this.stream) * a
		this.object.rotation.y = this.home.y + this.yaw
		this.object.rotation.x =
			this.home.x + this.stream + Math.sin(performance.now() * 0.006) * this.flap * 0.28
	}
}

/** 看得見的風：平常淡淡幾絲指著方向，真的吹起來的那一下最強 */
export class GaleLines extends WindBorne {
	/** 平常多強、一陣吹多久（秒） */
	constructor({ idle = 0.3, burst = 1.3 } = {}) {
		super(gale.value)
		Object.assign(this, { idle, burst, left: 0 })
	}
	gust() {
		this.left = this.burst
	}
	blow(gust, dt) {
		const w = lean(gust)
		this.left = Math.max(0, this.left - dt)
		// 吹完那一刻規則已經換到下一陣，這一下照舊的方向吹完
		if (!this.left && w.k) {
			this.object.x = w.x
			this.object.z = w.z
		}
		const to = this.left ? 1 : w.k * this.idle
		this.object.y += (to - this.object.y) * (1 - Math.exp(-dt * (this.left ? 9 : 2)))
	}
}
/** 整個場地空氣裡的塵與霧一起往下風處走 */
export class AirDrift extends WindBorne {
	/** 風一吹起來每秒帶走多少公尺；起風與停風都要一點時間 */
	constructor(speed = 3.4) {
		super(drift.value)
		this.speed = speed
		this.v = { x: 0, z: 0 }
	}
	blow(gust, dt) {
		const w = lean(gust),
			k = 1 - Math.exp(-dt * 1.5)
		this.v.x += (w.x * w.k * this.speed - this.v.x) * k
		this.v.z += (w.z * w.k * this.speed - this.v.z) * k
		this.object.x += this.v.x * dt
		this.object.z += this.v.z * dt
	}
}
