// 火門往外傳的熱：越往上走越燙。走路與戰鬥讀同一條曲線，只差原點在哪。
import { positionWorld } from 'three/tsl'

/** 從哪裡開始有感覺、到哪裡最燙（走路座標的 z） */
const FROM = -15
const FULL = -58
/** origin：這個場景的原點在走路座標的哪個 z */
export const heatAt = (origin = 0) =>
	positionWorld.z
		.add(origin)
		.sub(FROM)
		.div(FULL - FROM)
		.clamp(0, 1)
		.pow(1.25)
/** 同一條曲線，給 js 用 */
export const warmth = (z) => Math.max(0, Math.min(1, (z - FROM) / (FULL - FROM))) ** 1.25
