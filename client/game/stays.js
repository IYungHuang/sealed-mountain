// 給在人身上、會待一陣子的東西長什麼樣（守護）。每個看得見的英雄各一份，不只自己。
// 多一種樣子＝多一個 Stay 子類別，在 STAYS 加一筆；沒登記的用 PlainStay。
// 狀態說有就有、說沒有就收掉；正在演出的那一招確認之前先不長出來，見 Stays.step 的 waiting。
import * as THREE from 'three/webgpu'

const UP = new THREE.Vector3(0, 1, 0)
const SIDE = new THREE.Vector3(1, 0, 0)
const frac = (n) => n - Math.floor(n)
/** 固定的亂數：同一個人每次長得一樣 */
const pick = (a, b) => frac(Math.sin(a * 127.1 + b * 311.7) * 43758.55)

/**
 * 一個人站在哪、朝哪。yaw 是模型的朝向，0 是 +z
 * @typedef {{ x: number, y: number, z: number, yaw: number, shown: boolean, far: number }} Post
 */

/** 一個人身上的一種常駐樣子 */
export class Stay {
	/** env：{ shores, chips(點, 大小, 方向), dust(點, 量) }；seat：第幾個人 */
	constructor(env, seat) {
		if (new.target === Stay) throw new Error('Stay 是抽象的')
		Object.assign(this, { env, seat })
	}
	/** 長出來 */
	raise() {
		throw new Error('Stay.raise 要由子類別實作')
	}
	/** 每幀。dt 秒
	 * @param {Post} _post */
	step(_dt, _post) {
		throw new Error('Stay.step 要由子類別實作')
	}
	/** 人要把重心壓低幾成；正被打得往下沉時超過 1 */
	get bearing() {
		return 0
	}
	/** 挨了一下。held：擋住了 */
	struck(_held) {}
	/** 時間到了，慢慢收 */
	end() {
		throw new Error('Stay.end 要由子類別實作')
	}
	/** 收完了，可以丟掉 */
	get gone() {
		return true
	}
	/** 馬上清乾淨（換場、換人） */
	drop() {}
}

/** 沒有登記樣子的：腳邊一撮灰，其餘靠姿勢 */
export class PlainStay extends Stay {
	raise(post) {
		this.on = true
		this.env.dust(post, 0.6)
	}
	step() {}
	get bearing() {
		return this.on ? 1 : 0
	}
	end() {
		this.on = false
	}
	get gone() {
		return !this.on
	}
}

/** 石楔的共用池：四種石塊，每個人固定兩個位子 */
export class ShorePool {
	static PER = 2
	/** pieces：模型裡的石塊網格 */
	constructor({ parent, material, seats = 4 }) {
		Object.assign(this, { material, seats })
		this.group = new THREE.Group()
		parent.add(this.group)
		/** 位子 → { mesh, slot }；模型載入後才有 */
		this.slots = []
		this.m = new THREE.Matrix4()
		this.none = new THREE.Matrix4().makeScale(0, 0, 0)
	}
	load(scene) {
		const pieces = []
		scene.traverse((o) => o.isMesh && pieces.push(o.geometry))
		const total = this.seats * ShorePool.PER
		const meshes = pieces.map((g) => {
			const mesh = new THREE.InstancedMesh(g, this.material, Math.ceil(total / pieces.length))
			mesh.frustumCulled = false
			mesh.castShadow = mesh.receiveShadow = true
			this.group.add(mesh)
			return mesh
		})
		// 相鄰兩塊不同形，四個人也不會長得一樣
		this.slots = Array.from({ length: total }, (_, i) => ({
			mesh: meshes[i % meshes.length],
			at: Math.floor(i / meshes.length),
		}))
		for (let i = 0; i < total; i++) this.put(i, null)
	}
	/** matrix：null 是收起來 */
	put(i, matrix) {
		const s = this.slots[i]
		if (!s) return
		s.mesh.setMatrixAt(s.at, matrix || this.none)
		s.mesh.instanceMatrix.needsUpdate = true
	}
}

/** 冒出來：先過頭再落穩。t 毫秒 */
export const jut = (t) =>
	t <= 0 ? 0 : t < 90 ? 1.06 * (1 - (1 - t / 90) ** 3) : 1 + 0.06 * Math.max(0, 1 - (t - 90) / 60)

/** 鐵壁：腳跟後面從地裡頂起兩塊斜的石楔，人靠著它站住。走開就倒，停下來在新的地方再頂 */
export class ShoreStay extends Stay {
	/** 一塊石楔（公尺、弧度）：離身體中心多遠、左右分多開、多高、往前靠多少 */
	static SHAPE = { back: 0.62, apart: 0.27, high: 0.5, lean: 0.72 }
	/** 走多遠算離開、停多久再長 */
	static LOOSE = 0.22
	static SETTLE = 200
	/** 俯視時人很小，放大才看得到 */
	static FAR = 1.45
	/** @param {Post} post */
	raise(post) {
		this.on = true
		this.plant(post)
	}
	plant(post) {
		this.at = { ...post }
		this.up = 0
		this.fall = 0
		this.dug = 0
		this.still = 0
		this.standing = true
		this.env.dust(this.heel(), 1)
		const h = this.heel()
		for (let i = 0; i < 5; i++) this.env.chips(h, 0.03 + 0.035 * Math.random(), [0, 1.6, 0])
	}
	/** 兩塊石楔中間那一點 */
	heel() {
		const { back } = ShoreStay.SHAPE,
			{ x, y, z, yaw } = this.at
		return { x: x - Math.sin(yaw) * back, y, z: z - Math.cos(yaw) * back }
	}
	topple() {
		if (!this.standing) return
		this.standing = false
		this.fall = 0
		this.env.dust(this.heel(), 0.6)
	}
	struck(held) {
		if (!this.standing) return
		this.dug = Math.min(0.12, this.dug + (held ? 0.03 : 0.05))
		this.jolt = 1
		this.env.dust(this.heel(), held ? 0.7 : 1)
		if (!held) for (let i = 0; i < 5; i++) this.env.chips(this.heel(), 0.05, [0, 1.8, 0])
	}
	/** 走動時也壓著，看得出守護還在 */
	get bearing() {
		return this.on ? (this.standing ? 1 : 0.6) + (this.jolt || 0) * 0.5 : 0
	}
	end() {
		this.on = false
		this.topple()
	}
	get gone() {
		return !this.on && !this.standing && this.fall > 700
	}
	step(dt, post) {
		const ms = dt * 1000,
			moved = Math.hypot(post.x - this.at.x, post.z - this.at.z) + Math.abs(post.y - this.at.y)
		if (this.standing && moved > ShoreStay.LOOSE) this.topple()
		if (this.standing) this.up += ms
		else {
			this.fall += ms
			// 停下來了才重新頂出來
			const drift = this.last ? Math.hypot(post.x - this.last.x, post.z - this.last.z) : 0
			this.still = drift < 0.4 * dt + 1e-4 ? this.still + ms : 0
			if (this.on && this.fall > 260 && this.still > ShoreStay.SETTLE) this.plant(post)
		}
		this.last = { x: post.x, z: post.z }
		this.jolt = (this.jolt || 0) * Math.exp(-dt * 14)
		this.draw(post)
	}
	draw(post) {
		const { back, apart, high, lean } = ShoreStay.SHAPE,
			{ x, y, z, yaw } = this.at,
			size = high * (1 + (ShoreStay.FAR - 1) * post.far),
			grown = this.standing ? jut(this.up) : 1,
			down = this.standing ? 0 : Math.min(1, this.fall / 160),
			sunk = this.standing ? 0 : Math.max(0, Math.min(1, (this.fall - 160) / 500))
		for (let i = 0; i < ShorePool.PER; i++) {
			const slot = this.seat * ShorePool.PER + i
			if (!post.shown || sunk >= 1) {
				this.env.shores.put(slot, null)
				continue
			}
			const side = i ? 1 : -1,
				u = pick(this.seat + 1, i + 3),
				w = pick(i + 7, this.seat + 2),
				tall = size * (0.86 + 0.28 * u),
				// 後腳那一邊離得遠一點，兩塊不會對稱
				far = back + (size - high) * 0.7 + this.dug + (w - 0.5) * 0.16 + (i ? 0.08 : 0),
				off = apart * (1 + (size / high - 1) * 0.6) * side,
				turn = yaw + side * (0.34 + 0.2 * w),
				px = x - Math.sin(yaw) * far + Math.cos(yaw) * off,
				pz = z - Math.cos(yaw) * far - Math.sin(yaw) * off
			// 往前靠：石塊的頂朝著人。倒下是往後躺平
			q.setFromAxisAngle(UP, turn)
			q.multiply(
				tilt.setFromAxisAngle(SIDE, lean * (0.9 + 0.25 * u) - this.jolt * 0.06 - down * 1.9),
			)
			m.compose(
				p.set(px, y - tall * 0.95 * (1 - grown) - sunk * tall * 0.6, pz),
				q,
				s.set(tall * 1.05, tall, tall * 1.05),
			)
			this.env.shores.put(slot, m)
		}
	}
	drop() {
		for (let i = 0; i < ShorePool.PER; i++) this.env.shores.put(this.seat * ShorePool.PER + i, null)
	}
}
const m = new THREE.Matrix4(),
	p = new THREE.Vector3(),
	q = new THREE.Quaternion(),
	tilt = new THREE.Quaternion(),
	s = new THREE.Vector3()

/** 狀態 → 施放者是哪一種英雄 → 樣子 */
export const STAYS = { guarded: { 0: ShoreStay } }

/** 一場戰鬥裡每個人身上的常駐樣子 */
export class Stays {
	/** env 見 Stay；looks 可以換掉，測試用 */
	constructor(env, status = 'guarded', looks = STAYS) {
		Object.assign(this, { env, status, looks })
		/** 第幾個人 → { stay, key } */
		this.held = new Map()
		/** 第幾個人還要等多久才長出來（毫秒） */
		this.wait = new Map()
	}
	/**
	 * people：每個座位 { post, by }。by 是施放者 { kind, at, waiting }，null 是沒有這個狀態。
	 * waiting：他那一招還沒確認，先不長
	 */
	step(dt, people) {
		people.forEach(({ post, by }, seat) => {
			let now = this.held.get(seat)
			if (now && (!by || now.kind !== by.kind)) now.stay.end()
			if (by && (!now || !now.stay.on) && !this.pending(seat, by, post, dt)) {
				now?.stay.drop()
				const Look = this.looks[this.status]?.[by.kind] ?? PlainStay
				now = { stay: new Look(this.env, seat), kind: by.kind }
				now.stay.raise(post)
				this.held.set(seat, now)
			}
			if (!by) this.wait.delete(seat)
			if (!now) return
			now.stay.step(dt, post)
			if (!now.stay.gone) return
			now.stay.drop()
			this.held.delete(seat)
		})
	}
	/** 裂縫跑到這個人要多久；演出中途才需要等，重新整理進來的直接就位 */
	pending(seat, by, post, dt) {
		if (by.waiting) {
			this.wait.set(seat, (Math.hypot(post.x - by.at.x, post.z - by.at.z) / Stays.RUN) * 1000)
			return true
		}
		const left = (this.wait.get(seat) ?? 0) - dt * 1000
		this.wait.set(seat, left)
		return left > 0
	}
	bearing(seat) {
		return this.held.get(seat)?.stay.bearing ?? 0
	}
	struck(seat, held) {
		this.held.get(seat)?.stay.struck(held)
	}
	drop() {
		for (const { stay } of this.held.values()) stay.drop()
		this.held.clear()
		this.wait.clear()
	}
}
/** 力在地裡每秒跑幾公尺 */
Stays.RUN = 18
