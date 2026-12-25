// 一隊人正在走的一段路。位置由各自的畫面先走，這裡檢查速度與能不能站；AI 隊友只跟在畫面上，不在這裡。
import type { GearId } from '../gear.js'
import type { Pack } from '../items.js'
import type { Area, Entry } from './area.js'
import { type Box, inBox, type Spot } from './ground.js'

/** 跑步一秒幾公尺 */
export const RUN = 4.6
/** 網路一頓一頓的，容許多走一點 */
const SLACK = 0.9
/** 最久算幾秒沒回報，免得停很久之後可以瞬移 */
const GAP = 1.5

export interface Stride extends Spot {
	turn: number
}
export type Collect = (uid: string, id: string, what: { gear?: GearId; items?: Pack }) => boolean

export class Walk {
	readonly people: Record<string, Stride & { at: number }> = {}
	/** 已經發生過的劇情 */
	readonly past: string[] = []
	over = false
	/** 停下來打的那一場；打完之前誰都不能走 */
	battle: { readonly trigger: string; readonly stage: string } | null = null
	private entry: Entry
	constructor(
		readonly area: Area,
		private readonly collect: Collect,
		/** 前面那一場做好了沒有；還沒有就走到底也不離開 */
		private readonly ready = true,
	) {
		this.entry = area.def.entry
	}
	/** 輸了前面那一場：在營火旁醒來。整段路已經走過一次，劇情與攔路的都不再來；這一段沒有營火是 false */
	wake(): boolean {
		const { camp } = this.area
		if (!camp) return false
		this.entry = camp
		for (const t of this.area.def.triggers)
			if (t.once && !this.past.includes(t.id)) this.past.push(t.id)
		return true
	}
	join(uid: string, now: number): void {
		if (Object.hasOwn(this.people, uid)) return
		const { spots, turn } = this.entry
		const { x, z } = spots[Object.keys(this.people).length % spots.length]
		this.people[uid] = { x, z, turn, at: now }
	}
	drop(uid: string): void {
		delete this.people[uid]
		// 剩下的人可能早就在出口等他
		for (const id of Object.keys(this.people)) this.step(id)
	}
	/** 打贏了：從停下來的地方繼續走 */
	resume(): void {
		if (!this.battle) return
		this.past.push(this.battle.trigger)
		this.battle = null
		// 停下來之前可能已經有人站在出口
		for (const uid of Object.keys(this.people)) this.step(uid)
	}
	/** 走到這裡；不合理就不算，回傳 false 讓那個人的畫面退回來 */
	move(uid: string, to: { x: unknown; z: unknown; turn: unknown }, now: number): boolean {
		const p = Object.hasOwn(this.people, uid) ? this.people[uid] : undefined
		const { x, z, turn } = to
		if (!p || this.battle || ![x, z, turn].every(Number.isFinite)) return false
		const next = { x: x as number, z: z as number }
		const far = Math.hypot(next.x - p.x, next.z - p.z),
			limit = RUN * Math.min(GAP, Math.max(0, now - p.at) / 1000) + SLACK
		if (far > limit || !this.area.clear(p, next, 0.2)) return false
		Object.assign(p, next, { turn, at: now })
		this.step(uid)
		return true
	}
	/** 伸手拿或坐下 */
	touch(uid: string, id: unknown): boolean {
		return this.fire(uid, id, 'touch')
	}
	private step(uid: string): void {
		for (const t of this.area.def.triggers) this.fire(uid, t.id, 'step')
	}
	private fire(uid: string, id: unknown, by: 'touch' | 'step'): boolean {
		const p = Object.hasOwn(this.people, uid) ? this.people[uid] : undefined,
			t = this.area.trigger(id)
		if (!p || !t || t.by !== by || this.over || this.battle || !t.reaches(p)) return false
		return t.fire(
			{
				collect: (who, what) => this.collect(who, `${this.area.id}/${t.id}`, what),
				happen: () => !this.past.includes(t.id) && !!this.past.push(t.id),
				gathered: (zone: Box) => Object.values(this.people).every((q) => inBox(zone, q)),
				leave: () => (this.over = this.ready),
				fight: (stage) => {
					if (this.past.includes(t.id)) return false
					this.battle = { trigger: t.id, stage }
					return true
				},
			},
			uid,
		)
	}
	/** 位置：很小的一包，每秒送好幾次 */
	where(): Record<string, [number, number, number]> {
		const r = (n: number) => Math.round(n * 100) / 100
		return Object.fromEntries(
			Object.entries(this.people).map(([uid, p]) => [uid, [r(p.x), r(p.z), r(p.turn)]]),
		)
	}
	view(): { area: string; past: string[]; people: Record<string, [number, number, number]> } {
		return { area: this.area.id, past: [...this.past], people: this.where() }
	}
}
