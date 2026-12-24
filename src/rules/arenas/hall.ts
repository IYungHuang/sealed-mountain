// 第 5 層，山門內側的大廳。中間寬，兩側是柱廊；門在布倫背後，關著。柱子塌一側之後少一條繞路。
import type { ArenaDef } from '../bossdata.js'
import { type Deck, lay } from '../decks.js'
import type { Layout } from '../layout.js'

const NAVE: Deck = { id: 'nave', at: { x0: -4.6, x1: 4.6, z0: -5, z1: 9.4 } }
const WEST: Deck = { id: 'west', at: { x0: -8, x1: -4.6, z0: -5, z1: 5 } }
const EAST: Deck = { id: 'east', at: { x0: 4.6, x1: 8, z0: -5, z1: 5 } }
/** 矮哨台：一步就上得去，遠程站上面打得痛一點 */
const post = (id: string, x0: number, x1: number): Deck => ({
	id,
	name: '哨台',
	at: { x0, x1, z0: 5, z1: 8.4 },
	climb: 1,
	y: 0.7,
	ranged: 1.15,
})
const POSTS = [post('postL', -8, -4.6), post('postR', 4.6, 8)]

/** 柱子立在中廳與柱廊之間，每側三根 */
const COLUMNS = {
	west: [-3, 0.4, 3.8].map((z) => ({ x: -4.6, z })),
	east: [-3, 0.4, 3.8].map((z) => ({ x: 4.6, z })),
}
const MARKS = {
	/** 東側垮下來的石塊滾進中廳，變成新的掩體 */
	fall: [
		{ x: 3.2, z: 2.2 },
		{ x: 2.9, z: -1.8 },
	],
	/** 東側會垮的兩根；靠哨台那根還撐著 */
	east: COLUMNS.east.slice(0, 2),
	/** 他鎖門時砸的位置 */
	lock: [{ x: 0, z: 1 }],
}

export const HALL_LAYOUTS: readonly Layout[] = [
	{ id: 'whole', decks: [NAVE, WEST, EAST, ...POSTS], marks: MARKS },
	{
		id: 'fallen',
		// 東側柱廊被屋頂壓住，只剩靠哨台的一小段
		decks: [NAVE, WEST, { id: 'stub', at: { x0: 4.6, x1: 8, z0: 3.4, z1: 5 } }, ...POSTS],
		marks: MARKS,
	},
]

export const HALL: ArenaDef = {
	...lay(HALL_LAYOUTS[0].decks),
	start: [
		{ x: -0.7, z: 6 },
		{ x: 1, z: 6.4 },
		{ x: -2.3, z: 6.8 },
		{ x: 2.6, z: 6.8 },
	],
	props: [
		{ kind: 'pillar', count: 6, spots: [...COLUMNS.west, ...COLUMNS.east] },
		{ kind: 'boulder', count: 3, spots: [] },
	],
	marks: MARKS,
	layouts: HALL_LAYOUTS,
}
export const AT_HALL = { x: 0, z: -2.6 }
