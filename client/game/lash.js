// 鏈子與鏈頭：一頭握在手上，另一頭是沉的東西。平常拖在地上跟著人走，出招時照那一招的路線飛。
// 新的甩法補一個 Swing 子類別，在 BossLook 的 trappings 裡交給 Lash。
import * as THREE from 'three/webgpu'
import { attribute } from 'three/tsl'
import { matterOf } from '../gfx/matter/index.js'
import { Trapping } from './trappings.js'

const { clamp, lerp } = THREE.MathUtils
const TAU = Math.PI * 2
const ease = (a, b, x) => {
	const k = clamp((x - a) / (b - a), 0, 1)
	return k * k * (3 - 2 * k)
}

/** 一招裡鏈頭怎麼走 */
export class Swing {
	constructor() {
		if (new.target === Swing) throw new Error('Swing 是抽象的')
	}
	/**
	 * el：這一招走到哪（毫秒）；hits：各段命中的時刻；
	 * s：{ at（人站的地方）, facing, floor(x, z)（地面高度）, rest（出招前鏈頭在哪）, hand（手）, shape（第 i 段的範圍）, aim }
	 * → { x, y, z }；null 是放手讓它自己落
	 */
	place(_el, _hits, _s) {
		throw new Error('Swing.place 要由子類別實作')
	}
}

/** 繞著人轉：每一段命中時正好掃過前方 */
export class Orbit extends Swing {
	constructor({ lead = 950, spin = 780, high = 0.95, tail = 330 } = {}) {
		super()
		Object.assign(this, { lead, spin, high, tail })
	}
	/** 這一段要掃多遠 */
	static far(shape) {
		return shape?.type === 'ring' ? lerp(shape.from, shape.to, 0.66) : 2.2
	}
	place(el, hits, s) {
		const first = hits[0] - el,
			last = hits[hits.length - 1]
		if (first > this.lead || el > last + this.tail) return null
		const i = Math.max(
				0,
				hits.findIndex((h) => el <= h),
			),
			until = el > last ? el - last : el - hits[i],
			// 兩段之間轉滿整數圈
			round = i
				? (hits[i] - hits[i - 1]) / Math.max(1, Math.round((hits[i] - hits[i - 1]) / this.spin))
				: this.spin,
			a = s.facing - (until / round) * TAU,
			out = ease(this.lead, 240, first),
			r = lerp(0.9, Orbit.far(s.shape(Math.min(i, hits.length - 1))), out),
			drop = ease(last, last + this.tail, el),
			x = s.at.x + Math.sin(a) * r,
			z = s.at.z + Math.cos(a) * r
		return { x, z, y: s.floor(x, z) + lerp(0.3, this.high, out) * (1 - 0.7 * drop) }
	}
}

/** 掄過頭頂砸下來，砸進地裡留在那裡 */
export class Overhead extends Swing {
	constructor({ lead = 820, high = 3.1, stay = 520 } = {}) {
		super()
		Object.assign(this, { lead, high, stay })
	}
	place(el, hits, s) {
		const lead = hits[0] - el
		if (lead > this.lead || lead < -this.stay) return null
		const to = s.shape(0) ?? s.aim,
			ground = s.floor(to.x, to.z),
			back = { x: s.at.x - Math.sin(s.facing) * 0.9, z: s.at.z - Math.cos(s.facing) * 0.9 },
			top = s.floor(s.at.x, s.at.z) + this.high
		if (lead > 250) {
			// 從地上拎起來，繞到背後
			const k = ease(this.lead, 300, lead)
			return {
				x: lerp(s.rest.x, back.x, k),
				y: lerp(s.rest.y, top - 0.9, k) + Math.sin(k * Math.PI) * 0.4,
				z: lerp(s.rest.z, back.z, k),
			}
		}
		const k = clamp(1 - lead / 250, 0, 1) ** 1.6,
			y = lerp(top - 0.9, ground + 0.2, k) + Math.sin(k * Math.PI) * 1.1
		return { x: lerp(back.x, to.x, k), y, z: lerp(back.z, to.z, k) }
	}
}

/** 筆直甩出去，扣住之後拖回來 */
export class Cast extends Swing {
	constructor({ lead = 760, fly = 230, drag = 620, near = 1.7 } = {}) {
		super()
		Object.assign(this, { lead, fly, drag, near })
	}
	place(el, hits, s) {
		const lead = hits[0] - el
		if (lead > this.lead || lead < -this.drag) return null
		const sin = Math.sin(s.facing),
			cos = Math.cos(s.facing),
			// 蓄力時在身側畫一圈
			a = (lead / 430) * TAU,
			side = {
				x: s.at.x - cos * 0.85 - sin * Math.cos(a) * 0.75,
				y: s.floor(s.at.x, s.at.z) + 1.35 + Math.sin(a) * 0.75,
				z: s.at.z + sin * 0.85 - cos * Math.cos(a) * 0.75,
			}
		if (lead > this.fly) {
			const k = ease(this.lead, this.lead - 220, lead)
			return {
				x: lerp(s.rest.x, side.x, k),
				y: lerp(s.rest.y, side.y, k),
				z: lerp(s.rest.z, side.z, k),
			}
		}
		const to = s.aim ?? { x: s.at.x + sin * 6, z: s.at.z + cos * 6 },
			chest = s.floor(to.x, to.z) + 1.0
		if (lead > 0) {
			const k = 1 - lead / this.fly
			return { x: lerp(side.x, to.x, k), y: lerp(side.y, chest, k), z: lerp(side.z, to.z, k) }
		}
		const k = ease(90, this.drag, -lead),
			x = lerp(to.x, s.at.x + sin * this.near, k),
			z = lerp(to.z, s.at.z + cos * this.near, k)
		return { x, z, y: Math.max(s.floor(x, z) + 0.2, lerp(chest, s.floor(x, z) + 0.2, k * 2)) }
	}
}

/** 一節鏈環：拉長的圓環，長邊沿 +y */
function linkGeometry(long, r) {
	const half = long / 2 - r,
		wide = long * 0.34 - r,
		pts = []
	for (let i = 0; i < 16; i++) {
		const a = (i / 16) * TAU,
			c = Math.cos(a),
			s = Math.sin(a)
		pts.push(
			new THREE.Vector3(
				c * wide,
				s * wide + Math.sign(s) * (half - wide) * (Math.abs(s) > 0.02 ? 1 : 0),
				0,
			),
		)
	}
	const geo = new THREE.TubeGeometry(
		new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.5),
		18,
		r,
		5,
		true,
	)
	const n = geo.attributes.position.count,
		color = new Float32Array(n * 3)
	for (let i = 0; i < n; i++) {
		// 環內側磨亮
		const x = Math.abs(geo.attributes.position.getX(i)),
			v = x < wide - r * 0.3 ? 0.3 : 0.17
		color.set([v, v * 1.02, v * 1.08], i * 3)
	}
	geo.setAttribute('color', new THREE.BufferAttribute(color, 3))
	return geo
}

const UP = new THREE.Vector3(0, 1, 0)

export class Lash extends Trapping {
	/** 最多畫幾節 */
	static MOST = 120
	/** 落下的加速度 */
	static FALL = 15
	/**
	 * hand、off：握著鏈子的手與收著鏈子的手 { bone, at（骨頭座標） }；head：鏈頭的骨頭；ring：掛環離鏈頭中心多高；
	 * long：平常放多長；swings：{ 招式: Swing }；link：一節多長；r：多粗；half：鏈頭多大（半徑）；clear：離人多遠才不穿過身體
	 */
	constructor(
		actor,
		{ hand, off, head, ring, long, swings, link = 0.13, r = 0.017, half = 0.2, clear = 0.95 },
	) {
		super(actor)
		Object.assign(this, { hand, off, headName: head, ring, long, swings, link, r, half, clear })
	}
	dress(model) {
		this.head = model.getObjectByName(this.headName)
		this.ends = [this.hand, this.off].map(({ bone, at }) => ({
			bone: model.getObjectByName(bone),
			at: new THREE.Vector3(...at),
			now: new THREE.Vector3(),
		}))
		this.chain = new THREE.InstancedMesh(
			linkGeometry(this.link * 1.32, this.r),
			matterOf('wrought').ground(attribute('color')),
			Lash.MOST,
		)
		this.chain.castShadow = true
		this.chain.frustumCulled = false
		this.env.parent.add(this.chain)
		// 鏈頭會飛離身體很遠，不能照身體的範圍剔除
		model.traverse((o) => {
			if (o.isSkinnedMesh) o.frustumCulled = false
		})
		this.pos = null
		this.vel = new THREE.Vector3()
		this.rest = new THREE.Vector3()
		this.q = new THREE.Quaternion()
		this.tilt = new THREE.Quaternion()
		this.m = new THREE.Matrix4()
		this.v = new THREE.Vector3()
		this.w = new THREE.Vector3()
		this.one = new THREE.Vector3(1, 1, 1)
		this.busy = null
	}
	floor = (x, z) => 0.35 + this.env.under(x, z)
	/** 沒在出招：拖在地上，被手拉著走，不貼進身體裡 */
	drift(dt) {
		const { pos, vel, actor } = this,
			hand = this.ends[0].now
		vel.y -= Lash.FALL * dt
		pos.addScaledVector(vel, dt)
		const low = this.floor(pos.x, pos.z) + this.half
		if (pos.y <= low) {
			pos.y = low
			if (vel.y < -2.5) actor.shake?.({ x: pos.x, y: low, z: pos.z }, 0.35)
			vel.y = 0
			const k = Math.exp(-dt * 9)
			vel.x *= k
			vel.z *= k
		}
		let dx = pos.x - hand.x,
			dz = pos.z - hand.z
		const flat = Math.sqrt(Math.max(0.05, this.long ** 2 - (hand.y - pos.y) ** 2)),
			d = Math.hypot(dx, dz)
		if (d > flat) {
			pos.x = hand.x + (dx / d) * flat
			pos.z = hand.z + (dz / d) * flat
		}
		dx = pos.x - actor.at.x
		dz = pos.z - actor.at.z
		const near = Math.hypot(dx, dz)
		if (near < this.clear) {
			// 往手的那一側讓開
			const side = actor.facing - Math.PI / 2,
				ux = near > 0.05 ? dx / near : Math.sin(side),
				uz = near > 0.05 ? dz / near : Math.cos(side),
				push = Math.min(this.clear - near, dt * 5)
			pos.x += ux * push
			pos.z += uz * push
		}
	}
	step({ dv, strike: D, el, down }) {
		if (!this.head || !this.ends[0].bone) return
		const { actor, ends } = this,
			shown = actor.group.visible
		this.chain.visible = shown
		if (!shown) return
		for (const e of ends) {
			e.bone.updateWorldMatrix(true, false)
			this.env.parent.worldToLocal(e.bone.localToWorld(e.now.copy(e.at)))
		}
		const dt = Math.min(0.05, dv / 1000)
		if (!this.pos) {
			const side = actor.facing - Math.PI / 2 + 0.35,
				x = actor.at.x + Math.sin(side) * 1.1,
				z = actor.at.z + Math.cos(side) * 1.1
			this.pos = new THREE.Vector3(x, this.floor(x, z) + this.half, z)
		}
		const swing = D && !down ? this.swings[D.id] : null
		if (this.busy !== D) {
			this.busy = D
			this.rest.copy(this.pos)
		}
		const to = swing?.place(el, D.hits, {
			at: actor.at,
			facing: actor.facing,
			floor: this.floor,
			rest: this.rest,
			aim: D.aim,
			shape: (i) => D.shapes?.[Math.min(i, D.shapes.length - 1)],
		})
		if (to) {
			this.v.set(to.x, to.y, to.z)
			if (dt > 0) this.vel.subVectors(this.v, this.pos).divideScalar(dt).clampLength(0, 9)
			this.pos.copy(this.v)
			this.air = 1
		} else {
			if (this.air) this.rest.copy(this.pos)
			this.drift(dt)
			this.air = Math.max(0, (this.air || 0) - dt * 5)
		}
		this.hangHead()
		this.draw(down)
	}
	/** 掛環朝著手；落在地上就擺正 */
	hangHead() {
		const { head, pos, q, tilt, v } = this
		v.subVectors(this.ends[0].now, pos).normalize()
		tilt.setFromUnitVectors(UP, v)
		q.identity().slerp(tilt, this.air || 0)
		this.up = this.w.copy(UP).applyQuaternion(q)
		const { parent } = head
		parent.updateWorldMatrix(true, false)
		head.position.copy(parent.worldToLocal(this.env.parent.localToWorld(v.copy(pos))))
		head.quaternion
			.copy(parent.getWorldQuaternion(tilt).invert())
			.multiply(this.env.parent.getWorldQuaternion(new THREE.Quaternion()))
			.multiply(q)
		head.updateMatrixWorld(true)
	}
	/** 從 a 到 b 排一串鏈環；鬆的部分往下垂，碰到地就攤在地上 */
	run(a, b, long, from) {
		const d = a.distanceTo(b),
			slack = Math.max(0, long - d),
			sag = Math.sqrt(0.375 * Math.max(d, 0.2) * slack),
			all = Math.max(d, long),
			n = Math.min(Lash.MOST - from, Math.ceil(all / this.link)),
			at = (k, out) => {
				out.lerpVectors(a, b, k)
				out.y -= sag * 4 * k * (1 - k)
				out.y = Math.max(out.y, Math.min(a.y, b.y, this.floor(out.x, out.z) + this.r * 1.6))
				return out
			},
			p = new THREE.Vector3(),
			p1 = new THREE.Vector3(),
			roll = new THREE.Quaternion()
		for (let i = 0; i < n; i++) {
			at(i / n, p)
			at((i + 1) / n, p1)
			this.v.subVectors(p1, p)
			if (this.v.lengthSq() < 1e-8) this.v.set(0, 1, 0)
			this.v.normalize()
			this.q.setFromUnitVectors(UP, this.v)
			// 相鄰兩節互相轉九十度，才像扣在一起
			roll.setFromAxisAngle(UP, i % 2 ? Math.PI / 2 : 0.2)
			this.chain.setMatrixAt(
				from + i,
				this.m.compose(p.add(p1).multiplyScalar(0.5), this.q.multiply(roll), this.one),
			)
		}
		return from + n
	}
	draw(down) {
		const [hand, off] = this.ends.map((e) => e.now),
			ring = new THREE.Vector3().copy(this.pos).addScaledVector(this.up, this.ring),
			n = this.run(hand, ring, this.long, 0)
		this.chain.count = this.run(off, hand, down ? 1.3 : 1.05, n)
		this.chain.instanceMatrix.needsUpdate = true
	}
}
