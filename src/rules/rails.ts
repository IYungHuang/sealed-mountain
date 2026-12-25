// 軌道與車。車只沿著軌道跑：推的人站哪一邊，它就往另一邊衝，撞到擋路的才停。
// 我方推、敵人推、預覽與 AI 都問 roll()。
import type { Shape, Vec } from './arena.js'

/** 一段直的軌道，沿著 x 或 z */
export interface Rail {
	id: string
	from: Vec
	to: Vec
}
/** 軌道上會擋住車的東西 */
export interface Block extends Vec {
	r: number
	/** 撞到的是哪一個敵人；沒有就只是停下來 */
	foe?: string
}
export interface Roll {
	rail: string
	/** 停在哪裡 */
	to: Vec
	/** 一路輾過的範圍 */
	lane: Extract<Shape, { type: 'slab' }>
	/** 撞停在誰身上 */
	foe?: string
}

/** 車身半寬（公尺）：軌道旁邊這麼近都會被撞到 */
export const CART_HALF = 0.8
/** 跑不到這麼遠，等於沒推動 */
const LEAST = 0.8
const OFF = 0.3

/** 站在 pusher 推停在 at 的車會怎樣；不在軌道上、頂到底了、推不動都是 null */
export function roll(
	rails: readonly Rail[],
	at: Vec,
	pusher: Vec,
	blocks: readonly Block[],
): Roll | null {
	for (const rail of rails) {
		const len = Math.hypot(rail.to.x - rail.from.x, rail.to.z - rail.from.z)
		const ux = (rail.to.x - rail.from.x) / len
		const uz = (rail.to.z - rail.from.z) / len
		/** 沿著軌道多遠、離軌道多偏 */
		const on = (p: Vec) => ({
			along: (p.x - rail.from.x) * ux + (p.z - rail.from.z) * uz,
			off: Math.abs((p.x - rail.from.x) * uz - (p.z - rail.from.z) * ux),
		})
		const here = on(at)
		if (here.off > OFF || here.along < -OFF || here.along > len + OFF) continue
		const way = Math.sign(here.along - on(pusher).along) || 1
		let end = way > 0 ? len : 0
		let foe: string | undefined
		for (const b of blocks) {
			const { along, off } = on(b)
			if (off >= CART_HALF + b.r || (along - here.along) * way <= 0) continue
			const stop = along - way * (CART_HALF + b.r)
			if ((end - stop) * way <= 0) continue
			end = stop
			foe = b.foe
		}
		const run = (end - here.along) * way
		if (run < LEAST) return null
		const to = { x: rail.from.x + ux * end, z: rail.from.z + uz * end }
		const half = run / 2 + CART_HALF
		return {
			rail: rail.id,
			to,
			lane: {
				type: 'slab',
				x: (at.x + to.x) / 2,
				z: (at.z + to.z) / 2,
				hx: Math.abs(ux) * half + Math.abs(uz) * CART_HALF,
				hz: Math.abs(uz) * half + Math.abs(ux) * CART_HALF,
			},
			...(foe ? { foe } : {}),
		}
	}
	return null
}
