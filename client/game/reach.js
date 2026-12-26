// 打不到的距離怎麼打到：一招從敵人身上到落點，中間看得見的東西。新的送法補一個 Reach 子類別，在 BossLook.reaches 登記。
import { BossCine } from './core.js'

const { clamp, lerp } = BossCine
const TOP = 0.35
/** 揚起的石粉：火星是疊加上去的，要暗才像灰 */
const DUST = 0x2b2720

export class Reach {
	/** actor：出手的敵人（FoeActor） */
	constructor(actor) {
		if (new.target === Reach) throw new Error('Reach 是抽象的')
		this.actor = actor
		this.env = actor.env
	}
	/** 模型載入後；要從模型上拿東西的在這裡拿 */
	dress(_model) {}
	/** 身體的動作要比命中早多少毫秒：東西離手後還要走一段 */
	early(_D) {
		return 0
	}
	/** 這一招開始與結束 */
	begin() {}
	end() {}
	/**
	 * 每幀：el 是這一招走到哪（毫秒），_dv 是經過多久
	 * @param {any} _D
	 * @param {number} _el
	 * @param {number} [_dv]
	 */
	step(_D, _el, _dv) {
		throw new Error('Reach.step 要由子類別實作')
	}
	/** 跟出手的人踩在差不多高的地方：地面的動靜爬不上屋頂 */
	level(x, z) {
		const { at } = this.actor
		return Math.abs(this.env.lift(x, z) - this.env.under(at.x, at.z)) < 0.6
	}
	/** 地面的高度 */
	ground(x, z) {
		return TOP + this.env.lift(x, z)
	}
	/** 落在哪：畫好的那一圈的中心；正朝著我來的就是我站的地方 */
	target(D) {
		const disc = D.shapes?.find((s) => s.type === 'disc'),
			p = D.aim && disc && Math.hypot(D.aim.x - disc.x, D.aim.z - disc.z) < disc.r ? D.aim : disc
		return p || D.aim || this.actor.at
	}
	gap(D) {
		const to = this.target(D),
			{ at } = this.actor
		return Math.hypot(to.x - at.x, to.z - at.z)
	}
}

/** 推出去的車：身體先推到底，車才衝過來；命中的時刻是車到人面前的時刻 */
export class Trundled extends Reach {
	/** 車頭離人中心多遠就算撞到 */
	static NOSE = 1.3
	early(D) {
		if (!D.rolled) return 0
		const { prop, to } = D.rolled,
			all = this.env.carts.trip(prop, to)
		// 車已經在跑了就沿用出手時算好的
		if (this.lead === undefined) {
			const it = this.env.carts.at(prop),
				far = Math.hypot(to.x - it.x, to.z - it.z) || 1,
				along = D.aim
					? ((D.aim.x - it.x) * (to.x - it.x) + (D.aim.z - it.z) * (to.z - it.z)) / far
					: far
			this.total = all
			this.lead = (all * clamp(along - Trundled.NOSE, 0.4, far)) / far
		}
		return this.lead
	}
	begin() {
		this.lead = undefined
		this.gone = false
	}
	step(D, el) {
		if (this.gone || !D.rolled || D.hits[0] - el > this.early(D)) return
		this.gone = true
		const { prop, to, foe } = D.rolled
		this.env.carts.roll(prop, to, {
			ms: this.total,
			hits: foe,
			// 命中的範圍比車身寬：是車上的貨甩出來的
			spill: D.shapes?.length > 1,
		})
	}
}

/** 把手上的東西丟出去：從手裡接著飛，翻著跟斗砸到人，彈開後落地 */
export class Hurled extends Reach {
	/** part：模型裡哪一個零件；turns：一路翻幾圈 */
	constructor(actor, { part, turns = 1.5 }) {
		super(actor)
		this.part = part
		this.turns = turns
		this.state = 'held'
	}
	dress(model) {
		const { THREE, parent } = this.env
		this.held = model.getObjectByName(this.part)
		if (!this.held) return
		const { geometry, skeleton, material } = this.held,
			g = geometry.clone()
		this.bone = skeleton.bones[geometry.attributes.skinIndex.getX(0)]
		this.toBone = skeleton.boneInverses[skeleton.bones.indexOf(this.bone)].clone()
		for (const k of ['skinIndex', 'skinWeight']) g.deleteAttribute(k)
		g.computeBoundingBox()
		this.mid = g.boundingBox.getCenter(new THREE.Vector3())
		g.translate(-this.mid.x, -this.mid.y, -this.mid.z)
		this.flyer = new THREE.Mesh(g, material)
		this.flyer.castShadow = this.flyer.receiveShadow = true
		this.flyer.frustumCulled = false
		// 先擺在地底，讓著色器跟著場景一起編好
		this.flyer.position.y = -40
		parent.add(this.flyer)
		this.from = new THREE.Vector3()
		this.to = new THREE.Vector3()
		this.go = new THREE.Vector3()
		this.axis = new THREE.Vector3()
		this.first = new THREE.Quaternion()
		this.spin = new THREE.Quaternion()
		this.m = new THREE.Matrix4()
	}
	early(D) {
		return this.flyer ? clamp(110 + this.gap(D) * 34, 0, 430) : 0
	}
	/** 離手：從手上現在的位置與角度接過去 */
	release(D) {
		const { flyer, m, env } = this
		this.bone.updateWorldMatrix(true, false)
		env.parent.updateWorldMatrix(true, false)
		m.copy(env.parent.matrixWorld)
			.invert()
			.multiply(this.bone.matrixWorld)
			.multiply(this.toBone)
			.decompose(this.from, this.first, flyer.scale)
		this.from.copy(this.mid).applyMatrix4(m)
		const to = this.target(D)
		this.to.set(to.x, this.ground(to.x, to.z) + 1.15, to.z)
		this.go.subVectors(this.to, this.from)
		this.axis.set(this.go.z, 0, -this.go.x).normalize()
		this.state = 'flying'
		this.turn = 0
		this.held.visible = false
	}
	/** 打到、被格開或落空之後各往哪裡去 */
	settle(D) {
		const got = D.results[0],
			way = this.go.clone().setY(0).normalize()
		this.state = 'loose'
		if (got === 'parry') this.go.set(way.x * -3.4 + way.z * 1.6, 4.6, way.z * -3.4 - way.x * 1.6)
		else if (got === 'dodge') this.go.copy(way).multiplyScalar(11).setY(-2.6)
		else this.go.set(way.x * -1.2 + way.z * 0.7, 1.6, way.z * -1.2 - way.x * 0.7)
		this.rate = got === 'dodge' ? 12 : 8
	}
	step(D, el, dv) {
		if (!this.flyer) return
		const { flyer } = this,
			fly = this.early(D),
			lead = D.hits[0] - el
		if (this.state === 'held' && lead <= fly && lead > -60) this.release(D)
		if (this.state === 'held') return
		if (this.state === 'flying') {
			const k = clamp(1 - lead / fly, 0, 1)
			flyer.position.lerpVectors(this.from, this.to, k)
			flyer.position.y += (0.12 + 0.05 * this.gap(D)) * 4 * k * (1 - k)
			this.turn = k * this.turns * Math.PI * 2
			// 落空的判定比打到晚一點；等有了結果才彈開
			if (lead <= 0 && (D.results[0] || lead < -120)) this.settle(D)
		} else if (this.state === 'loose') this.fall(dv / 1000)
		this.spin.setFromAxisAngle(this.axis, this.turn)
		flyer.quaternion.copy(this.first).premultiply(this.spin)
	}
	fall(dt) {
		const p = this.flyer.position
		this.go.y -= 13 * dt
		p.addScaledVector(this.go, dt)
		this.turn += this.rate * dt
		const low = this.ground(p.x, p.z) + 0.07
		if (p.y > low) return
		p.y = low
		if (this.go.y < -2) this.actor.shake(p, 0.4)
		this.go.set(this.go.x * 0.35, -this.go.y * 0.22, this.go.z * 0.35)
		this.rate *= 0.4
		if (this.go.y < 0.4) this.state = 'lying'
	}
	/** 鏡頭離開之後，手上又是一把 */
	end() {
		if (!this.flyer) return
		this.state = 'held'
		this.held.visible = true
		this.flyer.position.y = -40
	}
}

/** 沿著地面裂過去：一路把石頭掀起來，到人腳下炸開 */
export class Fissure extends Reach {
	static STRIDE = 0.45
	/** start：從身前幾公尺開始；color：裂縫裡冒出來的氣 */
	constructor(actor, { start = 1.7, color = 0x77706a }) {
		super(actor)
		this.start = start
		this.color = color
	}
	begin() {
		this.done = 0
		this.burst = false
	}
	early(D) {
		const far = this.gap(D) - this.start
		return far < 0.6 ? 0 : clamp(70 + far * 42, 0, 420)
	}
	step(D, el) {
		const run = this.early(D),
			lead = D.hits[0] - el,
			to = this.target(D),
			{ x, z } = this.actor.at,
			all = this.gap(D) || 1,
			far = Math.max(0, all - this.start)
		if (lead > run || this.burst) return
		const front = run ? far * clamp(1 - lead / run, 0, 1) : far
		for (; this.done < front; this.done += Fissure.STRIDE) {
			const k = (this.start + this.done) / all,
				side = Math.sin(this.done * 7.3) * 0.22,
				px = lerp(x, to.x, k) + ((to.z - z) / all) * side,
				pz = lerp(z, to.z, k) - ((to.x - x) / all) * side
			if (this.level(px, pz)) this.heave(px, pz, 2, 0.5)
		}
		if (lead > 0) return
		this.burst = true
		this.heave(to.x, to.z, 9, 1.4)
	}
	/** 地面被頂起來一下 */
	heave(x, z, rocks, k) {
		const at = { x, y: this.ground(x, z) + 0.12, z },
			{ sparks, smoke } = this.env.fx
		for (let i = 0; i < rocks; i++)
			this.env.rubble?.drop(at, 0.07 + Math.random() * 0.13 * k, 0.5 + k, [0, 3.4 + 2 * k, 0])
		smoke({ ...at, size: 0.9 + 0.9 * k, color: this.color, vy: 0.7, life: 800 })
		sparks({
			...at,
			count: Math.round(12 * k),
			speed: 2 + 2 * k,
			dy: 2,
			color: DUST,
			size: 0.03,
		})
	}
}

/** 往地上一頓，一圈塵土從腳下推出去：每一段照規則畫的範圍走 */
export class Quake extends Reach {
	static SPAN = 260
	static ARMS = 14
	begin() {
		this.next = 0
	}
	step(D, el, dv) {
		this.next -= dv
		if (this.next > 0) return
		const ring = D.shapes?.find((s) => s.type === 'ring')
		const lead = D.hits.map((h) => h - el).find((v) => v > -140 && v < Quake.SPAN)
		if (!ring || lead === undefined) return
		this.next = 34
		const k = clamp(1 - (lead + 140) / (Quake.SPAN + 140), 0, 1),
			r = lerp(Math.max(0.9, ring.from), ring.to, k),
			{ x, z } = this.actor.at,
			{ sparks, smoke } = this.env.fx
		for (let i = 0; i < Quake.ARMS; i++) {
			const a = (i / Quake.ARMS) * 6.283 + k * 2,
				px = x + Math.sin(a) * r,
				pz = z + Math.cos(a) * r,
				at = { x: px, y: this.ground(px, pz) + 0.08, z: pz }
			if (!this.level(px, pz)) continue
			sparks({ ...at, count: 3, speed: 1.7, dy: 2.2, color: DUST, size: 0.03, life: 0.45 })
			if (i % 5 === Math.floor(k * 5)) {
				this.env.rubble?.drop(at, 0.06 + Math.random() * 0.08, 0.5, [0, 3, 0])
				smoke({ ...at, size: 1, color: 0x77706a, vy: 0.4, life: 650 })
			}
		}
	}
}

/** 把身體裡的氣吐出來：從嘴前往外推 */
export class Breath extends Reach {
	constructor(actor, { color, mouth = 1.8, far = 2.4 }) {
		super(actor)
		Object.assign(this, { color, mouth, far })
	}
	begin() {
		this.next = 0
	}
	step(D, el, dv) {
		const lead = D.hits[0] - el
		this.next -= dv
		if (this.next > 0 || lead > 110 || lead < -260) return
		this.next = 45
		const { at, facing } = this.actor,
			a = facing + (Math.random() - 0.5) * 0.9,
			s = Math.sin(a),
			c = Math.cos(a)
		this.env.fx.smoke({
			x: at.x + s * 0.55,
			y: this.ground(at.x, at.z) + this.mouth,
			z: at.z + c * 0.55,
			vx: s * this.far * 2.2,
			vy: -1.5,
			vz: c * this.far * 2.2,
			size: 1.5,
			color: this.color,
			life: 900,
		})
	}
}
