// 掛著的東西：吊點不動、下面晃。地面一震就盪起來，慢慢停
import * as THREE from 'three/webgpu'

export class Swing {
	/** object：已經擺好位置的模型；吊點在它最高的地方 */
	constructor(object, { loose = 1, limit = 0.5 } = {}) {
		const box = new THREE.Box3().setFromObject(object)
		this.pivot = new THREE.Group()
		this.pivot.position.set(object.position.x, box.max.y, object.position.z)
		object.position.sub(this.pivot.position)
		this.pivot.add(object)
		this.loose = loose
		this.limit = limit
		this.a = [0, 0]
		this.v = [0, 0]
		/** 越長擺得越慢 */
		this.pull = 9.8 / Math.max(0.12, (box.max.y - box.min.y) * 0.6)
	}
	/** 從 at 那邊推過來 */
	kick(at, power) {
		const { x, z } = this.pivot.position,
			far = Math.hypot(x - at.x, z - at.z) || 1
		this.v[0] += ((z - at.z) / far) * power * this.loose
		this.v[1] -= ((x - at.x) / far) * power * this.loose
	}
	get still() {
		return [...this.a, ...this.v].every((n) => Math.abs(n) < 0.002)
	}
	step(dv) {
		if (this.still) return
		for (let left = Math.min(dv, 100) / 1000; left > 0; left -= 0.01) {
			const h = Math.min(0.01, left)
			for (const i of [0, 1]) {
				this.v[i] += (-this.pull * this.a[i] - 1.1 * this.v[i]) * h
				this.a[i] = Math.max(-this.limit, Math.min(this.limit, this.a[i] + this.v[i] * h))
			}
		}
		this.pivot.rotation.set(this.a[0], 0, this.a[1])
	}
}
