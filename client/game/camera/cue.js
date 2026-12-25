// 階段變化與機關回報哪裡、多大、哪一類。構圖由 CueShot 算，新場地不必手寫鏡頭。
import { CameraLayer } from './layer.js'
import { space } from './space.js'

export class ChangeCue {
	constructor(cue) {
		this.at = cue.at
		this.r = cue.r
		this.kind = cue.kind
		/** 從哪裡看；沒給就自己在旁邊找 */
		this.from = cue.from || null
		/** 看多久；沒給就照種類 */
		this.ms = cue.ms || 0
	}
}

const HOLD = { reshape: 2200, device: 2400 }

export class CueShot {
	frame(cue, ctx) {
		const view = ctx.view
		if (ctx.reduced || (cue.kind === 'device' && !ctx.operator))
			return { ms: 0, pos: view.pos, look: view.look, fov: view.fov, roll: view.roll || 0 }
		const r = Math.max(1.2, cue.r)
		let pos = { x: cue.at.x + r * 1.6, y: 3.2 + r, z: cue.at.z + r * 2.2 }
		if (cue.from) Object.assign(pos, cue.from)
		else if (!space().free(pos, 0.4)) {
			pos.x = cue.at.x - r * 1.6
			pos.z = cue.at.z + r * 2.2
		}
		// 自己找的位置不能跑進岩壁裡
		if (!cue.from) pos = space().keep(pos)
		return {
			ms: cue.ms || Math.min(2500, HOLD[cue.kind] || 2000),
			pos,
			look: { x: cue.at.x, y: cue.at.y ?? 0.5, z: cue.at.z },
			fov: 48,
			roll: 0,
		}
	}
}

/** 事件鏡頭：有 cue 才作主。直橋沒有事件，份量一直是 0 */
export class CueLayer extends CameraLayer {
	constructor() {
		super('cue')
		this.cue = null
		this.shotNow = null
		this.until = 0
	}
	/** 換幕時正在拍誰：擋在鏡頭跟他之間的都要讓開。拍機關與地形時，擋著的可能就是主角，不算 */
	get subject() {
		return this.w && this.cue.kind === 'act' ? this.cue.at : null
	}
	play(cue, ctx, now) {
		this.cue = cue
		this.shotNow = new CueShot().frame(cue, ctx)
		this.until = now + this.shotNow.ms
		this.w = this.shotNow.ms > 0 ? 1 : 0
	}
	step(f) {
		if (!this.shotNow || f.reduced || (f.now ?? 0) >= this.until) this.w = 0
	}
	shot() {
		const s = this.shotNow
		return this.place(s.pos, s.look, s.fov, 0, s.roll)
	}
}
