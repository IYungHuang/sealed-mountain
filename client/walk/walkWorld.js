// 用走的場景：比戰場長得多，主光的影子與間接光跟著人走。新的一段路＝新的子類別。
import * as THREE from 'three/webgpu'
import { CameraSpace } from '../game/camera/space.js'
import { useBounces } from '../gfx/matter/bounce.js'
import { World } from '../world/world.js'

/** 影子只算人附近這一塊；數字給 World.light 用 */
export class WalkSpace extends CameraSpace {
	shadow = { left: -12, right: 12, top: 12, bottom: -12, near: 1, far: 46 }
}
const TEXELS = 2048 / 24

export class WalkWorld extends World {
	/** 沿路的燈與被照亮的地面，數量不限，只有最近的幾塊會用到 */
	glows = []
	/** 沿路的火苗：[x, y, z]；只有一盞真的燈，跟著最近的那一處 */
	wicks = []
	/** 不下場的龐然大物，見 set/lurker.js；這裡沒有地板與高度圖，只給它們聲音與震動 */
	lurkers = []
	/** 地還在震多大，鏡頭跟著晃 */
	quake = 0
	/** 隊伍自己帶著的光多亮 */
	carry = 5
	constructor(env) {
		super(env)
		Object.assign(this, { area: env.area, fx: env.fx, stuff: env.stuff, party: env.party ?? 1 })
	}
	/** 把光移到 p 附近；對齊到影子貼圖的格子，影子邊緣才不會爬 */
	follow(p, dt) {
		const { fire, ember } = this.lights
		const dir = this.sunAt(p),
			back = dir.clone().normalize(),
			right = new THREE.Vector3(0, 1, 0).cross(back).normalize(),
			up = back.clone().cross(right),
			at = new THREE.Vector3(p.x, p.y + 1.2, p.z),
			snap = (axis) => Math.round(at.dot(axis) * TEXELS) / TEXELS
		const mid = right
			.clone()
			.multiplyScalar(snap(right))
			.addScaledVector(up, snap(up))
			.addScaledVector(back, at.dot(back))
		fire.target.position.copy(mid)
		fire.position.copy(mid).add(dir)
		// 換到另一盞之前先暗下去
		const near = this.nearest(this.wicks, p)
		if (near) {
			const moved = this.lit !== near
			this.level = Math.max(0, Math.min(1, (this.level ?? 0) + (moved ? -dt : dt) * 2.2))
			if (moved && !this.level) this.lit = near
			if (this.lit) ember.position.set(...this.lit)
		}
		const seen = this.glows
			.map((b) => ({ b, d: Math.hypot(b.at[0] - p.x, b.at[2] - p.z) }))
			.sort((a, b) => a.d - b.d)
			.slice(0, 5)
			// 快被換掉的先淡掉，換的時候看不出來
			.map(({ b, d }) => ({
				...b,
				tint: b.tint.map((c) => c * Math.max(0, Math.min(1, (15 - d) / 4))),
			}))
		useBounces(seen)
	}
	/** 站在 p 的時候主光從哪個方向來（長度就是離多遠） */
	sunAt(_p) {
		return new THREE.Vector3(...this.key.at).sub(new THREE.Vector3(0, 1.5, 0))
	}
	/** 這裡的頂板離地多高；露天是 Infinity */
	lidAt(_p) {
		return Infinity
	}
	nearest(list, p) {
		let best = null,
			far = Infinity
		for (const q of list) {
			const d = Math.hypot(q[0] - p.x, q[2] - p.z)
			if (d < far) [best, far] = [q, d]
		}
		return best
	}
	flicker(t) {
		this.lights.ember.intensity =
			this.glow.power *
			(this.level ?? 1) *
			(1 + 0.05 * Math.sin(t * 5.3) + 0.04 * Math.sin(t * 13.1))
	}
	/** sound：(哪個聲音, 哪個動作, { gain, pan }) */
	haunt(heard) {
		const kit = { fx: { heard, loom: (_at, power) => this.shake(power) } }
		for (const it of this.lurkers) it.build(kit)
	}
	/** 地面震一下；掛著的東西會不會晃由子類別決定 */
	shake(k) {
		this.quake = Math.max(this.quake, k)
	}
	stir(dt) {
		for (const it of this.lurkers) it.step(dt * 1000)
	}
	/** 每幀：會動的擺設 */
	step(_dt, _t) {}
	/** 坐在 rest 那裡時鏡頭放哪：{ eye, look, fov }；null 是不動 */
	seatShot(_rest) {
		return null
	}
	/** 撿得到的東西擺成什麼樣子；回傳 { object, y } 或 null（用預設） */
	propFor(_trigger) {
		return null
	}
}
