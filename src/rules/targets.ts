// 元素送到哪裡。瞄著身體和丟在地上是兩種目標，各自回答：搆不搆得到、會變成什麼樣子。
// 預覽、AI 與正式結算都用同一個物件，所以看到的就是會發生的。
import { dist, onFloor, type Vec } from './arena.js'
import {
	type BossPlayerState,
	type BossRoomState,
	defOf,
	edgeGap,
	foeById,
	type FoeState,
	planCoat,
	planDouse,
	planPour,
	type PourPlan,
} from './battle.js'
import type { Element } from './surfaces.js'

export abstract class Target {
	/** 打在哪裡，畫面用 */
	abstract readonly at: Vec
	/** 瞄的是誰；丟在地上就沒有 */
	readonly foe: string | undefined = undefined
	abstract valid(): boolean
	/** 瞄的是哪個自己人 */
	readonly mate: string | undefined = undefined
	/** 離他多遠 */
	abstract gap(from: Vec): number
	abstract plan(by: string, element: Element): PourPlan
}

/** 對著敵人的身體：效果在牠身上，地上不留東西 */
export class Body extends Target {
	readonly at: Vec
	override readonly foe: string
	constructor(
		private readonly room: BossRoomState,
		private readonly who: FoeState,
	) {
		super()
		this.at = { x: who.x, z: who.z }
		this.foe = who.id
	}
	valid(): boolean {
		return this.who.hp > 0
	}
	gap(from: Vec): number {
		return edgeGap(this.room, this.who, from)
	}
	plan(_by: string, element: Element): PourPlan {
		return planDouse(this.room, [element], this.who)
	}
}

/** 對著自己人，也包括自己：替他滅火，或丟錯了讓他一身油 */
export class Comrade extends Target {
	readonly at: Vec
	override readonly mate: string
	constructor(
		private readonly room: BossRoomState,
		private readonly who: BossPlayerState,
	) {
		super()
		this.at = { x: who.x, z: who.z }
		this.mate = who.uid
	}
	valid(): boolean {
		return !this.who.downed
	}
	gap(from: Vec): number {
		return dist(from, this.who)
	}
	plan(_by: string, element: Element): PourPlan {
		return planDouse(this.room, [element], this.who)
	}
}

/** 丟在地上：只管站在上面的 */
export class Floor extends Target {
	constructor(
		private readonly room: BossRoomState,
		readonly at: Vec,
	) {
		super()
	}
	valid(): boolean {
		const { x, z } = this.at
		return Number.isFinite(x) && Number.isFinite(z) && onFloor(defOf(this.room).floor, this.at)
	}
	gap(from: Vec): number {
		return dist(from, this.at)
	}
	plan(by: string, element: Element): PourPlan {
		return planCoat(this.room, element, this.at) ?? planPour(this.room, by, element, this.at)
	}
}

/** 送來的輸入指的是哪裡。指名了不存在的敵人是 null，不會改丟到地上 */
export function targetOf(
	room: BossRoomState,
	input: { foe?: string; target?: string; x?: number; z?: number },
): Target | null {
	if (input.target !== undefined) {
		const mate = Object.hasOwn(room.players, input.target) && room.players[input.target]
		return mate ? new Comrade(room, mate) : null
	}
	if (input.foe === undefined) return new Floor(room, { x: Number(input.x), z: Number(input.z) })
	const foe = foeById(room, input.foe)
	return foe ? new Body(room, foe) : null
}
