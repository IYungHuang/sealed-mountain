// 引信的介面。每一種只管自己怎麼畫，讀的都是 fuses.js 的同一條；沒有數字，也沒有說明文字。
import { STAGE_COLOR } from './temper.js'

export class FuseView {
	/** fuse：fuses.js 的一條引信，null 是沒有人在催 */
	draw(_fuse) {
		throw new Error('FuseView.draw 要由子類別實作')
	}
}
/** 交給樣式表：--burn 燒掉幾成、--fuse 顏色，加上 fused（有引信）與 brink（最後一段） */
export class CssFuse extends FuseView {
	constructor(el) {
		super()
		this.el = el
		this.key = ''
	}
	draw(fuse) {
		const on = !!fuse && fuse.k > 0,
			key = on ? fuse.k.toFixed(3) + fuse.stage : ''
		if (key === this.key) return
		this.key = key
		const { classList, style } = this.el
		classList.toggle('fused', on)
		classList.toggle('brink', on && fuse.stage === 3)
		if (!on) return
		style.setProperty('--burn', fuse.k.toFixed(3))
		style.setProperty('--fuse', STAGE_COLOR[fuse.stage])
	}
}
/** 選招環內側的一條弧，由下往上燒。mesh：fx 的 wick */
export class ArcFuse extends FuseView {
	constructor(mesh) {
		super()
		this.mesh = mesh
	}
	/** place：{ r, dir, span（弧度）, half（面片半寬 px）, fade } */
	draw(fuse, place) {
		const on = !!fuse && fuse.k > 0 && place.fade > 0.01,
			u = this.mesh.fx
		this.mesh.visible = on
		if (!on) return
		u.uCol.value.set(STAGE_COLOR[fuse.stage])
		u.uBurn.value = fuse.k
		u.uFade.value = place.fade
		u.uR.value = place.r
		u.uDir.value = place.dir
		u.uSpan.value = place.span
		u.uHalf.value = place.half
	}
}
