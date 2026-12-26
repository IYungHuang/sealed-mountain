// 射出去的箭：從弩口離弦，命中的那一刻正好到人身上；沒中就一路飛過去插在地上。換一種箭＝換一份 shape。
import * as THREE from 'three/webgpu'
import { attribute } from 'three/tsl'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { matterOf } from '../gfx/matter/index.js'
import { Reach } from './reach.js'
import { endOf } from './shots.js'

const AHEAD = new THREE.Vector3(0, 0, 1)
const dyed = (geo, [r, g, b]) => {
	const n = geo.attributes.position.count,
		c = new Float32Array(n * 3)
	for (let i = 0; i < n; i++) c.set([r, g, b], i * 3)
	geo.setAttribute('color', new THREE.BufferAttribute(c, 3))
	return geo.index ? geo.toNonIndexed() : geo
}
/** 一支短箭，箭尖在原點、朝 +z。long：長度；r：箭桿半徑 */
export function quarrel({ long = 0.5, r = 0.013 } = {}) {
	const shaft = new THREE.CylinderGeometry(r, r, long * 0.86, 7).rotateX(Math.PI / 2)
	shaft.translate(0, 0, -long * 0.55)
	const head = new THREE.ConeGeometry(r * 2.5, long * 0.17, 4).rotateX(Math.PI / 2)
	head.scale(1, 0.55, 1).translate(0, 0, -long * 0.085)
	const vanes = [0, 1, 2].map((i) => {
		const v = new THREE.BoxGeometry(r * 0.4, r * 3.4, long * 0.22)
		// 羽片往後斜削
		const { position } = v.attributes
		for (let k = 0; k < position.count; k++)
			if (position.getY(k) > 0 && position.getZ(k) > 0) position.setY(k, 0)
		return v.translate(0, r * 1.9, -long * 0.84).rotateZ((i * Math.PI * 2) / 3)
	})
	const all = mergeGeometries([
		dyed(shaft, [0.23, 0.16, 0.1]),
		dyed(head, [0.2, 0.21, 0.23]),
		...vanes.map((v) => dyed(v, [0.42, 0.38, 0.31])),
	])
	all.computeVertexNormals()
	return all
}

export class Loosed extends Reach {
	/** 飛多快（公尺／毫秒） */
	static SPEED = 0.034
	/** 射偏的插在地上留多久（毫秒） */
	static STAY = 1600
	/**
	 * muzzle：弩口在哪根骨頭的哪裡 { bone, at }；shape：箭的尺寸；sound：離弦的聲音；
	 * scale：箭跟著人放大多少
	 */
	constructor(actor, { muzzle, shape, sound = 'arrow', scale = 1 }) {
		super(actor)
		Object.assign(this, { muzzle, shape, sound, scale, state: 'nocked', left: 0 })
	}
	dress(model) {
		this.bone = model.getObjectByName(this.muzzle.bone)
		this.arrow = new THREE.Mesh(quarrel(this.shape), matterOf('wrought').ground(attribute('color')))
		this.arrow.scale.setScalar(this.scale)
		this.arrow.castShadow = true
		this.arrow.frustumCulled = false
		// 先擺在地底，讓著色器跟著場景一起編好
		this.arrow.position.y = -40
		this.env.parent.add(this.arrow)
		this.from = new THREE.Vector3()
		this.to = new THREE.Vector3()
		this.end3 = new THREE.Vector3()
		this.way = new THREE.Vector3()
	}
	/** 箭飛到人身上要多久：身體的動作提早這麼多 */
	early(D) {
		const to = this.target(D),
			{ at } = this.actor
		return Math.min(320, Math.max(70, Math.hypot(to.x - at.x, to.z - at.z) / Loosed.SPEED))
	}
	begin() {
		this.state = 'nocked'
		this.left = 0
	}
	release(D) {
		const { from, to, end3, env, actor } = this
		if (this.bone) {
			this.bone.updateWorldMatrix(true, false)
			env.parent.worldToLocal(this.bone.localToWorld(from.fromArray(this.muzzle.at)))
		} else from.set(actor.at.x, 1.2, actor.at.z)
		const aim = this.target(D),
			[x, z] = D.shapes?.[0] ? endOf(D.shapes[0], actor.at) : [aim.x, aim.z]
		to.set(aim.x, this.ground(aim.x, aim.z) + 1.1, aim.z)
		// 沒中的話順著同一條線落到遠處的地上
		end3.set(x, this.ground(x, z) + 0.05, z)
		this.fly = this.early(D)
		this.state = 'flying'
		env.fx.sound?.(this.sound)
	}
	place(a, b, k) {
		this.way.subVectors(b, a).normalize()
		this.arrow.position.lerpVectors(a, b, k)
		this.arrow.quaternion.setFromUnitVectors(AHEAD, this.way)
	}
	step(D, el, dv = 16) {
		if (!this.arrow) return
		const lead = D.hits[0] - el
		if (this.state === 'nocked' && lead <= this.early(D) && lead > -60) this.release(D)
		if (this.state === 'flying') {
			const { from, to, end3, fly } = this,
				got = D.results[0]
			if (lead > 0) return this.place(from, to, 1 - lead / fly)
			if (got === 'hit' || got === 'parry') return this.settle(got)
			const rest = to.distanceTo(end3) / Loosed.SPEED,
				k = Math.min(1, -lead / Math.max(60, rest))
			this.place(to, end3, k)
			if (k < 1) return
			this.state = 'stuck'
			this.left = Loosed.STAY
			this.env.fx.smoke({ x: end3.x, y: end3.y, z: end3.z, size: 0.4, color: 0x77706a, life: 500 })
		} else if (this.state === 'stuck') this.left -= dv
		if (this.state === 'stuck' && this.left <= 0) this.stow()
	}
	/** 射中的沒進身體裡，格開的斷在兵器上 */
	settle(got) {
		if (got === 'parry')
			this.env.fx.sparks({
				...this.to,
				count: 14,
				speed: 3.4,
				color: 0xd8b27a,
				life: 0.3,
				size: 0.07,
				spread: 0.1,
			})
		this.stow()
	}
	stow() {
		this.state = 'spent'
		this.arrow.position.y = -40
	}
	end() {
		if (this.arrow) this.stow()
	}
}
