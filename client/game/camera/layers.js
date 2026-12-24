import { BossCine } from '../core.js'
import { CameraLayer } from './layer.js'

const near = (rate, dt) => 1 - Math.exp(-dt * rate)

/** 墊底：看得到整座戰場。永遠佔滿，其他層疊在它上面 */
export class WatchLayer extends CameraLayer {
	constructor(fov) {
		super('watch')
		this.w = 1
		this.fov = fov
		this.back = 5
		this.dolly = 8.4
		this.to = { x: 0, y: 0 }
		this.lean = { x: 0, y: 0 }
	}
	step(f) {
		this.dolly += (8.4 - f.push * 0.45 - this.dolly) * Math.min(1, f.dt * 7)
		if (f.fighting) this.back += (f.rear - this.back) * near(2, f.rdt)
		// 滑鼠只讓鏡頭緩緩平移，視線仍鎖著赫蘭。兩段緩衝讓起步與停下都平順
		const ease = near(5, f.rdt),
			{ to, lean } = this
		to.x += (f.mouse.x - to.x) * ease
		to.y += (f.mouse.y - to.y) * ease
		lean.x += (to.x - lean.x) * ease
		lean.y += (to.y - lean.y) * ease
	}
	shot(f) {
		const { at } = this,
			x = f.camX
		if (f.fighting) {
			// 退到所有人身後
			at.pos.x = x * 0.35
			at.pos.y = 5.6
			at.pos.z = this.back + 5.4 + this.dolly - 8.4
			at.look.x = x * 0.1
			at.look.y = 2.5
			at.look.z = -4.6
		} else {
			at.pos.x = x * 0.42
			at.pos.y = 2.05
			at.pos.z = this.dolly
			at.look.x = x * 0.12
			at.look.y = 3.85
			at.look.z = -6.2
		}
		at.pos.x += this.lean.x * 0.4 * f.lean
		at.pos.y += this.lean.y * 0.16 * f.lean
		at.fov = this.fov
		return at
	}
}

/** 俯視走位：不跟滑鼠，地面才點得準 */
export class FieldLayer extends CameraLayer {
	constructor() {
		super('field')
		this.place({ x: 0, y: 13.8, z: 16 }, { x: 0, y: 0, z: 0.5 }, 52)
	}
	step(f) {
		const to = f.field ? 1 : 0
		this.w = f.field && (f.sway < 0.5 || f.reduced) ? 1 : this.w + (to - this.w) * near(5, f.rdt)
		if (Math.abs(this.w - to) < 0.004) this.w = to
	}
	shot() {
		return this.at
	}
	get share() {
		return BossCine.smooth(0, 1, this.w)
	}
	/** 鏡頭拉好了，可以點地面 */
	get settled() {
		return this.w > 0.97
	}
}

/** 爬梯時靠過去看側影 */
export class ClimbLayer extends CameraLayer {
	constructor() {
		super('climb')
		this.place({ x: -0.3, y: 2.7, z: 10.9 }, { x: -3.2, y: 2.05, z: 6.9 }, 50)
	}
	step(f) {
		this.w = f.reduced ? 0 : this.w + ((f.climbing ? 1 : 0) - this.w) * near(6, f.rdt)
	}
	shot() {
		return this.at
	}
	get share() {
		return this.w > 0.002 ? BossCine.smooth(0, 1, this.w) : 0
	}
}

/** 選招：亮出選單時決定機位，選單開著就不換邊 */
export class MenuLayer extends CameraLayer {
	constructor() {
		super('menu')
		this.set = null
	}
	step(f) {
		const { open, home, foe, frameFor } = f.menu
		const key = home && [home.x + home.z, f.aspect, foe].join()
		if (open && home && (!this.set || this.set.key !== key)) {
			const fr = frameFor(home),
				shot = BossCine.menuCam(fr.into(home), f.aspect)
			this.set = fr.from([shot.pos]).camera(shot)
			this.set.dir *= fr.side || 1
			this.set.key = key
			this.set.y = home.y
		}
		if (!open && this.w < 0.02) this.set = null
		const to = open ? 1 : 0
		if (f.cut && open) this.w = 1
		else if (f.reduced) this.w = to
		else if (f.sway < 0.5) this.w = 0
		else this.w += (to - this.w) * near(5.5, f.rdt)
	}
	shot(f) {
		const { set } = this
		return this.place(set.pos, set.look, set.fov, f.lift + set.y)
	}
	get share() {
		return this.set ? this.w : 0
	}
	get leads() {
		return this.w > 0.3
	}
	/** 選單排在英雄的哪一側 */
	get dir() {
		return this.set ? this.set.dir : 1
	}
}
