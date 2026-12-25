// 跟在背後的鏡頭：右肩偏一點、撞到牆就拉近、離開牆才慢慢退回去。劇情時可以借給別人（glance）。
import * as THREE from 'three/webgpu'

const HEAD = 1.62
const BACK = { solo: 4.1, party: 4.6 }
const SHOULDER = 0.72
const FOV = 55
/** 鏡頭離牆至少多遠 */
const CLEAR = 0.32
const PITCH = [-0.35, 0.62]

export class FollowCam {
	yaw = Math.PI
	pitch = 0.1
	back = BACK.solo
	/** 劇情借走鏡頭：{ eye, look, w }，w 是現在佔多少 */
	loan = null
	w = 0
	/** lid(p)：頂板的高度，鏡頭不能鑽上去 */
	constructor(camera, area, lid = (_p) => Infinity) {
		Object.assign(this, { camera, area, lid })
		camera.fov = FOV
		camera.near = 0.08
		this.eye = new THREE.Vector3()
		this.look = new THREE.Vector3()
		this.focus = new THREE.Vector3()
		this.idle = 9
	}
	turn(dx, dy) {
		this.yaw -= dx
		this.pitch = Math.max(PITCH[0], Math.min(PITCH[1], this.pitch + dy))
		this.idle = 0
	}
	/** 把鏡頭借出去：shot 是 { eye: [x, y, z], look: [x, y, z], fov }，null 是還回來 */
	lend(shot) {
		this.loan = shot && {
			fov: shot.fov,
			eye: new THREE.Vector3(...shot.eye),
			look: new THREE.Vector3(...shot.look),
		}
	}
	/** 直接就位，不要從別處滑過來 */
	snap(walker) {
		this.yaw = walker.turn
		this.focus.set(walker.at.x, walker.y + HEAD, walker.at.z)
	}
	/** 從 from 往 to 走多遠會碰到牆（0～1） */
	reach(from, to) {
		const n = 16
		for (let i = 1; i <= n; i++) {
			const k = i / n
			if (
				!this.area.open({ x: from.x + (to.x - from.x) * k, z: from.z + (to.z - from.z) * k }, CLEAR)
			)
				return (i - 1) / n
		}
		return 1
	}
	step(dt, walker, { party, moving, reduced }) {
		this.idle += dt
		const { x, z } = walker.at
		this.focus.x += (x - this.focus.x) * (1 - Math.exp(-dt * 16))
		this.focus.z += (z - this.focus.z) * (1 - Math.exp(-dt * 16))
		this.focus.y += (walker.group.position.y + HEAD - this.focus.y) * (1 - Math.exp(-dt * 7))
		// 沒在轉視角時，慢慢轉到人走的方向後面；往鏡頭走回來時不轉
		if (moving && this.idle > 0.9) {
			const off = Math.atan2(Math.sin(walker.turn - this.yaw), Math.cos(walker.turn - this.yaw))
			if (Math.abs(off) < 2.2) this.yaw += off * (1 - Math.exp(-dt * 1.5))
		}
		const s = Math.sin(this.yaw),
			c = Math.cos(this.yaw),
			f = this.focus
		// 先往右肩讓開，再往後退；兩段都不能穿牆
		const side = { x: f.x - c * SHOULDER, z: f.z + s * SHOULDER },
			k0 = this.reach(f, side),
			from = { x: f.x + (side.x - f.x) * k0, z: f.z + (side.z - f.z) * k0 },
			far = (party ? BACK.party : BACK.solo) * Math.cos(this.pitch),
			k = this.reach(from, { x: from.x - s * far, z: from.z - c * far }),
			want = Math.max(0.25, far * k)
		this.back = want < this.back ? want : this.back + (want - this.back) * (1 - Math.exp(-dt * 3.2))
		this.eye.set(
			from.x - s * this.back,
			f.y + 0.12 + Math.sin(this.pitch) * (this.back + 0.6),
			from.z - c * this.back,
		)
		this.eye.y = Math.min(this.eye.y, this.lid(this.eye) - CLEAR)
		this.look.set(from.x + s * 4, f.y - Math.sin(this.pitch) * 4.2, from.z + c * 4)
		const to = this.loan ? 1 : 0
		this.w = reduced && to ? 1 : Math.max(0, Math.min(1, this.w + (to ? dt / 1.1 : -dt / 1.2)))
		const { camera } = this
		if (this.loan) this.lent = this.loan
		const e = this.w * this.w * (3 - 2 * this.w)
		if (e && this.lent) {
			this.eye.lerp(this.lent.eye, e)
			this.look.lerp(this.lent.look, e)
		}
		camera.position.copy(this.eye)
		camera.lookAt(this.look)
		camera.fov = FOV + ((this.lent?.fov ?? FOV) - FOV) * e
		camera.updateProjectionMatrix()
	}
}
