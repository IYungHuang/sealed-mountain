// 飄落的羽毛：一根根左右盪著往下，被風帶走，落在地上躺一會兒，再震一下又揚起來。
// 只算怎麼飄；什麼時候掉、掉多少由 moult.js 說，怎麼畫在 gfx/plumeMesh.js。
const TAU = Math.PI * 2
/** 沒有風時往下掉多快（公尺／秒） */
const SINK = 0.95
/** 空氣多快把甩出去的羽毛拖慢（每秒） */
const DRAG = 2.4

export class Plume {
	size = 0
	heft = 0
	at = { x: 0, y: -99, z: 0 }
	vel = { x: 0, y: 0, z: 0 }
	yaw = 0
	pitch = 0
	roll = 0
	/** 躺在地上還剩幾秒；null 是還在空中 */
	rest = null
	/** 0 看不見，1 全大小 */
	shown = 0
	alive = false
}

export class Plumes {
	/**
	 * floorAt：腳下的地面多高，沒有地面回傳 null；deep：掉到多低就收掉；rnd：0～1 的亂數
	 * @param {{ count?: number, floorAt?: (x: number, z: number) => number | null,
	 *   deep?: number, pen?: number, rnd?: () => number }} spec
	 */
	constructor({
		count = 240,
		floorAt = () => null,
		deep = -9,
		pen = 10.4,
		rnd = Math.random,
	} = {}) {
		Object.assign(this, { floorAt, deep, pen, rnd })
		this.all = Array.from({ length: count }, () => new Plume())
		this.next = 0
		this.wind = { x: 0, z: 0 }
	}
	get flying() {
		return this.all.filter((p) => p.alive && p.rest === null).length
	}
	/** 掉幾根。spread：散在多大的範圍；kick：往外甩多快；lift：往上多快；size：多長（公尺）；
	 * heft：多重 0～1，1 是風吹不動、直直往下 */
	shed({ at, n = 1, spread = 0.3, kick = 0.6, lift = 0.4, size = [0.22, 0.4], heft = 0 }) {
		const { rnd } = this
		for (let i = 0; i < n; i++) {
			// 用完了就拿最早的那根
			const p = this.all[this.next]
			this.next = (this.next + 1) % this.all.length
			const a = rnd() * TAU,
				far = Math.sqrt(rnd()) * spread,
				out = kick * (0.4 + rnd())
			p.at = {
				x: at.x + Math.sin(a) * far,
				y: at.y + (rnd() - 0.5) * spread,
				z: at.z + Math.cos(a) * far,
			}
			p.vel = { x: Math.sin(a) * out, y: lift * (0.3 + rnd()), z: Math.cos(a) * out }
			p.size = size[0] + (size[1] - size[0]) * rnd()
			p.phase = rnd() * TAU
			p.heft = heft
			p.beat = 2.2 + rnd() * 1.6
			p.sway = 0.5 + rnd() * 0.7
			p.lane = rnd() * TAU
			p.spin = (rnd() - 0.5) * 2.4
			p.yaw = rnd() * TAU
			p.rest = null
			p.shown = 0
			p.alive = true
		}
	}
	/** 地上震了一下或刮了一陣：附近躺著的揚起來，飄著的被推開 */
	stir(from, power, reach = 5) {
		for (const p of this.all) {
			if (!p.alive) continue
			const x = p.at.x - from.x,
				z = p.at.z - from.z,
				far = Math.hypot(x, z),
				k = power * Math.max(0, 1 - far / reach)
			if (k < 0.08) continue
			p.rest = null
			p.vel.x += (x / (far || 1)) * k * 3.2
			p.vel.z += (z / (far || 1)) * k * 3.2
			p.vel.y += k * (1.6 + this.rnd() * 2)
		}
	}
	step(dt) {
		for (const p of this.all) if (p.alive) this.fall(p, Math.min(dt, 0.05))
	}
	fall(p, dt) {
		const { wind, pen } = this
		p.shown = Math.min(1, p.shown + dt * 6)
		if (p.rest !== null) {
			p.rest -= dt
			// 躺著的只有大風吹得起來
			if (Math.hypot(wind.x, wind.z) * (1 - p.heft) > 2.6 && this.rnd() < dt * 1.5) {
				p.rest = null
				p.vel.y = 1.2 + this.rnd()
			} else if (p.rest <= 0) {
				p.shown = Math.max(0, 1 + p.rest)
				if (!p.shown) p.alive = false
			}
			return
		}
		p.phase += dt * p.beat
		const drag = 1 - Math.exp(-dt * DRAG),
			side = Math.cos(p.phase) * p.sway * (1 - p.heft * 0.6),
			air = 1 - p.heft,
			// 盪到兩端時停一下，經過中間時掉得最快
			sink = -SINK * (1 + p.heft * 1.4) * (0.45 + 0.75 * Math.cos(p.phase) ** 2)
		p.vel.x += (wind.x * air + Math.sin(p.lane) * side - p.vel.x) * drag
		p.vel.z += (wind.z * air + Math.cos(p.lane) * side - p.vel.z) * drag
		p.vel.y += (sink - p.vel.y) * drag
		const was = p.at.y
		p.at.x = Math.max(-pen, Math.min(pen, p.at.x + p.vel.x * dt))
		p.at.z = Math.max(-pen, Math.min(pen, p.at.z + p.vel.z * dt))
		p.at.y += p.vel.y * dt
		p.lane += p.spin * dt * 0.25
		p.yaw += p.spin * dt
		p.pitch = Math.sin(p.phase) * 0.75
		p.roll = Math.cos(p.phase * 0.7 + p.lane) * 0.5
		const floor = this.floorAt(p.at.x, p.at.z)
		if (floor !== null && was >= floor && p.at.y <= floor + 0.02) {
			p.at.y = floor + 0.02
			p.pitch = p.roll = 0
			p.rest = 5 + this.rnd() * 9
		} else if (p.at.y < this.deep) p.alive = false
	}
}
