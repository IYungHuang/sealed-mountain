// 敵人出招時怎麼換位置。招式的效果帶著一種 Travel，核心問它落在哪，畫面問它怎麼動；新的走法＝新的子類別。
import type { Shape, Vec } from './arena.js'

/** 走法能問規則核心的事 */
export interface TravelContext {
	readonly from: Vec
	readonly shapes: readonly Shape[]
	/** 跳到這裡會落在哪 */
	landing(at: Vec): Vec
	/** 朝這個角度直衝，最多 far 公尺：停在哪、撞上第幾個東西（沒撞上是 -1） */
	dash(angle: number, far: number): Arrival
}
export interface Arrival {
	at: Vec
	/** 撞上立著的東西：第幾個；-1 是沒撞上 */
	prop: number
}

export abstract class Travel {
	/** 離地跳過去，還是貼著地跑 */
	abstract readonly airborne: boolean
	/** 這一招打的不是這種範圍就不動，回傳 null */
	abstract arrive(ctx: TravelContext): Arrival | null
}
/** 躍到圓形範圍上 */
export class Leap extends Travel {
	readonly airborne = true
	arrive({ shapes, landing }: TravelContext): Arrival | null {
		const s = shapes.find((q) => q.type === 'disc')
		return s?.type === 'disc' ? { at: landing(s), prop: -1 } : null
	}
}
/** 沿著直條衝到底，撞到東西才停 */
export class Dash extends Travel {
	readonly airborne = false
	arrive({ shapes, dash }: TravelContext): Arrival | null {
		const s = shapes.find((q) => q.type === 'beam')
		return s?.type === 'beam' ? dash(s.angle, s.far ?? 40) : null
	}
}
