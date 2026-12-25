// 一條繃緊的弦：平常繃直，被撥動會顫；割斷之後兩截各自彈回自己的那一頭，垂下來晃。
// 只有在動的時候才重算頂點，靜止時不花時間。
import * as THREE from 'three/webgpu'

const SIDES = 7
/** 一公尺切幾段 */
const FINE = 4
/** 絞紋多長轉一圈 */
const LAY = 0.16
const WIRE = [0.27, 0.27, 0.29]

/** 從 a 到 b 的一根管子，每一圈的中心可以隨時搬 */
class Strand {
	constructor(material, a, b, r) {
		this.a = new THREE.Vector3(...a)
		this.dir = new THREE.Vector3(...b).sub(this.a)
		this.long = this.dir.length()
		this.dir.divideScalar(this.long)
		this.r = r
		this.rings = Math.max(2, Math.ceil(this.long * FINE)) + 1
		const n = this.rings * SIDES
		const geo = new THREE.BufferGeometry()
		const color = new Float32Array(n * 3)
		const index = []
		for (let i = 0; i < this.rings; i++)
			for (let k = 0; k < SIDES; k++) {
				const along = (i / (this.rings - 1)) * this.long
				const f = Math.cos(3 * ((k / SIDES) * Math.PI * 2 - (along / LAY) * Math.PI * 2))
				for (let c = 0; c < 3; c++) color[(i * SIDES + k) * 3 + c] = WIRE[c] * (0.8 + 0.4 * f)
				if (i === this.rings - 1) continue
				const p = i * SIDES + k,
					q = i * SIDES + ((k + 1) % SIDES)
				index.push(p, q, q + SIDES, p, q + SIDES, p + SIDES)
			}
		geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
		geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3))
		geo.setAttribute('color', new THREE.BufferAttribute(color, 3))
		geo.setIndex(index)
		this.mesh = new THREE.Mesh(geo, material)
		this.mesh.castShadow = true
		this.mesh.frustumCulled = false
		this.shape((s, out) => out.copy(this.dir).multiplyScalar(s).add(this.a))
	}
	/** at(離固定端多遠, 寫進哪個向量) */
	shape(at) {
		const { position, normal } = this.mesh.geometry.attributes
		const here = new THREE.Vector3(),
			next = new THREE.Vector3(),
			u = new THREE.Vector3(),
			w = new THREE.Vector3(),
			o = new THREE.Vector3()
		const step = this.long / (this.rings - 1)
		for (let i = 0; i < this.rings; i++) {
			at(i * step, here)
			at(i * step + 0.02, next)
			next.sub(here).normalize()
			u.set(Math.abs(next.y) > 0.9 ? 1 : 0, Math.abs(next.y) > 0.9 ? 0 : 1, 0)
			u.cross(next).normalize()
			w.copy(next).cross(u)
			for (let k = 0; k < SIDES; k++) {
				const a = (k / SIDES) * Math.PI * 2
				o.copy(u).multiplyScalar(Math.cos(a)).addScaledVector(w, Math.sin(a))
				normal.setXYZ(i * SIDES + k, o.x, o.y, o.z)
				position.setXYZ(
					i * SIDES + k,
					here.x + o.x * this.r,
					here.y + o.y * this.r,
					here.z + o.z * this.r,
				)
			}
		}
		position.needsUpdate = normal.needsUpdate = true
	}
}

/** 斷了多久（秒）之後不用再算 */
const SETTLED = 5.5
const HUM = 1.6

export class TautLine {
	/** from、to：兩端 [x, y, z]；at：從 from 量起，割在幾成的地方 */
	constructor(material, { from, to, at, r = 0.034 }) {
		const cut = from.map((v, i) => v + (to[i] - v) * at)
		this.halves = [new Strand(material, from, cut, r), new Strand(material, to, cut, r)]
		this.long = this.halves[0].long + this.halves[1].long
		this.group = new THREE.Group()
		this.group.add(...this.halves.map((h) => h.mesh))
		this.gone = -1
		this.hum = 0
	}
	/** 撥一下：power 1 大約晃一個拳頭寬 */
	pluck(power = 1) {
		if (this.gone < 0) this.hum = Math.max(this.hum, power)
	}
	/** instant：進場時早就斷了，直接垂著 */
	snap(instant = false) {
		if (this.gone >= 0) return
		this.gone = instant ? SETTLED : 0
		this.hum = 0
		this.drape()
	}
	mend() {
		this.gone = -1
		for (const h of this.halves) h.shape((s, out) => out.copy(h.dir).multiplyScalar(s).add(h.a))
	}
	step(dt) {
		if (this.gone >= 0) {
			if (this.gone >= SETTLED) return
			this.gone = Math.min(SETTLED, this.gone + dt)
			this.drape()
		} else if (this.hum > 0) {
			this.hum = Math.max(0, this.hum - dt / HUM)
			this.phase = (this.phase || 0) + dt * 46
			const wide = 0.075 * this.hum * this.hum * Math.sin(this.phase)
			for (const h of this.halves) {
				const other = this.long - h.long
				h.shape((s, out) => {
					// 兩截合起來是同一個波腹
					const q = h === this.halves[0] ? s : other + (h.long - s)
					out.copy(h.dir).multiplyScalar(s).add(h.a)
					out.y += wide * Math.sin((q / this.long) * Math.PI)
				})
			}
		}
	}
	/** 從固定端開始往下垂，越靠近斷口越晚到，到了還要晃幾下 */
	drape() {
		const t = this.gone
		for (const h of this.halves) {
			const flat = Math.hypot(h.dir.x, h.dir.z)
			const ux = h.dir.x / flat,
				uz = h.dir.z / flat
			const rise = Math.asin(h.dir.y)
			const path = [h.a.clone()]
			const n = 48,
				bit = (h.long * 1.02) / n
			for (let i = 0; i < n; i++) {
				const late = 0.1 + (i / n) * 0.42
				const k = Math.max(0, t - late)
				const swing = Math.exp(-k * 1.15) * Math.cos(k * (5.2 - (1.6 * i) / n))
				const down = -Math.PI / 2 + 0.05
				const fall = k > 0 ? down + (rise - down) * swing : rise
				// 斷的那一瞬間整條往回抽，中間拱起來
				const whip = Math.exp(-t * 5) * Math.min(1, t * 14) * Math.sin(i * 0.5 - t * 30) * 0.7
				const a = Math.max(-Math.PI + 0.3, Math.min(1.2, fall + whip))
				path.push(
					path[i]
						.clone()
						.add(
							new THREE.Vector3(ux * Math.cos(a) * bit, Math.sin(a) * bit, uz * Math.cos(a) * bit),
						),
				)
			}
			h.shape((s, out) => {
				const f = Math.min(n - 0.001, (s / h.long) * n),
					i = Math.floor(f)
				out.copy(path[i]).lerp(path[i + 1], f - i)
			})
		}
	}
}
