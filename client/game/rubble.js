import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js'

// 落石：從某個東西上崩下來的石塊，受重力掉、在地上彈兩下、縮小不見。場上所有來源共用一池，不會越掉越多。
// 什麼時候掉、掉多大由 Weathering 給（資料）；掉在哪裡由使用的一方給。
const PULL = 13
const LIFE = 2.6
const FADE = 0.5
/** 特寫時石塊最大多大：鏡頭貼近，大石頭會擋住人 */
const NEAR_SIZE = 0.13

/** 風化：多久掉一次、一次幾塊、多大。phases 依階段排，數量不夠就用最後一筆 */
export class Weathering {
	/** @param {{ every: [number, number], count: [number, number], size: [number, number] }[]} phases */
	constructor(phases) {
		this.phases = phases
	}
	at(phase) {
		return this.phases[Math.min(phase, this.phases.length - 1)]
	}
}

/** 照著風化的快慢決定這一刻要不要掉。rnd 可以換掉，測試才重現得出來 */
export class Crumbler {
	constructor(weathering, onFall, rnd = Math.random) {
		Object.assign(this, { weathering, onFall, rnd })
		this.wait = null
	}
	between([a, b]) {
		return a + (b - a) * this.rnd()
	}
	/** 秒 */
	step(dt, phase) {
		const now = this.weathering.at(phase)
		this.wait ??= this.between(now.every)
		// 階段變了，等太久的那一次提早來
		this.wait = Math.min(this.wait, now.every[1]) - dt
		if (this.wait > 0) return
		this.wait = this.between(now.every)
		this.onFall({
			count: Math.round(this.between(now.count)),
			size: () => this.between(now.size),
		})
	}
}

/** 一顆石塊：圓石被敲掉好幾個面，稜邊磨鈍，表面有細起伏 */
function stone(THREE) {
	const raw = new THREE.IcosahedronGeometry(1, 3)
	raw.deleteAttribute('normal')
	raw.deleteAttribute('uv')
	// 共用頂點，法線才會平順
	const g = mergeVertices(raw, 1e-3),
		p = g.attributes.position,
		v = new THREE.Vector3(),
		cuts = Array.from({ length: 13 }, (_, i) => {
			const y = 1 - (2 * (i + 0.5)) / 13,
				a = i * 2.4 + Math.sin(i * 5.1) * 0.5,
				r = Math.sqrt(1 - y * y)
			return [
				new THREE.Vector3(r * Math.cos(a), y, r * Math.sin(a)),
				0.66 + 0.24 * Math.abs(Math.sin(i * 7.7)),
			]
		})
	for (let i = 0; i < p.count; i++) {
		v.fromBufferAttribute(p, i)
		// 離中心最近的那個切面決定多遠；幾個面差不多近時取平均，邊就鈍了
		let sum = 0
		for (const [way, far] of cuts) sum += Math.max(0, v.dot(way) / far) ** 16
		const rough = Math.sin(v.x * 11 + v.y * 5) * Math.sin(v.y * 13 + v.z * 7) * 0.025
		v.multiplyScalar(sum ** (-1 / 16) + rough)
		p.setXYZ(i, v.x, v.y * 0.74, v.z * 0.88)
	}
	g.computeVertexNormals()
	return g
}

export class RubblePool {
	/** env：{ THREE, parent, material, floorAt(x, z)（沒有地面回傳 null）, onLand(點, 大小) } */
	constructor(env, size = 72) {
		const { THREE, parent, material } = env
		this.env = env
		this.mesh = new THREE.InstancedMesh(stone(THREE), material, size)
		this.mesh.frustumCulled = false
		this.mesh.castShadow = this.mesh.receiveShadow = true
		this.bits = Array.from({ length: size }, () => ({
			age: LIFE,
			size: 0,
			at: new THREE.Vector3(),
			go: new THREE.Vector3(),
			axis: new THREE.Vector3(0, 1, 0),
			spin: 0,
			turn: 0,
		}))
		this.next = 0
		/** 1 是鏡頭貼近（出招、格擋的特寫） */
		this.near = 0
		this.m = new THREE.Matrix4()
		this.q = new THREE.Quaternion()
		this.s = new THREE.Vector3()
		this.write()
		parent.add(this.mesh)
	}
	get falling() {
		return this.bits.filter((b) => b.age < LIFE).length
	}
	/** loose：近拍也照樣飛開（從腳邊崩起來的，不會撲到鏡頭上） */
	drop({ x, y, z }, size, push = 0.6, toward = [0, 0, 0], loose = false) {
		const b = this.bits[this.next++ % this.bits.length],
			r = () => Math.random() - 0.5
		b.age = 0
		b.size = size
		b.at.set(x + r() * size * 2, y, z + r() * size * 2)
		// 有的多飛一點、有的幾乎直直掉
		const far = (0.3 + Math.random()) * (loose ? 1 : 1 - this.near)
		b.go.set(
			r() * push * 2 + toward[0] * far,
			toward[1] * far - Math.random() * 0.5,
			r() * push * 2 + toward[2] * far,
		)
		b.axis.set(r(), r(), r()).normalize()
		b.spin = 3 + Math.random() * 6
		b.turn = Math.random() * 6
	}
	/** close：鏡頭正貼著人拍 */
	step(dt, close = false) {
		this.near += ((close ? 1 : 0) - this.near) * (1 - Math.exp(-dt * 12))
		if (!this.live && !this.falling) return
		for (const b of this.bits) {
			if (b.age >= LIFE) continue
			b.age += dt
			b.go.y -= PULL * dt
			b.at.addScaledVector(b.go, dt)
			b.turn += b.spin * dt
			const floor = this.env.floorAt(b.at.x, b.at.z),
				low = floor === null ? null : floor + b.size * 0.5
			// 從旁邊掉過橋面的就讓它掉下去
			if (low === null || b.at.y > low || b.at.y < low - 1) continue
			const hard = -b.go.y
			b.at.y = low
			b.go.set(b.go.x * 0.55, hard * 0.28, b.go.z * 0.55)
			b.spin *= 0.5
			if (hard > 4) this.env.onLand(b.at, b.size)
		}
		this.live = this.falling > 0
		this.write()
	}
	write() {
		this.bits.forEach((b, i) => {
			const k =
				b.age >= LIFE
					? 0
					: Math.min(1, (LIFE - b.age) / FADE) *
						(b.size + (Math.min(b.size, NEAR_SIZE) - b.size) * this.near)
			this.m.compose(b.at, this.q.setFromAxisAngle(b.axis, b.turn), this.s.setScalar(k))
			this.mesh.setMatrixAt(i, this.m)
		})
		this.mesh.instanceMatrix.needsUpdate = true
	}
}
