// 走路的地圖：幾塊地拼起來。每一塊只回答「站得上來嗎」「這裡多高」，伺服器檢查、腳踩的高度與鏡頭碰撞共用。
export interface Spot {
	readonly x: number
	readonly z: number
}
export interface Box {
	readonly x0: number
	readonly x1: number
	readonly z0: number
	readonly z1: number
}
export const inBox = (b: Box, p: Spot, room = 0): boolean =>
	p.x >= b.x0 + room && p.x <= b.x1 - room && p.z >= b.z0 + room && p.z <= b.z1 - room

export abstract class Ground {
	constructor(readonly box: Box) {}
	holds(p: Spot, room = 0): boolean {
		return inBox(this.box, p, room)
	}
	abstract height(p: Spot): number
}
export class Flat extends Ground {
	constructor(
		box: Box,
		private readonly y: number,
	) {
		super(box)
	}
	height(): number {
		return this.y
	}
}
/** 斜的：沿一個軸從 from 升到 to（座標小的那頭是 from） */
export class Slope extends Ground {
	constructor(
		box: Box,
		private readonly axis: 'x' | 'z',
		private readonly from: number,
		private readonly to: number,
	) {
		super(box)
	}
	protected share(p: Spot): number {
		const { x0, x1, z0, z1 } = this.box
		const k = this.axis === 'x' ? (p.x - x0) / (x1 - x0) : (p.z - z0) / (z1 - z0)
		return Math.max(0, Math.min(1, k))
	}
	height(p: Spot): number {
		return this.from + (this.to - this.from) * this.share(p)
	}
}
