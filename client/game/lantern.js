// 提在手上的燈：誰提著就跟著誰的手，換人時從地上被撿起來。規則說誰提著（battle.ts 的 bearerOf），這裡只負責畫。
import * as THREE from 'three/webgpu'
import { flames } from '../world/world.js'

/** 燈環到燈底多長（公尺） */
const DROP = 0.56
/** 比掛著的那兩盞大一點，遠遠就認得出來 */
const SIZE = 1.25
/** 放倒與撿起各多久（秒） */
const FALL = 0.45
const LIFT = 0.8
/** 該倒的人一直沒倒，最多等多久（秒） */
const PATIENCE = 2
const HAND = new THREE.Vector3()
/** 掌心離手腕多遠：前臂的幾成（沿著前臂往外） */
const PALM = 0.24
const ELBOW = new THREE.Vector3()

export class CarriedLamp {
	/** model：燈的模型，原點在底部；floorAt：(x, z) => 地面高度；blaze：火苗多大，鏡頭近的地方要小一點 */
	constructor({ parent, model, floorAt, blaze = 0.8 }) {
		this.floorAt = floorAt
		this.root = new THREE.Group()
		this.fire = flames([{ x: 0, y: 0.1, z: 0, w: 0.3 * blaze, h: 0.34 * blaze, gain: 1.5 }])
		this.root.add(model, this.fire)
		this.root.visible = false
		this.root.scale.setScalar(SIZE)
		parent.add(this.root)
		/** 現在在誰手上；k：0 在地上、1 提好了 */
		this.holder = this.up = null
		this.k = 0
		this.time = 0
		/** 該換手多久了（秒） */
		this.due = 0
	}
	/** 在地上的哪一點（舞台座標） */
	get spot() {
		const { x, z } = this.root.position
		return { x, z }
	}
	/** 提燈那隻手的掌心（世界座標）；沒有手是 null */
	palm(to = new THREE.Vector3()) {
		const hand = this.holder?.model?.getObjectByName('HandL')
		if (!hand) return null
		hand.parent.getWorldPosition(ELBOW)
		return hand.getWorldPosition(to).lerp(ELBOW, -PALM)
	}
	/** 火苗在哪（世界座標） */
	flameAt(to = new THREE.Vector3()) {
		return this.fire.localToWorld(to.set(0, 0.25, 0))
	}
	/** 多亮：掉在地上時只剩一點火 */
	get level() {
		return this.root.visible ? 0.35 + 0.65 * this.k : 0
	}
	/**
	 * who：該提燈的演員，沒有是 null；fallen(actor)：畫面上他倒了沒，還站著就先不換手；dt：秒
	 */
	step(who, fallen, dt) {
		this.time += dt
		if (!who && !this.holder) return
		// 該換手了：等現在這個人在畫面上倒下；他沒倒（換幕時交出去）就自己放下
		this.due = who !== this.holder ? this.due + dt : 0
		const swap = this.due > 0 && (!this.holder || fallen(this.holder) || this.due > PATIENCE)
		if (!this.holder) {
			this.holder = who
			this.k = 1
		} else if (swap || fallen(this.holder)) {
			this.k -= dt / FALL
			if (this.k <= 0) {
				this.k = 0
				if (who && !fallen(who)) this.holder = who
			}
		} else this.k = Math.min(1, this.k + dt / LIFT)
		if (this.up !== this.holder) {
			if (this.up) this.up.lifting = 0
			this.up = this.holder
		}
		if (this.up) this.up.lifting = this.k * this.k * (3 - 2 * this.k)
		if (!this.palm(HAND)) return
		this.root.parent.worldToLocal(HAND)
		const down = this.floorAt(HAND.x, HAND.z),
			k = this.k * this.k * (3 - 2 * this.k)
		this.root.visible = true
		this.root.position.set(HAND.x, down + (Math.max(down, HAND.y - DROP) - down) * k, HAND.z)
		// 走動時輕輕晃，倒在地上就歪著
		this.root.rotation.set(
			0.09 * Math.sin(this.time * 2.7) * k,
			0,
			0.07 * Math.sin(this.time * 2.1 + 1) * k + 0.5 * (1 - k),
		)
	}
}
