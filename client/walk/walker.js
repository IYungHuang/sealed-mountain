// 走在場景裡的一個人：身體、現在的位置與朝向。往哪走由 Pilot 決定，這裡只管走起來像人。
import * as THREE from 'three/webgpu'
import { discard } from '../game/wear/index.js'
import { makeHero } from '../game/heroBody.js'
import { Gait, legOf } from './gait.js'

/** 每秒最多轉多少（弧度） */
const TURN = 9
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a))

export class Walker {
	speed = 0
	/** 他走過的路，跟在後面的人踩著走 */
	trail = []
	body = null
	ticket = 0
	mats = []
	constructor({ scene, area, load, vessels, flasks }) {
		Object.assign(this, { area, load, vessels, flasks })
		this.group = new THREE.Group()
		scene.add(this.group)
		this.at = { x: 0, z: 0 }
		this.turn = 0
	}
	get y() {
		return this.area.height(this.at)
	}
	put({ x, z }, turn) {
		this.at = { x, z }
		this.turn = turn
		this.group.position.set(x, this.y, z)
		this.trail = [{ x, z }]
	}
	/** 是哪一位英雄、身上穿什麼；沒變就不動 */
	async dress(kind, gear) {
		if (this.kind === kind) {
			await this.dresser.sync(gear, { before() {}, after() {} })
			return
		}
		const ticket = ++this.ticket
		this.kind = kind
		this.dresser?.retire()
		const making = makeHero(kind, gear, {
			load: this.load,
			vessels: this.vessels,
			climbing: () => null,
		})
		this.dresser = making.dresser
		const build = await making.ready
		if (!build || ticket !== this.ticket) return
		this.strip()
		Object.assign(this, build())
		this.group.add(this.body)
		this.belt.set(this.flasks(kind))
		this.gait = new Gait(this.anim, legOf(this.body))
	}
	strip() {
		if (!this.body) return
		this.belt.dispose()
		this.group.remove(this.body)
		discard(this.body)
		this.body = null
	}
	/** 走到 to、面向 turn；回傳踩下幾步 */
	step(dt, to, turn) {
		const far = Math.hypot(to.x - this.at.x, to.z - this.at.z)
		this.at = { x: to.x, z: to.z }
		// 上一格走多快會跳動，抹平一點
		this.speed += (far / Math.max(dt, 1e-3) - this.speed) * (1 - Math.exp(-dt * 14))
		const swing = wrap(turn - this.turn)
		this.turn = wrap(this.turn + Math.max(-TURN * dt, Math.min(TURN * dt, swing)))
		const { position, rotation } = this.group
		position.x = to.x
		position.z = to.z
		// 上坡與接縫慢慢跟，不會跳一格
		position.y += (this.y - position.y) * (1 - Math.exp(-dt * 12))
		rotation.y = this.turn
		const last = this.trail.at(-1)
		if (!last || Math.hypot(to.x - last.x, to.z - last.z) > 0.35) {
			this.trail.push({ x: to.x, z: to.z })
			if (this.trail.length > 60) this.trail.shift()
		}
		if (!this.body) return 0
		const steps = this.gait.step(dt, this.speed)
		this.anim.blend(dt)
		this.pose.restore()
		this.anim.mixer.update(dt)
		this.pose.step({ dt, captured: 0, aim: null, floorY: position.y })
		this.dresser.sway(dt)
		this.worn.step(dt * 1000, null)
		return steps
	}
	/** 貼到鏡頭上的人淡出 */
	fade(to, dt) {
		this.seen = (this.seen ?? 1) + (to - (this.seen ?? 1)) * (1 - Math.exp(-dt * 12))
		if (Math.abs(this.seen - to) < 0.01) this.seen = to
		for (const m of this.mats) m.opacity = this.seen
		this.dresser?.fade(this.seen)
		this.belt?.fade(this.seen)
	}
	dispose() {
		this.ticket++
		this.strip()
		this.group.removeFromParent()
	}
}
