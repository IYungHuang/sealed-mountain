// 看熱鬧的鳥群。每隻鳥有一種心情（Mood）決定牠怎麼動：停著看、被嚇得亂飛、飛回去、撲人。
// 要多一種反應就多一個 Mood；畫面怎麼畫在 gfx/flockMesh.js，這裡只算位置，不認得哪一關、哪隻魔王。
const clamp = (v, a, b) => Math.min(b, Math.max(a, v))
const lerp = (a, b, k) => a + (b - a) * k
const smooth = (a, b, v) => {
	const k = clamp((v - a) / (b - a), 0, 1)
	return k * k * (3 - 2 * k)
}
const TAU = Math.PI * 2

/** 同一個種子永遠同一群 */
export function dice(seed) {
	let a = seed >>> 0
	return () => {
		a = (a + 0x6d2b79f5) >>> 0
		let t = Math.imul(a ^ (a >>> 15), 1 | a)
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}

export class Mood {
	constructor() {
		if (new.target === Mood) throw new Error('Mood 是抽象的')
	}
	/** 停在棲處上，沒有在飛 */
	still = false
	/**
	 * 推進 dt 秒；回傳接下來的心情（通常就是自己）
	 * @param {Bird} _bird
	 * @param {number} _dt
	 * @param {Flock} _flock
	 * @returns {Mood}
	 */
	step(_bird, _dt, _flock) {
		throw new Error('Mood.step 要由子類別實作')
	}
}

/** 停著看：面向打鬥，頭一頓一頓地轉，偶爾換個地方 */
export class Watching extends Mood {
	still = true
	left = null
	glance = 0
	next = 0
	step(bird, dt, flock) {
		const { rnd } = flock
		this.left ??= 9 + rnd() * 30
		this.left -= dt
		this.next -= dt
		if (this.next <= 0) {
			this.next = 0.5 + rnd() * 3
			this.glance = (rnd() - 0.5) * 1.3
		}
		const { x, z } = bird.at,
			to = Math.atan2(flock.centre.x - x, flock.centre.z - z) + this.glance
		bird.turn(to, 1 - Math.exp(-dt * 14))
		bird.pitch *= Math.exp(-dt * 8)
		bird.roll *= Math.exp(-dt * 8)
		bird.wings = Math.max(0, bird.wings - dt * 5)
		bird.breath += dt * (0.25 + 0.1 * bird.size)
		if (this.left > 0) return this
		return new Homing(flock.claim(bird))
	}
}

/** 在天上的共同動作：朝想去的速度轉，身體跟著傾斜，往上才用力拍 */
export class Airborne extends Mood {
	constructor() {
		super()
		if (new.target === Airborne) throw new Error('Airborne 是抽象的')
	}
	steer(bird, want, dt, grip = 3.2) {
		const { vel, at } = bird,
			k = 1 - Math.exp(-dt * grip)
		for (const a of ['x', 'y', 'z']) {
			vel[a] += (want[a] - vel[a]) * k
			at[a] += vel[a] * dt
		}
		const flat = Math.hypot(vel.x, vel.z)
		if (flat > 0.3) {
			const was = bird.yaw
			bird.turn(Math.atan2(vel.x, vel.z), 1 - Math.exp(-dt * 9))
			const swing =
				Math.atan2(Math.sin(bird.yaw - was), Math.cos(bird.yaw - was)) / Math.max(dt, 1e-3)
			bird.roll += (clamp(-swing * 0.28, -0.9, 0.9) - bird.roll) * (1 - Math.exp(-dt * 6))
		}
		bird.pitch +=
			(clamp(-Math.atan2(vel.y, flat + 1), -0.8, 0.8) - bird.pitch) * (1 - Math.exp(-dt * 6))
		bird.wings = Math.min(1, bird.wings + dt * 7)
		bird.beat(dt, clamp(2.4 + vel.y * 0.5, 0.7, 5))
	}
}

/** 被嚇到：先愣一下，炸開往上，在井裡亂繞一陣才肯回去 */
export class Startled extends Airborne {
	/** wait：愣多久（秒）；from：被什麼嚇到；scare：多怕 0～1 */
	constructor({ wait = 0, from, scare = 1 }) {
		super()
		Object.assign(this, { wait, from, scare, t: 0 })
	}
	get still() {
		return this.wait > 0
	}
	set still(_v) {}
	step(bird, dt, flock) {
		if (this.wait > 0) {
			this.wait -= dt
			return this
		}
		const { rnd, sky } = flock
		if (!this.t) {
			this.long = 1.6 + this.scare * (1.6 + rnd() * 2.6)
			this.ring = sky.r * (0.45 + rnd() * 0.5)
			this.high = lerp(sky.low, sky.high, rnd())
			this.way = rnd() < 0.5 ? -1 : 1
			this.wild = rnd() * TAU
			const dx = bird.at.x - this.from.x,
				dz = bird.at.z - this.from.z,
				d = Math.hypot(dx, dz) || 1
			Object.assign(bird.vel, { x: (dx / d) * 3, y: 4 + rnd() * 3, z: (dz / d) * 3 })
		}
		this.t += dt
		const { x, y, z } = bird.at,
			a = Math.atan2(x - sky.x, z - sky.z),
			r = Math.hypot(x - sky.x, z - sky.z) || 0.01,
			go = 5.5 + 3 * this.scare,
			// 每隻繞的方向、高度都不同，路線再加一點亂
			fuss = Math.sin(this.t * 5.3 + this.wild) * 2.6,
			out = (this.ring - r) * 1.6 + fuss
		this.steer(
			bird,
			{
				x: Math.cos(a) * go * this.way + Math.sin(a) * out,
				y: (this.high - y) * 1.5 + Math.cos(this.t * 4.1 + this.wild) * 1.8,
				z: -Math.sin(a) * go * this.way + Math.cos(a) * out,
			},
			dt,
		)
		flock.pen(bird)
		return this.t < this.long ? this : new Homing(flock.claim(bird))
	}
}

/** 飛回棲處：越近越慢，最後一小段輕輕落下 */
export class Homing extends Airborne {
	constructor(perch) {
		super()
		this.perch = perch
		this.land = null
	}
	step(bird, dt, flock) {
		const { at, vel } = bird,
			{ perch } = this
		if (this.land) {
			this.land.t += dt / 0.45
			const k = smooth(0, 1, this.land.t)
			for (const a of ['x', 'y', 'z']) at[a] = lerp(this.land[a], perch[a], k)
			at.y += Math.sin(k * Math.PI) * 0.12
			bird.pitch = lerp(bird.pitch, -0.5 * Math.sin(k * Math.PI), 0.3)
			bird.beat(dt, 4)
			if (this.land.t < 1) return this
			Object.assign(vel, { x: 0, y: 0, z: 0 })
			return new Watching()
		}
		const dx = perch.x - at.x,
			dy = perch.y + 0.5 - at.y,
			dz = perch.z - at.z,
			d = Math.hypot(dx, dy, dz) || 0.01,
			go = Math.min(6.5, 1.6 + d * 1.5)
		this.steer(bird, { x: (dx / d) * go, y: (dy / d) * go, z: (dz / d) * go }, dt, 4.5)
		flock.pen(bird)
		if (d < 0.75) this.land = { ...at, t: 0 }
		return this
	}
}

/** 撲人：照著敵人出手的時鐘，命中那一刻剛好從人身上掠過，再衝上去散開 */
export class Mobbing extends Airborne {
	/** el：() => 出手多久了（毫秒）；hit：哪一刻命中；prey：撲誰 */
	constructor({ el, hit, prey, seed }) {
		super()
		this.el = el
		this.hit = hit
		this.prey = prey
		this.seed = seed
		this.from = null
	}
	step(bird, dt, flock) {
		const now = this.el()
		// 那一招收掉了：散開
		if (now === null) return new Startled({ from: this.prey, scare: 0.4 })
		this.from ??= { ...bird.at, t: now }
		const { from, prey, seed } = this,
			k = clamp((now - from.t) / Math.max(1, this.hit - from.t), 0, 1),
			side = { x: Math.cos(seed * TAU), z: Math.sin(seed * TAU) },
			// 先往上兜一圈，再俯衝
			mid = {
				x: lerp(from.x, prey.x, 0.45) + side.x * 2.4,
				y: Math.max(from.y, 4.2) + 1.4 + seed,
				z: lerp(from.z, prey.z, 0.45) + side.z * 2.4,
			},
			end = { x: prey.x + side.x * 0.35, y: 1.25 + seed * 0.6, z: prey.z + side.z * 0.35 },
			q = k * k * (1.6 - 0.6 * k),
			was = { ...bird.at }
		for (const a of ['x', 'y', 'z'])
			bird.at[a] = (1 - q) ** 2 * from[a] + 2 * q * (1 - q) * mid[a] + q * q * end[a]
		const h = Math.max(dt, 1e-3),
			vel = {
				x: (bird.at.x - was.x) / h,
				y: (bird.at.y - was.y) / h,
				z: (bird.at.z - was.z) / h,
			}
		const at = { ...bird.at }
		Object.assign(bird.vel, vel)
		// 身體的傾斜與拍翅跟平常飛一樣算，位置照上面那條弧線
		this.steer(bird, vel, dt)
		Object.assign(bird.at, at)
		if (k < 1) return this
		const s = Math.hypot(vel.x, vel.y, vel.z) || 1,
			go = Math.min(s, 11) / s
		Object.assign(bird.vel, { x: vel.x * go, y: 3.5, z: vel.z * go })
		return new Startled({ from: { x: at.x - vel.x, z: at.z - vel.z }, scare: 0.5 })
	}
}

export class Bird {
	constructor(perch, size, rnd) {
		this.perch = perch
		this.at = { x: perch.x, y: perch.y, z: perch.z }
		this.vel = { x: 0, y: 0, z: 0 }
		this.size = size
		this.yaw = rnd() * TAU
		this.pitch = this.roll = 0
		/** 翅膀張開多少 0～1；flap：拍到哪；breath：停著時的小動作走到哪 */
		this.wings = 0
		this.flap = rnd()
		this.breath = rnd()
		this.mood = new Watching()
	}
	turn(to, k) {
		const d = to - this.yaw
		this.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * k
	}
	/** 每秒拍 rate 下 */
	beat(dt, rate) {
		this.flap = (this.flap + dt * rate) % 1
	}
}

export class Flock {
	/**
	 * perches：棲處；sky：受驚時在哪裡盤旋；centre：看哪裡；onFlush：一群飛起來的那一刻
	 * @param {{
	 *   perches: { x: number, y: number, z: number }[], count: number,
	 *   sky: { x: number, z: number, r: number, low: number, high: number, pen: number },
	 *   centre?: { x: number, z: number }, seed?: number, size?: number[],
	 *   onFlush?: (e: { count: number, at: { x: number, z: number } }) => void
	 * }} spec
	 */
	constructor({
		perches,
		count,
		sky,
		centre = { x: 0, z: 0 },
		seed = 7,
		size = [0.34, 0.46],
		onFlush,
	}) {
		this.rnd = dice(seed)
		Object.assign(this, { perches, sky, centre, onFlush: onFlush || (() => {}) })
		/** @type {Bird[]} */
		this.birds = []
		const order = perches.map((p) => ({ p, k: this.rnd() })).sort((a, b) => a.k - b.k)
		this.birds = order
			.slice(0, Math.min(count, perches.length))
			.map(({ p }) => new Bird(p, lerp(size[0], size[1], this.rnd()), this.rnd))
	}
	/** 沒有別隻佔著的棲處；都滿了就回原位 */
	free(bird) {
		const taken = new Set(this.birds.filter((b) => b !== bird).map((b) => b.perch)),
			open = this.perches.filter((p) => !taken.has(p))
		return open.length ? open[Math.floor(this.rnd() * open.length)] : bird.perch
	}
	/** 先佔下來再飛過去，兩隻才不會搶同一處 */
	claim(bird) {
		bird.perch = this.free(bird)
		return bird.perch
	}
	/** 不飛出場外 */
	pen({ at }) {
		const { x, z, pen } = this.sky
		at.x = clamp(at.x, x - pen, x + pen)
		at.z = clamp(at.z, z - pen, z + pen)
		at.y = Math.max(at.y, 0.8)
	}
	/** 被嚇到：power 1 全部飛起來；輕一點的只嚇跑附近的 */
	startle(from, power) {
		let count = 0
		for (const b of this.birds) {
			if (!(b.mood instanceof Watching)) continue
			const far = Math.hypot(b.at.x - from.x, b.at.z - from.z),
				scare = power * (1.25 - far / 26) + (this.rnd() - 0.5) * 0.3
			if (scare < 0.5) continue
			b.mood = new Startled({
				wait: far * 0.018 + this.rnd() * 0.22,
				from,
				scare: clamp(scare, 0.3, 1),
			})
			count++
		}
		if (count) this.onFlush({ count, at: from })
		return count
	}
	/** 全撲上去一次：hits 每一下由幾隻一起，preys 裡的人輪流被撲 */
	mob({ el, hits, preys, each = 4 }) {
		if (!preys.length) return
		const far = ({ at }) => Math.min(...preys.map((p) => Math.hypot(at.x - p.x, at.z - p.z))),
			near = [...this.birds].sort((a, b) => far(a) - far(b)).slice(0, hits.length * each)
		near.forEach((b, i) => {
			b.mood = new Mobbing({
				el,
				hit: hits[Math.floor(i / each)] + (this.rnd() - 0.5) * 90,
				prey: preys[i % preys.length],
				seed: this.rnd(),
			})
		})
		this.onFlush({ count: near.length, at: preys[0] })
	}
	/** 棲處不見了（橋塌了）：站在上面的飛走 */
	evict(gone) {
		this.perches = this.perches.filter((p) => !gone(p))
		for (const b of this.birds)
			if (gone(b.perch)) {
				this.claim(b)
				if (b.mood instanceof Watching || b.mood instanceof Homing)
					b.mood = new Startled({ from: { ...b.at }, scare: 1 })
			}
	}
	step(dt) {
		// 分頁切走再回來，一格可能很久：切成小步，才不會飛出去
		for (let left = Math.min(dt, 0.25); left > 1e-6; left -= 0.034)
			for (const b of this.birds) b.mood = b.mood.step(b, Math.min(left, 0.034), this)
	}
}
