// 12×12 一般戰場。只有資料：一處岔路、一塊高台。零件與直橋、卸貨場共用。
import type { ArenaDef } from '../bossdata.js'
import { type Deck, lay } from '../decks.js'

const HIGH: Deck = {
	id: 'high',
	name: '高台',
	at: { x0: 3.6, x1: 6, z0: 3.2, z1: 5.8 },
	ladders: [{ x: 3.6, z: 4.5 }],
	climb: 1,
	y: 1.5,
	ranged: 1.2,
}

const DECKS: readonly Deck[] = [
	{ id: 'south', at: { x0: -6, x1: 3.6, z0: 3, z1: 6 } },
	{ id: 'left', at: { x0: -6, x1: -1.2, z0: -3, z1: 3 } },
	{ id: 'right', at: { x0: 1.2, x1: 6, z0: -3, z1: 3 } },
	{ id: 'north', at: { x0: -6, x1: 6, z0: -6, z1: -3 } },
	HIGH,
]

export const FIELD: ArenaDef = {
	...lay(DECKS),
	start: [
		{ x: -0.6, z: 4.6 },
		{ x: 0.9, z: 4.8 },
		{ x: -1.9, z: 4.7 },
		{ x: 2.2, z: 4.6 },
	],
	props: [],
	flames: [
		{ x: -4.6, z: -4.8 },
		{ x: 4.6, z: -4.8 },
	],
}

export const AT_FIELD = {
	left: { x: -2.4, z: -4.5 },
	right: { x: 2.4, z: -4.5 },
}
