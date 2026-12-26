// 走得過去的上下方式：石階、斜坡、倒下的柱子……兩端各在一層，中間那段是斜的，不能停人。
// 尋路、攀爬與畫面只認得 Link；新的一種＝新的子類別加上登記。垂直的梯子兩端是同一點，寫在 Deck.ladders。
// 要動手操作才會動的（吊籃、礦車）不在這裡，見 devices.ts 的 Carrier。
import type { Vec } from './arena.js'

/** 場地資料裡的寫法。房間會送到前端，所以只存資料 */
export interface LinkSpec {
	id: string
	kind: 'stairs' | 'ramp'
	/** 下面那一頭，與上面那一頭；沿著 x 或 z。上面那一頭在平台的邊上 */
	foot: Vec
	head: Vec
	/** 半寬（公尺） */
	half: number
}
type Box = { x0: number; x1: number; z0: number; z1: number }

export abstract class Link {
	constructor(readonly spec: LinkSpec) {}
	/** 佔掉的地：底下是實心的，誰都不能停、也不能橫穿 */
	footprint(): Box {
		const { foot, head, half } = this.spec
		const [px, pz] = foot.x === head.x ? [half, 0] : [0, half]
		return {
			x0: Math.min(foot.x, head.x) - px,
			x1: Math.max(foot.x, head.x) + px,
			z0: Math.min(foot.z, head.z) - pz,
			z1: Math.max(foot.z, head.z) + pz,
		}
	}
	/** 走到 k（0 在下、1 在上）時，腳踩在兩層之間的幾成高 */
	abstract rise(k: number): number
}
/** 一階一階：腳踩在階面上 */
class Stairs extends Link {
	static readonly STEPS = 6
	rise(k: number): number {
		return Math.min(1, Math.ceil(k * Stairs.STEPS - 1e-6) / Stairs.STEPS)
	}
}
/** 斜的一整片：推車的坡道、倒下的柱子 */
class Ramp extends Link {
	rise(k: number): number {
		return k
	}
}
const KINDS: Record<LinkSpec['kind'], new (spec: LinkSpec) => Link> = {
	stairs: Stairs,
	ramp: Ramp,
}
export const linkOf = (spec: LinkSpec): Link => new KINDS[spec.kind](spec)
