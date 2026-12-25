// 一個階段的場地狀態。新階段＝多一份資料。啟用的地塊組合就是當下能走的地面。
import type { Vec } from './arena.js'
import type { ArenaDef, Marks } from './bossdata.js'
import type { Deck } from './decks.js'
import { lay } from './decks.js'
import type { SpringSpot } from './springs.js'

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
	springs?: readonly SpringSpot[]
	marks?: Marks
	drops?: ArenaDef['drops']
	moorings?: ArenaDef['moorings']
	gale?: ArenaDef['gale']
	devices?: readonly DeviceSpot[]
}

export const layoutsOf = (def: ArenaDef): readonly Layout[] => def.layouts ?? []

export const layoutOf = (def: ArenaDef, id: string): Layout | undefined =>
	layoutsOf(def).find((l) => l.id === id)

/** 把一份 Layout 鋪成規則用的地面與區域 */
export type Laid = Pick<
	ArenaDef,
	'floor' | 'zones' | 'flames' | 'marks' | 'springs' | 'devices' | 'drops' | 'moorings' | 'gale'
>
export function groundOf(layout: Layout): Laid {
	const { flames, marks, springs, devices, drops, moorings, gale } = layout
	return {
		...lay(layout.decks),
		// 沒寫的沿用場地原本的，不會被蓋成空的
		...(flames ? { flames } : {}),
		...(marks ? { marks } : {}),
		...(springs ? { springs } : {}),
		...(devices ? { devices } : {}),
		...(drops ? { drops } : {}),
		...(moorings ? { moorings } : {}),
		...(gale ? { gale } : {}),
	}
}
