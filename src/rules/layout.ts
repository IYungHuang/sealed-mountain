// 一個階段的場地狀態。新階段＝多一份資料。啟用的地塊組合就是當下能走的地面。
import type { Vec } from './arena.js'
import type { ArenaDef, Marks } from './bossdata.js'
import type { Deck } from './decks.js'
import { lay } from './decks.js'

export interface DeviceSpot {
	id: string
	kind: string
	at: Vec
	reach: number
	cost: number
	uses: number
	hit?: { x: number; z: number; r: number }
	dmg?: number
	leftover?: number
}

export interface Layout {
	id: string
	decks: readonly Deck[]
	flames?: readonly Vec[]
	marks?: Marks
	devices?: readonly DeviceSpot[]
}

export const layoutsOf = (def: ArenaDef): readonly Layout[] => def.layouts ?? []

export const layoutOf = (def: ArenaDef, id: string): Layout | undefined =>
	layoutsOf(def).find((l) => l.id === id)

/** 把一份 Layout 鋪成規則用的地面與區域 */
export function groundOf(layout: Layout): Pick<ArenaDef, 'floor' | 'zones' | 'flames' | 'marks'> {
	return { ...lay(layout.decks), flames: layout.flames, marks: layout.marks }
}
