// 身上會動的配件：繫著的索、到了某個階段才纏上來的東西。新的一種補一個 Trapping 子類別，在 BossLook.trappings 登記。
import * as THREE from 'three/webgpu'
import { attribute } from 'three/tsl'
import { matterOf } from '../gfx/matter/index.js'

export class Trapping {
	/** actor：戴著它的敵人（FoeActor） */
	constructor(actor) {
		if (new.target === Trapping) throw new Error('Trapping 是抽象的')
		this.actor = actor
		this.env = actor.env
	}
	/** 模型載入後 */
	dress(_model) {}
	/** 每幀，姿勢擺好之後。f：{ dv, phase, down, strike（正在出的招，沒有是 null）, el（走到哪，毫秒） } */
	step(_f) {
		throw new Error('Trapping.step 要由子類別實作')
	}
}

/** 到了第幾階段才出現，慢慢長出來；再戰時收回去 */
export class Grown extends Trapping {
	constructor(actor, { bone, phase, seconds = 0.9 }) {
		super(actor)
		Object.assign(this, { name: bone, phase, seconds, k: null })
	}
	dress(model) {
		this.bone = model.getObjectByName(this.name)
	}
	step({ dv, phase }) {
		if (!this.bone) return
		const want = phase >= this.phase ? 1 : 0
		this.k ??= want
		this.k = want ? Math.min(1, this.k + dv / 1000 / this.seconds) : 0
		this.bone.scale.setScalar(Math.max(1e-4, this.k * this.k * (3 - 2 * this.k)))
	}
}

/** 只在某幾個階段穿著的那一件：頭巾戴著、落下各一塊網格。from 起、to 之前 */
export class Worn extends Trapping {
	constructor(actor, { mesh, from = 0, to = Infinity }) {
		super(actor)
		Object.assign(this, { name: mesh, from, to })
	}
	dress(model) {
		const mesh = model.getObjectByName(this.name)
		if (!mesh) return
		// 每個分身各有自己的一份外殼，頂點共用
		const { index, attributes, boundingSphere } = mesh.geometry
		this.geo = Object.assign(new THREE.BufferGeometry(), { boundingSphere })
		this.geo.setIndex(index)
		for (const [k, v] of Object.entries(attributes)) this.geo.setAttribute(k, v)
		mesh.geometry = this.geo
	}
	step({ phase }) {
		// 收起來時只給一個頂點，湊不成一面；著色器照樣先編好，換上的那一刻才不會卡住
		this.geo?.setDrawRange(0, phase >= this.from && phase < this.to ? Infinity : 1)
	}
}

/** 拖在地上的裙襬：身體走了、轉了，布慢半拍才跟上。bones：[{ bone, sway（跟不上幾成） }] */
export class Train extends Trapping {
	constructor(actor, { bones, lag = 0.22, most = 0.22 }) {
		super(actor)
		Object.assign(this, { names: bones, lag, most })
	}
	dress(model) {
		this.model = model
		this.bones = this.names.map(({ bone, sway }) => {
			const node = model.getObjectByName(bone)
			return { node, sway, home: node?.position.clone(), turn: node?.quaternion.clone() }
		})
		this.spot = null
	}
	step({ dv }) {
		const { position, rotation } = this.actor.group
		// 瞬間換位置時布跟著人一起到
		if (!this.spot || this.spot.distanceTo(position) > 1.5) {
			this.spot = position.clone()
			this.yaw = rotation.y
		}
		const k = 1 - Math.exp(-dv / 1000 / this.lag)
		this.spot.lerp(position, k)
		const off = Math.atan2(Math.sin(rotation.y - this.yaw), Math.cos(rotation.y - this.yaw))
		this.yaw += off * k
		const back = this.spot.clone().sub(position).setY(0)
		back.applyAxisAngle(UP, -rotation.y).divideScalar(this.model.scale.x || 1)
		back.clampLength(0, this.most)
		const twist = Math.max(-0.5, Math.min(0.5, -off * (1 - k)))
		for (const { node, sway, home, turn } of this.bones) {
			if (!node) continue
			node.position.copy(home).addScaledVector(back, sway)
			node.quaternion.setFromAxisAngle(UP, twist * sway).multiply(turn)
		}
	}
}

/** 提在手上的東西：自己垂著、會晃，不跟著手腕歪。long：擺長（公尺） */
export class Dangle extends Trapping {
	constructor(actor, { bone, long = 0.5, most = 0.7 }) {
		super(actor)
		Object.assign(this, { name: bone, long, most })
	}
	dress(model) {
		this.bone = model.getObjectByName(this.name)
		if (!this.bone) return
		this.home = this.bone.quaternion.clone()
		model.updateWorldMatrix(true, true)
		// 靜置時「上」在這根骨頭自己的座標是哪個方向
		this.up = UP.clone().applyQuaternion(
			this.bone.getWorldQuaternion(new THREE.Quaternion()).invert(),
		)
		this.bob = null
	}
	step({ dv }) {
		if (!this.bone) return
		const { bone, long } = this
		bone.quaternion.copy(this.home)
		bone.updateWorldMatrix(true, false)
		const hand = bone.getWorldPosition(new THREE.Vector3())
		if (!this.bob || this.bob.distanceTo(hand) > long * 3) {
			this.bob = hand.clone().setY(hand.y - long)
			this.speed = new THREE.Vector3()
		}
		const dt = Math.min(dv, 50) / 1000
		for (let i = 0, n = Math.max(1, Math.ceil(dt / 0.008)); dt && i < n; i++) {
			const h = dt / n,
				was = this.bob.clone()
			this.speed.y -= 9.8 * h
			this.speed.multiplyScalar(Math.exp(-2.2 * h))
			this.bob.addScaledVector(this.speed, h).sub(hand).setLength(long).add(hand)
			this.speed.subVectors(this.bob, was).divideScalar(h)
		}
		const way = hand.clone().sub(this.bob).normalize()
		const tilt = way.angleTo(UP)
		if (tilt > this.most) way.lerp(UP, 1 - this.most / tilt).normalize()
		const world = bone.getWorldQuaternion(new THREE.Quaternion())
		const now = this.up.clone().applyQuaternion(world)
		world.premultiply(new THREE.Quaternion().setFromUnitVectors(now, way))
		bone.quaternion.copy(
			bone.parent.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world),
		)
	}
}

/** 釘在地上的底座：身體轉向時它不轉 */
export class Footing extends Trapping {
	constructor(actor, { bone }) {
		super(actor)
		this.name = bone
	}
	dress(model) {
		this.bone = model.getObjectByName(this.name)
		this.home = this.bone?.rotation.y
	}
	step() {
		if (this.bone) this.bone.rotation.y = this.home - this.actor.group.rotation.y
	}
}

const UP = new THREE.Vector3(0, 1, 0)

/** 一節繃緊的索：兩端隨時可以搬 */
class Span {
	constructor(material, r) {
		const geo = new THREE.CylinderGeometry(r, r, 1, 7, 24, true)
		const { position } = geo.attributes
		const color = new Float32Array(position.count * 3)
		for (let i = 0; i < position.count; i++) {
			const a = Math.atan2(position.getZ(i), position.getX(i))
			const v = 0.27 * (0.8 + 0.4 * Math.cos(3 * a - position.getY(i) * 60))
			color.fill(v, i * 3, i * 3 + 3)
		}
		geo.setAttribute('color', new THREE.BufferAttribute(color, 3))
		this.mesh = new THREE.Mesh(geo, material)
		this.mesh.castShadow = true
		this.mesh.frustumCulled = false
		// 先擺在地底，讓著色器跟著場景一起編好
		this.hide()
		this.way = new THREE.Vector3()
	}
	hide() {
		this.mesh.position.set(0, -40, 0)
		this.mesh.scale.set(1, 0.01, 1)
	}
	set(a, b) {
		const long = this.way.subVectors(b, a).length()
		if (long < 1e-3) return this.hide()
		this.mesh.position.addVectors(a, b).multiplyScalar(0.5)
		this.mesh.quaternion.setFromUnitVectors(UP, this.way.divideScalar(long))
		this.mesh.scale.set(1, long, 1)
	}
}

/**
 * 從身上拉出來的索：先到手上的鉤，再掛到頭上最近的一條弦。弦斷了或太遠就只剩身上這一段。
 * from、via：{ bone, at（骨頭座標） }；reach：水平方向幾公尺內的弦掛得到
 */
export class Tether extends Trapping {
	constructor(actor, { from, via, reach = 2.2, r = 0.014 }) {
		super(actor)
		Object.assign(this, { from, via, reach, r })
		this.slack = 1
	}
	dress(model) {
		const material = matterOf('wrought').ground(attribute('color'))
		this.spans = [new Span(material, this.r), new Span(material, this.r)]
		for (const s of this.spans) this.env.parent.add(s.mesh)
		this.ends = [this.from, this.via].map(({ bone, at }) => ({
			bone: model.getObjectByName(bone),
			at: new THREE.Vector3(...at),
			now: new THREE.Vector3(),
		}))
		this.top = null
	}
	/** 弦上離鉤最近的一點；沒有掛得到的是 null */
	hold(p) {
		let best = null,
			near = this.reach
		for (const { from, to } of this.env.wires?.() ?? []) {
			const dx = to[0] - from[0],
				dz = to[2] - from[2],
				k = ((p.x - from[0]) * dx + (p.z - from[2]) * dz) / (dx * dx + dz * dz),
				t = Math.max(0, Math.min(1, k)),
				x = from[0] + dx * t,
				z = from[2] + dz * t,
				d = Math.hypot(x - p.x, z - p.z)
			if (d >= near) continue
			near = d
			best = new THREE.Vector3(x, from[1] + (to[1] - from[1]) * t, z)
		}
		return best
	}
	step({ dv, down }) {
		if (!this.ends) return
		const { actor, spans, ends } = this
		if (!actor.group.visible) return spans.forEach((s) => s.hide())
		for (const e of ends) {
			e.bone.updateWorldMatrix(true, false)
			this.env.parent.worldToLocal(e.bone.localToWorld(e.now.copy(e.at)))
		}
		const [reel, hook] = ends.map((e) => e.now)
		// 倒下時左手鬆開，索跟著掉
		if (down) return spans.forEach((s) => s.hide())
		spans[0].set(reel, hook)
		const to = this.hold(hook)
		if (!to) {
			this.top = null
			return spans[1].hide()
		}
		// 換弦時掛鉤滑過去，不是跳過去
		if (this.top) this.top.lerp(to, 1 - Math.exp(-dv * 0.012))
		else this.top = to
		spans[1].set(hook, this.top)
	}
}
