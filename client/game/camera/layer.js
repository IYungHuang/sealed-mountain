/** 一個機位：世界座標的位置、看向哪裡、視角與滾轉 */
export function newView() {
	return { pos: { x: 0, y: 0, z: 0 }, look: { x: 0, y: 0, z: 0 }, fov: 62, roll: 0 }
}
function slide(a, b, k) {
	a.x += (b.x - a.x) * k
	a.y += (b.y - a.y) * k
	a.z += (b.z - a.z) * k
}
/** 把 view 往 shot 移 k 成 */
export function toward(view, shot, k) {
	slide(view.pos, shot.pos, k)
	slide(view.look, shot.look, k)
	view.fov += (shot.fov - view.fov) * k
	view.roll += (shot.roll - view.roll) * k
}

/** 一層鏡頭：什麼時候作主、那時機位在哪。加一種鏡頭就加一個子類別 */
export class CameraLayer {
	constructor(id) {
		this.id = id
		/** 份量 0～1 */
		this.w = 0
		this.at = newView()
	}
	/** 每幀決定自己的份量。f 是這一幀的局面，見 client.js 的 step() */
	step(_f) {
		throw new Error(this.id + ' 沒有實作 step()')
	}
	/** 現在的機位；份量大於 0 才會問。view 是下面幾層疊好的結果 */
	shot(_f, _view) {
		throw new Error(this.id + ' 沒有實作 shot()')
	}
	/** 用固定的時間走到 to */
	glide(to, seconds, dt) {
		const step = dt / seconds
		this.w = to > this.w ? Math.min(to, this.w + step) : Math.max(to, this.w - step)
	}
	/** 疊在下面那幾層上的比例，要緩入緩出的就覆寫 */
	get share() {
		return this.w
	}
	/** 份量夠大，畫面算是它的 */
	get leads() {
		return this.w > 0.5
	}
	/** pos、look 可以是舞台座標，lift 是舞台的高度 */
	place(pos, look, fov, lift = 0, roll = 0) {
		const { at } = this
		at.pos.x = pos.x
		at.pos.y = pos.y + lift
		at.pos.z = pos.z
		at.look.x = look.x
		at.look.y = look.y + lift
		at.look.z = look.z
		at.fov = fov
		at.roll = roll
		return at
	}
}
