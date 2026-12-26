// 打到一半發生的事：條件成立先給一個預兆，下一回合才發生，讓人有一回合可以反應。
// 條件是 Cue 的子類別，可以用 All、Any 組合；結果是 arenaChanges.ts 那些元件。規則核心不認得任何一關的名字。
import { type Vec } from './arena.js'
import type { ArenaChange } from './arenaChanges.js'
import { holds, type Plot } from './outline.js'

/** 條件看得到的局勢，每回合敵人出完手之後問一次 */
export interface Plight {
	readonly turn: number
	/** level：站在第幾層樓高 */
	readonly heroes: readonly (Vec & {
		readonly hp: number
		readonly maxHp: number
		readonly level?: number
	})[]
	/** 這個敵人還剩幾成血；倒下是 0，還沒到是 null */
	foeLeft(id: string): number | null
	/** 場上還站著幾個敵人 */
	readonly standing: number
	/** 這一場是哪一種開場；只有一種的是空的 */
	readonly opening: string
	/** 用過這個機關 */
	used(device: string): boolean
	/** 場地現在是哪一個 Layout；沒有就是空的 */
	readonly layout: string
	/** 這件事幾回合前發生的；還沒發生是 null */
	since(event: string): number | null
	/** 0～1；每回合、每件事各一個 */
	readonly roll: number
}

export abstract class Cue {
	abstract met(scene: Plight): boolean
}
/** 到了第幾回合 */
export class FromTurn extends Cue {
	constructor(private readonly turn: number) {
		super()
	}
	met({ turn }: Plight): boolean {
		return turn >= this.turn
	}
}
/** 這個敵人的血低於幾成；0 是倒下了 */
export class FoeBelow extends Cue {
	constructor(
		private readonly id: string,
		private readonly share: number,
	) {
		super()
	}
	met(scene: Plight): boolean {
		const left = scene.foeLeft(this.id)
		return left !== null && left <= this.share
	}
}
/** 場上站著的敵人不超過幾個 */
export class FewLeft extends Cue {
	constructor(private readonly most: number) {
		super()
	}
	met({ standing }: Plight): boolean {
		return standing <= this.most
	}
}
/** 有人站進這塊地 */
export class Trodden extends Cue {
	constructor(private readonly where: readonly Plot[]) {
		super()
	}
	met({ heroes }: Plight): boolean {
		return heroes.some((h) => this.where.some((r) => holds(r, h)))
	}
}
/** 大家都躲在高處：站在這個高度以上的人到了幾成 */
export class Aloft extends Cue {
	constructor(
		private readonly level: number,
		private readonly share = 0.5,
	) {
		super()
	}
	met({ heroes }: Plight): boolean {
		const up = heroes.filter((h) => (h.level ?? 0) >= this.level).length
		return up > 0 && up >= heroes.length * this.share
	}
}
/** 有人的血低於幾成 */
export class HeroBelow extends Cue {
	constructor(private readonly share: number) {
		super()
	}
	met({ heroes }: Plight): boolean {
		return heroes.some((h) => h.hp < h.maxHp * this.share)
	}
}
export class DeviceUsed extends Cue {
	constructor(private readonly id: string) {
		super()
	}
	met(scene: Plight): boolean {
		return scene.used(this.id)
	}
}
/** 只在這幾種開場 */
export class Opened extends Cue {
	private readonly ids: readonly string[]
	constructor(...ids: string[]) {
		super()
		this.ids = ids
	}
	met({ opening }: Plight): boolean {
		return this.ids.includes(opening)
	}
}
/** 場地換成這個樣子之後 */
export class LaidOut extends Cue {
	constructor(private readonly layout: string) {
		super()
	}
	met({ layout }: Plight): boolean {
		return layout === this.layout
	}
}
/** 另一件事發生之後幾回合 */
export class After extends Cue {
	constructor(
		private readonly event: string,
		private readonly turns = 1,
	) {
		super()
	}
	met(scene: Plight): boolean {
		return (scene.since(this.event) ?? -1) >= this.turns
	}
}
/** 每回合有幾成的機會 */
export class Chance extends Cue {
	constructor(private readonly share: number) {
		super()
	}
	met({ roll }: Plight): boolean {
		return roll < this.share
	}
}
export class All extends Cue {
	private readonly cues: readonly Cue[]
	constructor(...cues: Cue[]) {
		super()
		this.cues = cues
	}
	met(scene: Plight): boolean {
		return this.cues.every((c) => c.met(scene))
	}
}
export class Any extends Cue {
	private readonly cues: readonly Cue[]
	constructor(...cues: Cue[]) {
		super()
		this.cues = cues
	}
	met(scene: Plight): boolean {
		return this.cues.some((c) => c.met(scene))
	}
}

/** 一件事，一場只發生一次 */
export interface StageEvent {
	readonly id: string
	readonly when: Cue
	/** 不成立就先等著：預兆不會消失，等得到為止 */
	readonly hold?: Cue
	readonly then: readonly ArenaChange[]
}
/** 事情走到哪裡：omen 是已經有預兆的那一回合，done 是發生的那一回合 */
export interface EventState {
	omen: number
	done?: number
}
export type EventLog = Record<string, EventState>

/** 這一回合之後的紀錄，以及現在要發生的事 */
export function advance(
	events: readonly StageEvent[],
	log: EventLog,
	sceneOf: (index: number) => Plight,
): { log: EventLog; due: readonly StageEvent[] } {
	const next = { ...log }
	const due = events.filter((e, i) => {
		const was = log[e.id]
		const scene = sceneOf(i)
		if (!was) {
			if (e.when.met(scene)) next[e.id] = { omen: scene.turn }
			return false
		}
		if (was.done !== undefined || (e.hold && !e.hold.met(scene))) return false
		next[e.id] = { ...was, done: scene.turn }
		return true
	})
	return { log: next, due }
}
/** 有預兆、還沒發生的 */
export const omensIn = (log: EventLog = {}): string[] =>
	Object.keys(log).filter((id) => log[id].done === undefined)
