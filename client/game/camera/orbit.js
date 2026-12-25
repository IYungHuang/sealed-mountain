const clamp = (v, a, b) => Math.max(a, Math.min(b, v))

/** 玩家自己控制的視角：水平角、俯仰、遠近與平移。俯視與觀戰共用一份，切來切去方向不變 */
export class Orbit {
	/** 平移最遠離場地中心多少公尺 */
	static REACH = 6
	/** 轉到底還能再拉一點，放手彈回來 */
	static GIVE = 0.07
	/** yaw：正面；sweep：左右各能轉多少；zoom：[最近, 最遠]；tilt：俯仰能加減多少；pan：平移另外限在 { x: [小, 大], z: [小, 大] }，沒有就只看 REACH */
	/** @param {{ yaw?: number, sweep: number, zoom: number[], tilt: number[], pan?: { x: number[], z: number[] } | null }} spec */
	constructor({ yaw = 0, sweep, zoom, tilt, pan = null }) {
		Object.assign(this, { home: yaw, sweep, zooms: zoom, tilts: tilt, pan })
		this.want = { yaw, tilt: 0, zoom: 1, x: 0, z: 0 }
		this.now = { ...this.want }
		/** 按著的平移鍵，-1～1 */
		this.push = { x: 0, z: 0 }
		this.free = true
	}
	turn(yaw, tilt) {
		const { want } = this
		this.free = false
		want.yaw = clamp(want.yaw + yaw, this.home - this.sweep - 0.35, this.home + this.sweep + 0.35)
		want.tilt = clamp(want.tilt + tilt, ...this.tilts)
	}
	/** 放開拖曳 */
	release() {
		this.free = true
	}
	zoom(k) {
		this.want.zoom = clamp(this.want.zoom * k, ...this.zooms)
	}
	/** 一鍵回正 */
	reset() {
		Object.assign(this.want, { yaw: this.home, tilt: 0, zoom: 1, x: 0, z: 0 })
	}
	/** 平移收回來一點；自己的角色出框時每幀叫一次 */
	regain(dt) {
		const k = Math.exp(-dt * 6)
		this.want.x *= k
		this.want.z *= k
	}
	/** 超出範圍的部分越拉越重 */
	soft(yaw) {
		const off = yaw - this.home,
			over = Math.abs(off) - this.sweep
		if (over <= 0) return yaw
		const give = Orbit.GIVE * (1 - Math.exp(-over / Orbit.GIVE))
		return this.home + Math.sign(off) * (this.sweep + give)
	}
	step(dt, instant) {
		const { want, now, push } = this
		if (this.free) want.yaw = clamp(want.yaw, this.home - this.sweep, this.home + this.sweep)
		if (push.x || push.z) {
			const s = 9 * dt * want.zoom,
				c = Math.cos(now.yaw),
				n = Math.sin(now.yaw)
			want.x += (push.x * c + push.z * n) * s
			want.z += (push.z * c - push.x * n) * s
			const far = Math.hypot(want.x, want.z) / Orbit.REACH
			if (far > 1) {
				want.x /= far
				want.z /= far
			}
			if (this.pan) {
				want.x = clamp(want.x, ...this.pan.x)
				want.z = clamp(want.z, ...this.pan.z)
			}
		}
		const k = instant ? 1 : 1 - Math.exp(-dt * 14)
		for (const key in want) {
			const to = key === 'yaw' ? this.soft(want.yaw) : want[key]
			now[key] += (to - now[key]) * k
			if (Math.abs(to - now[key]) < 1e-4) now[key] = to
		}
	}
	/** 視角變了就不同；游標沒動也要重算指著哪裡 */
	get key() {
		return Object.values(this.now)
			.map((v) => v.toFixed(3))
			.join()
	}
	/** 拉近時跟著人走，才不會放大到空地上 */
	pivot(centre, hero) {
		const near = clamp((1 - this.now.zoom) / (1 - this.zooms[0]), 0, 1)
		return {
			x: centre.x + (hero.x - centre.x) * near + this.now.x,
			y: centre.y,
			z: centre.z + (hero.z - centre.z) * near + this.now.z,
		}
	}
	/** 從 pivot 看出去、俯角 pitch、相距 far 的機位 */
	eye(pivot, pitch, far) {
		const { yaw, tilt, zoom } = this.now,
			up = pitch + tilt,
			d = far * zoom,
			flat = Math.cos(up) * d
		return {
			x: pivot.x + Math.sin(yaw) * flat,
			y: pivot.y + Math.sin(up) * d,
			z: pivot.z + Math.cos(yaw) * flat,
		}
	}
}
