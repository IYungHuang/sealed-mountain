// 一段用走的地方：地、擋路的東西、從哪裡進來、走到哪裡會發生什麼。全部是資料。
import { type Box, type Ground, inBox, type Spot } from './ground.js'
import type { Rest, Trigger } from './trigger.js'

/** 人佔多寬（公尺，半徑） */
export const GIRTH = 0.38

/** 一隊人從哪裡開始：四個位子站哪、朝哪 */
export interface Entry {
	readonly spots: readonly Spot[]
	readonly turn: number
}

export interface AreaDef {
	readonly id: string
	readonly name: string
	/** 走完接到哪一場 */
	readonly leads: string
	readonly grounds: readonly Ground[]
	/** 腳踩不到、但鏡頭可以越過去的空處（井、崖邊） */
	readonly vistas?: readonly Box[]
	/** 桌子、爐子這些繞著走的 */
	readonly solids: readonly Box[]
	readonly entry: Entry
	readonly triggers: readonly Trigger[]
}

export class Area {
	constructor(readonly def: AreaDef) {}
	get id(): string {
		return this.def.id
	}
	/** 腳下那一塊；重疊的地方取高的 */
	private under(p: Spot): Ground | null {
		let best: Ground | null = null
		for (const g of this.def.grounds)
			if (g.holds(p) && (!best || g.height(p) > best.height(p))) best = g
		return best
	}
	height(p: Spot): number {
		return this.under(p)?.height(p) ?? 0
	}
	/** 鏡頭放得下：四周都在地面或空處上方；桌子這種矮的不算擋 */
	open(p: Spot, girth: number): boolean {
		return this.around(
			p,
			girth,
			(q) => !!this.under(q) || !!this.def.vistas?.some((b) => inBox(b, q)),
		)
	}
	private around(p: Spot, girth: number, ok: (q: Spot) => boolean): boolean {
		for (const [dx, dz] of [
			[0, 0],
			[girth, 0],
			[-girth, 0],
			[0, girth],
			[0, -girth],
		])
			if (!ok({ x: p.x + dx, z: p.z + dz })) return false
		return true
	}
	/** 站得住：身體四周都踩在地上，也沒有卡進東西裡 */
	stands(p: Spot, girth = GIRTH): boolean {
		return (
			this.around(p, girth, (q) => !!this.under(q)) &&
			!this.def.solids.some((b) => inBox(b, p, -girth))
		)
	}
	/** 從 a 直直走到 b 走得通嗎 */
	clear(a: Spot, b: Spot, girth = GIRTH): boolean {
		const n = Math.max(1, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.25))
		for (let i = 1; i <= n; i++) {
			const k = i / n
			if (!this.stands({ x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }, girth)) return false
		}
		return true
	}
	/** 想走到 to：走不過去就沿著牆滑，滑不動就停在原地 */
	slide(from: Spot, to: Spot): Spot {
		if (this.clear(from, to)) return to
		const along = [
			{ x: to.x, z: from.z },
			{ x: from.x, z: to.z },
		]
		return along.find((p) => (p.x !== from.x || p.z !== from.z) && this.clear(from, p)) ?? from
	}
	/** 倒下之後在哪裡醒來；離前面那一場最近的那一處，這一段沒有就是 null */
	get camp(): Entry | null {
		const wakes = this.def.triggers.flatMap((t) => (t as Rest).wake ?? [])
		return wakes[wakes.length - 1] ?? null
	}
	trigger(id: unknown): Trigger | undefined {
		return this.def.triggers.find((t) => t.id === id)
	}
}
