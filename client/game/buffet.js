// 身不由己的一段路：被風推著滑、滑出邊緣掉下去、腰上的繩繃緊再把人拉上來。
// 跟走路的 Route 同一個介面（step 回傳這一刻的動作，走完回傳 null），英雄身上掛哪一種，舞台不必知道。
import { BufferGeometry, Float32BufferAttribute, Mesh, Quaternion, Vector3 } from 'three/webgpu'
import { BossCine } from './core.js'

const { clamp, lerp } = BossCine

export class Buffet {
	/** from：被推之前站哪；to：停在哪，或離開地面的那一點 */
	constructor({ from, to }) {
		if (new.target === Buffet) throw new Error('Buffet 是抽象的')
		this.from = { ...from }
		this.to = { ...to }
		this.t = 0
		// 面朝風來的方向，往後退
		this.yaw = Math.atan2(from.x - to.x, from.z - to.z)
	}
	/** 整段多久（毫秒）
	 * @returns {number} */
	get length() {
		throw new Error('Buffet.length 要由子類別實作')
	}
	/** 走到 t 毫秒時的樣子：改 home，回傳 { clip, clipT, yaw, turn }
	 * @returns {{ clip: string, clipT: number, yaw: number, turn: number }} */
	at(_t, _home) {
		throw new Error('Buffet.at 要由子類別實作')
	}
	step(dv, home) {
		this.t += dv
		const now = this.at(Math.min(this.t, this.length), home)
		return this.t >= this.length ? null : now
	}
	/** 被推著的時候沒有梯子好爬 */
	ladderWithin() {
		return null
	}
}

/** 被推著滑一段：先被掀得一晃，腳在板子上拖，越滑越慢 */
export class Skid extends Buffet {
	static MS = 760
	get length() {
		return Skid.MS
	}
	at(t, home) {
		const k = clamp(t / 560, 0, 1),
			go = 1 - (1 - k) ** 2.4
		home.x = lerp(this.from.x, this.to.x, go)
		home.z = lerp(this.from.z, this.to.z, go)
		return { clip: 'Hit', clipT: 0.1 + 0.5 * (t / Skid.MS), yaw: this.yaw, turn: 0.02 }
	}
}

/** 滑出邊緣掉下去；繩子一繃，再從同一個邊上被拉回來，走到繫繩柱旁 */
export class Plunge extends Buffet {
	static SKID = 420
	static DROP = 620
	static HANG = 380
	static HAUL = 1150
	static BACK = 520
	static DEPTH = 4.2
	/** post：繩子綁在哪；back：被拉回來站哪；onTaut：繩子繃緊那一刻；line：看得見的那條繩 */
	constructor({ from, to, post, back, lift = () => 0, line = null, onTaut = () => {} }) {
		super({ from, to })
		Object.assign(this, { post: { ...post }, back: { ...back }, lift, line, onTaut })
		this.taut = false
		const d = Math.hypot(to.x - from.x, to.z - from.z) || 1
		/** 掉下去時離邊緣再遠一點，才不會貼著板子 */
		this.out = { x: to.x + ((to.x - from.x) / d) * 0.55, z: to.z + ((to.z - from.z) / d) * 0.55 }
		this.y0 = lift(from.x, from.z)
	}
	get length() {
		const { SKID, DROP, HANG, HAUL, BACK } = Plunge
		return SKID + DROP + HANG + HAUL + BACK
	}
	at(t, home) {
		const { SKID, DROP, HANG, HAUL, BACK, DEPTH } = Plunge,
			{ from, to, out, back, y0 } = this
		const put = (x, y, z) => Object.assign(home, { x, y, z })
		let left = t
		if (left < SKID) {
			const k = (left / SKID) ** 1.5
			put(lerp(from.x, to.x, k), y0, lerp(from.z, to.z, k))
			return { clip: 'Hit', clipT: 0.1 + 0.3 * k, yaw: this.yaw, turn: 0.02 }
		}
		left -= SKID
		if (left < DROP) {
			const k = left / DROP
			put(
				lerp(to.x, out.x, Math.min(1, k * 2.5)),
				lerp(y0, -DEPTH, k * k),
				lerp(to.z, out.z, Math.min(1, k * 2.5)),
			)
			this.line?.hold(this.post, home, 1 - k)
			return { clip: 'Hit', clipT: 0.4 + 0.12 * k, yaw: this.yaw, turn: 0.004 }
		}
		left -= DROP
		if (!this.taut) {
			this.taut = true
			this.onTaut({ ...this.post })
		}
		if (left < HANG) {
			// 繃緊的那一下往上彈一點，再晃回來
			const k = left / HANG
			put(out.x, -DEPTH + Math.sin(k * Math.PI) * 0.32, out.z)
			this.line?.hold(this.post, home, 0)
			return { clip: 'Hit', clipT: 0.5, yaw: this.yaw, turn: 0.004 }
		}
		left -= HANG
		if (left < HAUL) {
			// 一把一把往上拉，不是等速
			const k = left / HAUL,
				pull = (Math.floor(k * 3) + BossCine.smooth(0, 0.75, (k * 3) % 1)) / 3,
				over = BossCine.smooth(0.82, 1, k)
			put(
				lerp(out.x, to.x + (to.x - out.x) * 0.9, over),
				lerp(-DEPTH, this.lift(back.x, back.z), Math.min(1, pull * 1.02)),
				lerp(out.z, to.z + (to.z - out.z) * 0.9, over),
			)
			this.line?.hold(this.post, home, 0)
			return { clip: 'Climb', clipT: (k * 2) % 1, yaw: this.yaw, turn: 0.01 }
		}
		left -= HAUL
		const k = BossCine.smooth(0, 1, clamp(left / BACK, 0, 1)),
			x = to.x + (to.x - out.x) * 0.9,
			z = to.z + (to.z - out.z) * 0.9
		put(lerp(x, back.x, k), this.lift(back.x, back.z), lerp(z, back.z, k))
		if (left >= BACK) this.line?.drop()
		else this.line?.hold(this.post, home, k)
		return {
			clip: 'Run',
			clipT: (left / 1000) % 0.633,
			yaw: Math.atan2(back.x - x, back.z - z),
			turn: 0.014,
		}
	}
}

const DOWN = new Vector3(0, -1, 0)
/** 從柱子到腰上的那條繩：一段段往下垂，繃緊就拉直 */
export class Lifeline {
	static BITS = 14
	static R = 0.042
	/** r：繩子半徑；hue：什麼顏色，沒給就是麻繩 */
	constructor(parent, material, r = Lifeline.R, hue = [0.5, 0.42, 0.3]) {
		this.r = r
		const n = Lifeline.BITS,
			at = new Float32Array((n + 1) * 4 * 3),
			nor = new Float32Array(at.length),
			idx = []
		for (let i = 0; i < n; i++)
			for (let k = 0; k < 4; k++) {
				const a = i * 4 + k,
					b = i * 4 + ((k + 1) % 4)
				idx.push(a, b, a + 4, b, b + 4, a + 4)
			}
		const geo = new BufferGeometry()
		geo.setAttribute('position', new Float32BufferAttribute(at, 3))
		geo.setAttribute('normal', new Float32BufferAttribute(nor, 3))
		geo.setAttribute('uv', new Float32BufferAttribute(new Float32Array((n + 1) * 8), 2))
		// 木料材質讀頂點色：繩子是整條同色
		const dye = new Float32Array((n + 1) * 12).map((_, i) => hue[i % 3])
		geo.setAttribute('color', new Float32BufferAttribute(dye, 3))
		// 纖維沿著繩子走；拉到哪裡在 stretch 裡改
		geo.setAttribute('along', new Float32BufferAttribute(new Float32Array(at.length), 3))
		geo.setIndex(idx)
		this.mesh = new Mesh(geo, material)
		this.mesh.frustumCulled = false
		this.mesh.visible = false
		parent.add(this.mesh)
		this.q = new Quaternion()
		this.v = new Vector3()
	}
	/** slack：鬆多少 0～1 */
	hold(post, home, slack) {
		this.stretch({ ...post, y: 1.1 }, { ...home, y: 1.4 + home.y }, slack)
	}
	/** 從 a 拉到 b，都是場上的實際高度 */
	stretch(a, b, slack) {
		const n = Lifeline.BITS,
			{ position, normal, along } = this.mesh.geometry.attributes
		this.v.set(b.x - a.x, b.y - a.y, b.z - a.z).normalize()
		for (let i = 0; i < along.count; i++) along.setXYZ(i, this.v.x, this.v.y, this.v.z)
		along.needsUpdate = true
		this.q.setFromUnitVectors(DOWN, this.v)
		for (let i = 0; i <= n; i++) {
			const k = i / n,
				sag = Math.sin(k * Math.PI) * slack * 1.1
			for (let c = 0; c < 4; c++) {
				const g = (c / 4) * Math.PI * 2
				this.v.set(Math.cos(g), 0, Math.sin(g)).applyQuaternion(this.q)
				normal.setXYZ(i * 4 + c, this.v.x, this.v.y, this.v.z)
				position.setXYZ(
					i * 4 + c,
					lerp(a.x, b.x, k) + this.v.x * this.r,
					lerp(a.y, b.y, k) - sag + this.v.y * this.r,
					lerp(a.z, b.z, k) + this.v.z * this.r,
				)
			}
		}
		position.needsUpdate = normal.needsUpdate = true
		this.mesh.visible = true
	}
	drop() {
		this.mesh.visible = false
	}
	/** 用完就丟的繩子 */
	dispose() {
		this.mesh.removeFromParent()
		this.mesh.geometry.dispose()
	}
}

/** 絞盤射出去的鉤索：飛到牠身上、咬住、跟著牠一路被扯下來，最後鬆掉 */
export class HookShot {
	static FLY = 170
	static HOLD = 1500
	/** from：絞盤；prey：牠現在胸口在哪；onBite：鉤到的那一刻 */
	constructor({ line, from, prey, onBite = () => {} }) {
		Object.assign(this, { line, from, prey, onBite, t: 0, bit: false })
	}
	/** 回傳還在不在 */
	step(dv) {
		const { FLY, HOLD } = HookShot
		this.t += dv
		if (this.t > FLY + HOLD) {
			this.line.dispose()
			return false
		}
		const to = this.prey(),
			k = Math.min(1, this.t / FLY),
			loose = BossCine.smooth(0.8, 1, (this.t - FLY) / HOLD)
		this.line.stretch(
			this.from,
			{
				x: lerp(this.from.x, to.x, k),
				y: lerp(this.from.y, to.y, k),
				z: lerp(this.from.z, to.z, k),
			},
			0.2 * (1 - k) + 0.9 * loose,
		)
		if (k === 1 && !this.bit) {
			this.bit = true
			this.onBite(to)
		}
		return true
	}
}
