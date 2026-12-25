// 第 23 層，卸貨場。兩條軌道從坑口通到火門底下，兩台礦車停在不同的一頭。
// 西邊那台靠近隊伍，東邊那台靠近石衛：先推的先贏一步。
import type { ArenaDef } from '../bossdata.js'
import { type Deck, lay } from '../decks.js'
import type { Rail } from '../rails.js'

/** 卸貨場在 walk/areas/haulway.ts 裡的中心：走路與戰鬥是同一間 */
export const FREIGHT_AT = { x: 0, z: -18.4, y: 2 } as const
/** 卸貨台：整箱整箱的東西堆在上面，還沒有人來搬 */
const DOCK: Deck = {
	id: 'dock',
	name: '卸貨台',
	at: { x0: 4.5, x1: 7, z0: -1.4, z1: 3 },
	ladders: [{ x: 4.5, z: 0.8 }],
	climb: 1,
	y: 1.2,
	ranged: 1.15,
}
const DECKS: readonly Deck[] = [
	{ id: 'yard', at: { x0: -7, x1: 4.5, z0: -6.4, z1: 6.4 } },
	{ id: 'north', at: { x0: 4.5, x1: 7, z0: -6.4, z1: -1.4 } },
	{ id: 'south', at: { x0: 4.5, x1: 7, z0: 3, z1: 6.4 } },
	DOCK,
]
const track = (id: string, x: number): Rail => ({
	id,
	from: { x, z: -5.4 },
	to: { x, z: 5.4 },
})
export const FREIGHT_RAILS = { west: track('west', -3.2), east: track('east', 1.8) } as const

export const FREIGHT: ArenaDef = {
	...lay(DECKS),
	start: [
		{ x: -0.7, z: 4.6 },
		{ x: -1.7, z: 5.5 },
		{ x: 0.3, z: 5.4 },
		{ x: 3.4, z: 5 },
	],
	props: [
		{
			kind: 'cart',
			count: 2,
			spots: [
				{ x: FREIGHT_RAILS.west.from.x, z: 2.6 },
				{ x: FREIGHT_RAILS.east.from.x, z: -2.8 },
			],
		},
		{ kind: 'barrel', count: 1, spots: [{ x: -5.6, z: -1.2 }] },
		{ kind: 'rack', count: 1, spots: [{ x: -0.7, z: 0.6 }] },
	],
	flames: [
		{ x: -6, z: 4.6 },
		{ x: 4, z: -5.6 },
	],
	rails: Object.values(FREIGHT_RAILS),
}

export const AT_FREIGHT = {
	left: { x: -2.6, z: -3.6 },
	right: { x: 1.9, z: -4.9 },
	third: { x: -0.4, z: -5.4 },
}
