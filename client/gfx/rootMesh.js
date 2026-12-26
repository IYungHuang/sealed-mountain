// 根鬚：一根會長出來的實體網格，整批一次畫完。長到哪、焦了幾成由呼叫端逐根給，見 game/roots.js
import * as THREE from 'three/webgpu'
import {
	attribute,
	float,
	mix,
	normalGeometry,
	positionGeometry,
	transformNormalToView,
	varying,
	vec3,
	vec4,
} from 'three/tsl'
import { InkMaterial } from './ink.js'

const RINGS = 16
const SIDES = 6
const BARK = [0.125, 0.082, 0.046]
const YOUNG = [0.19, 0.17, 0.075]
const LEAF = [0.12, 0.19, 0.06]

/** 主根在 t（0～1）的位置：貼地蜿蜒，中段拱起來，尖端又鑽回地裡 */
const spine = (t) =>
	new THREE.Vector3(
		t,
		Math.sin(t * Math.PI) * 0.13 + Math.sin(t * 9) * 0.025 - 0.035,
		Math.sin(t * 5.2) * 0.1 * (0.4 + t),
	)

/** 一根根加上三條側根與幾片嫩葉；長度是 1，沿 +x。aMid 是截面中心，aAt 是長到幾成時輪到這裡 */
function rootGeometry() {
	const at = [],
		mid = [],
		when = [],
		col = [],
		normal = [],
		idx = []
	const tube = (path, fat, from, to, color) => {
		const base = at.length / 3
		let up = new THREE.Vector3(0, 1, 0)
		path.forEach((p, i) => {
			const d = path[Math.min(i + 1, path.length - 1)]
				.clone()
				.sub(path[Math.max(0, i - 1)])
				.normalize()
			up = up.clone().addScaledVector(d, -up.dot(d)).normalize()
			const side = d.clone().cross(up),
				k = i / (path.length - 1),
				r = fat * (1 - k) ** 0.75 + 0.0025
			for (let s = 0; s < SIDES; s++) {
				const a = (s / SIDES) * Math.PI * 2,
					knot = 1 + 0.2 * Math.sin(a * 2 + i * 1.7),
					n = up.clone().multiplyScalar(Math.cos(a)).addScaledVector(side, Math.sin(a))
				at.push(
					...p
						.clone()
						.addScaledVector(n, r * knot)
						.toArray(),
				)
				mid.push(p.x, p.y, p.z)
				normal.push(n.x, n.y, n.z)
				when.push(from + (to - from) * k)
				const tone = 0.75 + 0.5 * (0.5 + 0.5 * Math.sin(a * 3 + i * 0.9))
				col.push(...color.map((c, q) => (c + (YOUNG[q] - c) * k * k) * tone))
			}
		})
		for (let i = 0; i < path.length - 1; i++)
			for (let s = 0; s < SIDES; s++) {
				const a = base + i * SIDES + s,
					b = base + i * SIDES + ((s + 1) % SIDES)
				idx.push(a, a + SIDES, b, b, a + SIDES, b + SIDES)
			}
	}
	tube(
		Array.from({ length: RINGS }, (_, i) => spine(i / (RINGS - 1))),
		0.055,
		0,
		0.85,
		BARK,
	)
	for (const [t, turn, long] of [
		[0.28, 0.9, 0.34],
		[0.46, -0.8, 0.38],
		[0.64, 0.7, 0.26],
	]) {
		const root = spine(t)
		tube(
			Array.from({ length: 8 }, (_, i) => {
				const k = i / 7
				return new THREE.Vector3(
					root.x + Math.cos(turn) * long * k,
					root.y * (1 - k * k) + Math.sin(k * Math.PI) * 0.05 - 0.02 * k,
					root.z + Math.sin(turn) * long * k + Math.sin(k * 7) * 0.018,
				)
			}),
			0.026,
			t * 0.85,
			Math.min(1, t * 0.85 + 0.3),
			BARK,
		)
	}
	// 嫩葉：兩片對生，折一道中肋
	for (const [t, turn, size] of [
		[0.36, 1.9, 0.1],
		[0.38, -1.7, 0.085],
		[0.58, 1.4, 0.09],
		[0.74, -1.3, 0.075],
	]) {
		const p = spine(t).add(new THREE.Vector3(0, 0.03, 0)),
			out = new THREE.Vector3(Math.cos(turn), 0.55, Math.sin(turn)).normalize(),
			side = out
				.clone()
				.cross(new THREE.Vector3(0, 1, 0))
				.normalize(),
			n = side.clone().cross(out).normalize(),
			base = at.length / 3
		for (const [k, w, lift] of [
			[0, 0, 0],
			[0.5, 0.42, 0.12],
			[0.5, -0.42, 0.12],
			[0.55, 0, 0],
			[1, 0, -0.1],
		]) {
			at.push(
				...p
					.clone()
					.addScaledVector(out, k * size)
					.addScaledVector(side, w * size)
					.addScaledVector(n, lift * size)
					.toArray(),
			)
			mid.push(p.x, p.y, p.z)
			normal.push(n.x, n.y, n.z)
			when.push(Math.min(1, t * 0.85 + 0.15))
			col.push(...LEAF.map((c) => c * (w ? 1.15 : 0.8)))
		}
		idx.push(base, base + 1, base + 3, base, base + 3, base + 2)
		idx.push(base + 1, base + 4, base + 3, base + 3, base + 4, base + 2)
	}
	const g = new THREE.BufferGeometry()
	const put = (name, list, n) => g.setAttribute(name, new THREE.Float32BufferAttribute(list, n))
	put('position', at, 3)
	put('normal', normal, 3)
	put('aMid', mid, 3)
	put('aAt', when, 1)
	put('aCol', col, 3)
	g.setIndex(idx)
	return g
}

const STRIDE = 14
/** 把還在的幾列擠到最前面，回傳有幾列。長了 0 的不算 */
export function packLive(rows, out, stride = STRIDE) {
	let n = 0
	for (let i = 0; i < rows.length; i += stride) {
		if (!(rows[i + stride - 2] > 0)) continue
		for (let k = 0; k < stride; k++) out[n * stride + k] = rows[i + k]
		n++
	}
	return n
}
export class RootMesh {
	constructor(count) {
		/** 每一根的位置與狀態；送去畫的只有還在的那幾根 */
		this.rows = new Float32Array(count * STRIDE)
		const g = new THREE.InstancedBufferGeometry().copy(rootGeometry())
		// 一根都沒有的時候也留一根看不見的：第一次長出來時才不必現編著色器
		g.instanceCount = 1
		/** 每根一列：矩陣的三行、長出幾成、焦了幾成。放在同一條緩衝裡，頂點緩衝才不會超過上限 */
		this.data = new THREE.InstancedInterleavedBuffer(new Float32Array(count * STRIDE), STRIDE)
		this.data.setUsage(THREE.DynamicDrawUsage)
		const lane = (name, n, at) =>
			g.setAttribute(name, new THREE.InterleavedBufferAttribute(this.data, n, at))
		lane('aRow0', 4, 0)
		lane('aRow1', 4, 4)
		lane('aRow2', 4, 8)
		lane('aLive', 2, 12)
		const m = new InkMaterial({ brush: 7, rim: 1.4 })
		m.name = 'root'
		m.roughness = 0.82
		m.metalness = 0
		m.side = THREE.DoubleSide
		const live = attribute('aLive', 'vec2'),
			rows = ['aRow0', 'aRow1', 'aRow2'].map((n) => attribute(n, 'vec4'))
		const put = (p) => vec3(...rows.map((r) => r.dot(p)))
		// 還沒長到的地方縮成一條線，藏在已經長出來的裡面
		const open = live.x.mul(1.12).sub(attribute('aAt', 'float')).mul(7).clamp()
		m.positionNode = put(vec4(mix(attribute('aMid', 'vec3'), positionGeometry, open), 1))
		m.normalNode = transformNormalToView(
			varying(put(vec4(normalGeometry, 0)).normalize()),
		).normalize()
		m.colorNode = mix(attribute('aCol', 'vec3'), vec3(0.012, 0.01, 0.009), live.y)
		m.roughnessNode = mix(float(0.82), float(0.95), live.y)
		this.mesh = new THREE.Mesh(g, m)
		this.mesh.name = 'roots'
		this.mesh.frustumCulled = false
		this.mesh.castShadow = this.mesh.receiveShadow = true
	}
	hide(i) {
		this.rows.fill(0, i * STRIDE, (i + 1) * STRIDE)
	}
	/** at：位置與方向的矩陣；grown、char 都是 0～1 */
	put(i, { elements: e }, grown, char) {
		this.rows.set(
			[e[0], e[4], e[8], e[12], e[1], e[5], e[9], e[13], e[2], e[6], e[10], e[14], grown, char],
			i * STRIDE,
		)
	}
	flush() {
		const { array } = this.data
		const n = packLive(this.rows, array)
		if (!n) {
			if (!this.shown) return
			array.fill(0, 0, STRIDE)
		}
		this.shown = n
		this.mesh.geometry.instanceCount = Math.max(1, n)
		this.data.needsUpdate = true
	}
}
