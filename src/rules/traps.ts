// 場地自己會動的陷阱，不分敵我。何時發動、打到哪、什麼擋得住都在這裡；預告、AI 與結算問同一份。
// 新的一種＝新的子類別加上登記，規則核心只認得 Trap。
import { coverFor, inShape, type Shape, type Vec } from './arena.js'
import type { PropState } from './props.js'

/** 場地資料裡的寫法。房間會送到前端，所以只存資料，行為在下面的類別 */
export interface TrapSpec {
	id: string
	kind: 'volley'
	/** 從牆上的哪一點射向哪一點；沿著 x 或 z */
	from: Vec
	to: Vec
	/** 多寬的一半（公尺） */
	half: number
	/** 打在人身上多痛 */
	dmg: number
	/** 打在敵人身上是滿血的幾成 */
	share: number
	/** 節拍：每 every 回合輪一次，輪到第 on 個回合（從 1 起）發動 */
	every: number
	on: number
	/** 沿著第幾層射；沒寫是地面 */
	level?: number
	/** 靠哪一個動力上弦；它停著就不射，節拍照數。見 power.ts */
	power?: string
}
/** 被打的東西站在哪、在第幾層 */
export interface Mark extends Vec {
	level: number
}

export abstract class Trap {
	constructor(readonly spec: TrapSpec) {}
	get id(): string {
		return this.spec.id
	}
	/** 這一回合敵人都出完手之後會不會發動 */
	armed(turn: number): boolean {
		const { every, on } = this.spec
		return (turn - 1) % every === on - 1
	}
	/** 再過幾回合發動；0 是這回合 */
	wait(turn: number): number {
		const { every, on } = this.spec
		return (((on - turn) % every) + every) % every
	}
	/** 打得到的範圍：畫面照這個畫 */
	abstract shape(): Shape
	/** 站在這裡會不會中 */
	abstract strikes(at: Mark, props: readonly PropState[]): boolean
}

/** 牆上的一排弩：沿著自己那一層平射，躲在擋得住刀的東西後面，或站在別層就沒事 */
class Volley extends Trap {
	shape(): Extract<Shape, { type: 'slab' }> {
		const { from, to, half } = this.spec
		const wide = from.x === to.x
		return {
			type: 'slab',
			x: (from.x + to.x) / 2,
			z: (from.z + to.z) / 2,
			hx: wide ? half : Math.abs(to.x - from.x) / 2,
			hz: wide ? Math.abs(to.z - from.z) / 2 : half,
		}
	}
	strikes(at: Mark, props: readonly PropState[]): boolean {
		if (at.level !== (this.spec.level ?? 0) || !inShape(this.shape(), at, at)) return false
		const { from, to } = this.spec
		// 箭是平行的：正對著他的那一個箭孔
		const slot = from.x === to.x ? { x: at.x, z: from.z } : { x: from.x, z: at.z }
		return coverFor(props, slot, at) < 0
	}
}

const KINDS: Record<TrapSpec['kind'], new (spec: TrapSpec) => Trap> = { volley: Volley }
export const trapOf = (spec: TrapSpec): Trap => new KINDS[spec.kind](spec)
