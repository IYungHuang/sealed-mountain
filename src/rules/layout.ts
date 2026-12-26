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
	/** 傷害是對方滿血的幾成 */
	share?: number
	/** 割的是哪一條弦 */
	string?: string
	/** 拉的是哪一個陷阱 */
	trap?: string
	/** 載人的：另一頭在哪 */
	to?: Vec
	/** 砸下去時潑出什麼；沒寫是油 */
	spill?: 'oil' | 'fire' | 'water'
	/** false：砸完不留下擋路的東西 */
	leaves?: false
	/** 靠哪一個動力，見 power.ts */
	power?: string
	/** 動力停著的時候改成這樣用 */
	idle?: Partial<Pick<DeviceSpot, 'kind' | 'cost' | 'uses' | 'reach'>>
}

/** 一盞燈：照得到的範圍裡看得出誰有影子 */
export interface Lamp extends Vec {
	r: number
	/** 會被提著走的才有：畫面靠它認出是同一盞 */
	id?: string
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
	traps?: ArenaDef['traps']
	lamps?: readonly Lamp[]
	powers?: ArenaDef['powers']
}

export const layoutsOf = (def: ArenaDef): readonly Layout[] => def.layouts ?? []

export const layoutOf = (def: ArenaDef, id: string): Layout | undefined =>
	layoutsOf(def).find((l) => l.id === id)

/** 把一份 Layout 鋪成規則用的地面與區域 */
export type Laid = Pick<
	ArenaDef,
	| 'floor'
	| 'zones'
	| 'flames'
	| 'marks'
	| 'springs'
	| 'devices'
	| 'drops'
	| 'moorings'
	| 'gale'
	| 'lamps'
	| 'traps'
	| 'powers'
>
export function groundOf(layout: Layout): Laid {
	const { flames, marks, springs, devices, drops, moorings, gale, lamps, traps, powers } = layout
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
		...(lamps ? { lamps } : {}),
		...(traps ? { traps } : {}),
		...(powers ? { powers } : {}),
	}
}
