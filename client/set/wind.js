// 風帶得動的東西：繩、布條、塵絮。新場景掛同一套，只換位置與讀風的方式。
import { gustAt } from '../../src/rules/wind.ts'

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

/** 從房間狀態讀這回合的風。種子不公開，下一陣用循環對上目前這陣 */
export function readGale(kit) {
	const S = globalThis.__BOSS_DEBUG__?.()?.S
	const gale = kit?.def?.gale || S?.ground?.gale
	// 無風回合 gust 是 null，不能退回循環第一陣
	const now = S && 'gust' in S ? S.gust : gale?.gusts?.find((g) => g.force > 0) || null
	return { gale, now, next: nextGust(gale, now), turn: S?.turnNo || 1 }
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

/** 規則同一份：有 gale、回合與種子時直接問 gustAt */
export function gustOf(gale, turn, start) {
	return gale ? gustAt(gale, turn, start) : null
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

/** 塵絮：整團往風向漂，無風就慢慢落下 */
export class DustDrift extends WindBorne {
	constructor(object, box) {
		super(object)
		this.box = box
		this.t = 0
	}
	blow(gust, dt) {
		const w = lean(gust)
		this.t += dt
		const speed = 0.35 + w.k * 1.8
		this.object.position.x += w.x * speed * dt
		this.object.position.z += w.z * speed * dt
		this.object.position.y += (w.k ? 0.12 : -0.08) * dt
		const { box } = this
		if (this.object.position.x > box.x1) this.object.position.x = box.x0
		if (this.object.position.x < box.x0) this.object.position.x = box.x1
		if (this.object.position.z > box.z1) this.object.position.z = box.z0
		if (this.object.position.z < box.z0) this.object.position.z = box.z1
		if (this.object.position.y > box.y1) this.object.position.y = box.y0
		if (this.object.position.y < box.y0) this.object.position.y = box.y1
	}
}
