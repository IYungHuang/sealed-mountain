// 拿法：同一副動作檔，換一種武器就換一種手的擺法。弓、槍各是一層，照身上那把武器挑一層來解。
// 新增一種武器＝多一個 HandlingLayer 子類別，加上外觀資料裡的 handling 名字；動作檔與鏡頭都不用動。
import type { AimGate } from './aim.js'
import { type BoneLike, type PoseContext, PoseLayer } from './layer.js'

export abstract class HandlingLayer extends PoseLayer implements AimGate {
	/** 武器指著目標的程度：瞄準與手腕那兩層照它讓位 */
	abstract weight(): number
	/** 拿起、放下這種武器的那一刻；要藏什麼、露什麼在這裡做 */
	take(_on: boolean): void {}

	protected constructor(root: any, bones: readonly BoneLike[]) {
		super(root, bones)
	}
}

/** 照目前的武器轉給對的那一層 */
export class Handlings implements AimGate {
	private on: HandlingLayer

	/** first：預設的拿法；now：現在手上的武器要哪一種，不認得就用預設 */
	constructor(
		private readonly kinds: Readonly<Record<string, HandlingLayer>>,
		private readonly first: string,
		private readonly now: () => string | null | undefined,
	) {
		this.on = kinds[first]
		for (const k in kinds) kinds[k].take(k === first)
	}
	private pick(): HandlingLayer {
		return this.kinds[this.now() ?? this.first] ?? this.kinds[this.first]
	}
	/** 上一幀是誰改的就由誰還原，還原完才換手 */
	restore(): void {
		this.on.restore()
		const next = this.pick()
		if (next === this.on) return
		this.on.take(false)
		this.on = next
		next.take(true)
	}
	step(ctx: PoseContext): void {
		this.on.step(ctx)
	}
	weight(): number {
		return this.on.weight()
	}
}
