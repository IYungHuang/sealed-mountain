// 木在畫面上的兩個樣子：地上一片向外爬的根鬚，以及從腳邊往上纏住人的那一圈。
import * as THREE from 'three/webgpu'
import { RootMesh } from '../gfx/rootMesh.js'

/** 一塊地幾根；一個人幾根 */
export const PER_SPOT = 24
export const PER_BODY = 9
const Y = new THREE.Vector3(0, 1, 0)
const frac = (n) => n - Math.floor(n)
/** 固定的亂數：同一塊每次重畫都長得一樣 */
const pick = (a, b) => frac(Math.sin(a * 127.1 + b * 311.7) * 43758.55)

/** 一塊地上第 n 根從哪裡長、朝哪、多長、多粗。r 是現在的半徑；根尖不會超出規則的範圍太多 */
export function sprawl(seed, n, r) {
	const u = pick(seed, n),
		w = pick(n, seed + 7),
		inner = n < PER_SPOT / 3,
		a = n * 2.4 + u * 0.9,
		from = inner ? 0.05 * r : (0.28 + 0.3 * w) * r,
		long = inner ? r * (0.72 + 0.2 * w) : (r - from) * (0.85 + 0.25 * u)
	return {
		x: Math.cos(a) * from,
		z: Math.sin(a) * from,
		yaw: -(a + (inner ? 0 : (u - 0.5) * 1.7)),
		long,
		fat: (inner ? 1.7 : 1.1) * (0.8 + 0.5 * w),
	}
}

export class Roots {
	/** floor(x, z)：那裡有沒有地 */
	constructor({ parent, spots, bodies, lift, floor, top }) {
		Object.assign(this, { spots, lift, floor, top })
		this.mesh = new RootMesh(spots * PER_SPOT + bodies * PER_BODY)
		parent.add(this.mesh.mesh)
		/** 纏著的人：編號 → 長了幾成 */
		this.held = Array.from({ length: bodies }, () => ({ key: '', on: 0 }))
		this.m = new THREE.Matrix4()
		this.p = new THREE.Vector3()
		this.q = new THREE.Quaternion()
		this.tilt = new THREE.Quaternion()
		this.s = new THREE.Vector3()
	}
	lay(i, x, y, z, yaw, pitch, long, fat, grown, char) {
		this.q.setFromAxisAngle(Y, yaw)
		if (pitch) this.q.multiply(this.tilt.setFromAxisAngle(AXIS, pitch))
		this.m.compose(this.p.set(x, y, z), this.q, this.s.set(long, fat, fat))
		this.mesh.put(i, this.m, grown, char)
	}
	/** 第 i 塊。slot 見 game/ground.js 的格子；null 是沒有 */
	set(i, slot, r) {
		for (let n = 0; n < PER_SPOT; n++) {
			const k = i * PER_SPOT + n
			if (!slot) {
				this.mesh.hide(k)
				continue
			}
			const g = sprawl(slot.x * 3.1 + slot.z, n, r),
				x = slot.x + g.x,
				z = slot.z + g.z
			if (!this.floor(x, z)) {
				this.mesh.hide(k)
				continue
			}
			// 消失的時候先焦黑，再縮回地裡
			const wane = slot.live ? 0 : 1 - slot.on
			this.lay(
				k,
				x,
				this.top + this.lift(x, z) - 0.02 - 0.12 * wane,
				z,
				g.yaw,
				0,
				g.long,
				g.fat,
				Math.min(1, slot.grow * 1.25 - 0.25 * pick(n, 3)),
				Math.min(1, wane * 1.6),
			)
		}
	}
	/** list：[{ key, x, z, r, h }]，被纏住的人站在哪、多粗、纏到多高 */
	grip(dv, list) {
		for (const h of this.held) {
			const now = list.find((b) => b.key === h.key)
			if (now) Object.assign(h, now)
			else if (h.on < 0.02) h.key = ''
			h.on += ((now ? 1 : 0) - h.on) * (1 - Math.exp(-dv * (now ? 0.005 : 0.004)))
		}
		for (const b of list) {
			if (this.held.some((h) => h.key === b.key)) continue
			const h = this.held.find((q) => !q.key)
			if (h) Object.assign(h, b, { on: 0 })
		}
		this.held.forEach((h, i) => {
			for (let n = 0; n < PER_BODY; n++) {
				const k = this.spots * PER_SPOT + i * PER_BODY + n
				if (!h.key) {
					this.mesh.hide(k)
					continue
				}
				const u = pick(n, 5),
					a = (n / PER_BODY) * Math.PI * 2 + u * 0.4,
					// 斜著繞上去：切線方向，再往身體靠
					turn = (n % 2 ? 1 : -1) * (0.75 + 0.35 * u),
					yaw = -(a + Math.PI + turn)
				this.lay(
					k,
					h.x + Math.cos(a) * h.r * 1.2,
					this.top + this.lift(h.x, h.z) - 0.04,
					h.z + Math.sin(a) * h.r * 1.2,
					yaw,
					0.55 + 0.4 * pick(n, 9),
					h.h * (0.95 + 0.5 * u),
					Math.min(2.4, 0.9 + h.r * 0.9),
					h.on,
					0,
				)
			}
		})
	}
	flush() {
		this.mesh.flush()
	}
}
const AXIS = new THREE.Vector3(0, 0, 1)
