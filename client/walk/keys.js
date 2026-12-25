// 走路的輸入：WASD／方向鍵、拖曳轉視角、手把。只回報現在按著什麼，要做什麼由別人決定
const DRAG = 0.0042
const HELD = {
	KeyW: [0, 1],
	ArrowUp: [0, 1],
	KeyS: [0, -1],
	ArrowDown: [0, -1],
	KeyA: [-1, 0],
	ArrowLeft: [-1, 0],
	KeyD: [1, 0],
	ArrowRight: [1, 0],
}
const DEAD = 0.18
const stick = (v = 0) => (Math.abs(v) < DEAD ? 0 : v)

export class Keys {
	down = new Set()
	drag = { x: 0, y: 0 }
	calls = {}
	constructor(el) {
		addEventListener('keydown', (e) => {
			if (e.repeat || e.metaKey || e.ctrlKey) return
			this.down.add(e.code)
			if (e.code in HELD && !e.target.closest?.('button')) e.preventDefault()
			this.calls[e.code]?.()
		})
		addEventListener('keyup', (e) => this.down.delete(e.code))
		// 切到別的視窗時放開全部，回來才不會自己往前走
		addEventListener('blur', () => this.down.clear())
		el.addEventListener('pointerdown', (e) => {
			if (e.target.closest('button, #walk-kit')) return
			this.hold = e.pointerId
			el.setPointerCapture(e.pointerId)
		})
		el.addEventListener('pointermove', (e) => {
			if (this.hold !== e.pointerId) return
			this.drag.x += e.movementX * DRAG
			this.drag.y += e.movementY * DRAG
		})
		for (const type of ['pointerup', 'pointercancel'])
			el.addEventListener(type, () => (this.hold = null))
		el.addEventListener('contextmenu', (e) => e.preventDefault())
	}
	on(code, fn) {
		this.calls[code] = fn
	}
	get pad() {
		return navigator.getGamepads?.().find((p) => p?.connected && p.mapping === 'standard')
	}
	/** { x: 右, y: 前, run } */
	move() {
		let x = 0,
			y = 0
		for (const code of this.down)
			if (HELD[code]) {
				x += HELD[code][0]
				y += HELD[code][1]
			}
		const long = Math.hypot(x, y)
		if (long > 1) [x, y] = [x / long, y / long]
		const { pad } = this
		if (pad && !long) [x, y] = [stick(pad.axes[0]), -stick(pad.axes[1])]
		return {
			x,
			y,
			run: this.down.has('ShiftLeft') || this.down.has('ShiftRight') || !!pad?.buttons[7]?.pressed,
		}
	}
	/** 這一格轉了多少視角 */
	look(dt) {
		const out = { ...this.drag }
		this.drag = { x: 0, y: 0 }
		const { pad } = this
		if (pad) {
			out.x += stick(pad.axes[2]) * dt * 2.6
			out.y += stick(pad.axes[3]) * dt * 1.6
			const a = pad.buttons[0].pressed
			if (a && !this.wasA) this.calls.KeyE?.()
			this.wasA = a
		}
		return out
	}
}
