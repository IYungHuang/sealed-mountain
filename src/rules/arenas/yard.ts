// 赫蘭的卸貨場。三個階段各一份 Layout。直橋仍是 GATE。
import type { ArenaDef } from '../bossdata.js'
import { type Deck, lay } from '../decks.js'
import type { DeviceSpot, Layout } from '../layout.js'

const WALK: Deck = {
	id: 'walk',
	name: '木棧道',
	at: { x0: -8, x1: -5.4, z0: 3, z1: 7 },
	ladders: [
		{ x: -5.4, z: 3.4 },
		{ x: -5.4, z: 6.6 },
	],
	climb: 1,
	y: 1.5,
	ranged: 1.2,
}

const DOCK: Deck = {
	id: 'dock',
	name: '卸貨台',
	at: { x0: 5.4, x1: 8, z0: 3.5, z1: 7.5 },
	y: 0.45,
	out: 0.85,
	cover: 2,
}

const OPEN_DECKS: readonly Deck[] = [
	{ id: 'gatefront', at: { x0: -5.4, x1: 5.4, z0: -4.5, z1: -2 } },
	{ id: 'front', at: { x0: -7, x1: 7, z0: -2, z1: 3 } },
	{ id: 'winch', at: { x0: 7, x1: 8.2, z0: -0.2, z1: 1.4 } },
	{ id: 'mid', at: { x0: -5.4, x1: 5.4, z0: 3, z1: 9 } },
	{ id: 'back', at: { x0: -5.4, x1: 5.4, z0: 9, z1: 12 } },
	WALK,
	DOCK,
	{ id: 'entry', name: '入口', at: { x0: -5.4, x1: 5.4, z0: 12, z1: 13.2 }, y: 1.2, climb: 1 },
]

/** 第二階段：木板斷掉，中間不能走，左右各留 3 公尺 */
const CRACK_DECKS: readonly Deck[] = [
	{ id: 'gatefront', at: { x0: -5.4, x1: 5.4, z0: -4.5, z1: -2 } },
	{ id: 'front', at: { x0: -7, x1: 7, z0: -2, z1: 3 } },
	{ id: 'winch', at: { x0: 7, x1: 8.2, z0: -0.2, z1: 1.4 } },
	{ id: 'lip', at: { x0: -5.4, x1: 5.4, z0: 3, z1: 3.2 } },
	{ id: 'laneL', at: { x0: -5.4, x1: -2.4, z0: 3.2, z1: 5 } },
	{ id: 'laneR', at: { x0: 2.4, x1: 5.4, z0: 3.2, z1: 5 } },
	{ id: 'tail', at: { x0: -5.4, x1: 5.4, z0: 5, z1: 9 } },
	{ id: 'back', at: { x0: -5.4, x1: 5.4, z0: 9, z1: 12 } },
	WALK,
	DOCK,
	{ id: 'entry', name: '入口', at: { x0: -5.4, x1: 5.4, z0: 12, z1: 13.2 }, y: 1.2, climb: 1 },
]

/** 第三階段：棧道塌成平路，卸貨台掩護失效 */
const FALL_DECKS: readonly Deck[] = [
	...CRACK_DECKS.filter((d) => d.id !== 'walk' && d.id !== 'dock'),
	{ id: 'walk', name: '木棧道', at: { x0: -8, x1: -5.4, z0: 3, z1: 7 } },
	{ id: 'dock', name: '卸貨台', at: { x0: 5.4, x1: 8, z0: 3.5, z1: 7.5 }, y: 0.45, out: 0.85 },
]

const RACKS = [
	{ x: 0, z: 1.6 },
	{ x: 0.1, z: 7.6 },
	{ x: -1.9, z: 3.4 },
	{ x: 2, z: 4.6 },
]
const BARRELS = [
	{ x: 3.5, z: 6 },
	{ x: -2.7, z: 3.2 },
]

export const HOIST: DeviceSpot = {
	id: 'hoist',
	kind: 'dropLoad',
	at: { x: 7.6, z: 0.6 },
	reach: 1.2,
	cost: 2,
	uses: 1,
	hit: { x: 1.8, z: -1.2, r: 1.8 },
	dmg: 60,
	leftover: 0.8,
}

const MARKS = {
	front: [{ x: 0, z: -1 }],
	behind: [{ x: 0, z: 3.4 }],
	rain: [
		{ x: -1.7, z: 1.6 },
		{ x: 1.7, z: 1.6 },
	],
	racks: RACKS,
	barrels: BARRELS,
	rocks: [{ x: 1.6, z: 1.4 }],
	racksLate: [...RACKS].reverse(),
	rocksLate: [
		{ x: 2.4, z: 5.4 },
		{ x: -1.6, z: 1.6 },
	],
	vents: [
		{ x: -2, z: -1 },
		{ x: 2, z: -1 },
	],
	crack: [{ x: 0, z: 4.1 }],
}

const FLAMES = [
	{ x: -4.2, z: -3.2 },
	{ x: 4.2, z: -3.2 },
]

export const YARD_LAYOUTS: readonly Layout[] = [
	{ id: 'open', decks: OPEN_DECKS, flames: FLAMES, marks: MARKS, devices: [HOIST] },
	{
		id: 'crack',
		decks: CRACK_DECKS,
		flames: [...FLAMES, { x: 0, z: 4.1 }],
		marks: { ...MARKS, behind: [{ x: 0, z: 5.2 }] },
		devices: [HOIST],
	},
	{
		id: 'fall',
		decks: FALL_DECKS,
		flames: [...FLAMES, { x: 0, z: 4.1 }],
		marks: { ...MARKS, behind: [{ x: 0, z: 5.2 }] },
		devices: [HOIST],
	},
]

export const YARD: ArenaDef = {
	...lay(OPEN_DECKS),
	start: [
		{ x: -0.6, z: 7.2 },
		{ x: 0.9, z: 7.6 },
		{ x: -1.9, z: 7.4 },
		{ x: 2.8, z: 7.4 },
	],
	props: [
		{
			kind: 'pillar',
			count: 3,
			spots: [
				{ x: -2, z: 1 },
				{ x: 3, z: 1.2 },
				{ x: -1.3, z: 5.6 },
				{ x: 1.7, z: 6 },
			],
		},
		{ kind: 'boulder', count: 3, spots: [] },
		{ kind: 'rack', count: 3, opening: 1, spots: [RACKS[0], RACKS[1]] },
		{ kind: 'barrel', count: 2, opening: 1, spots: BARRELS },
		{ kind: 'load', count: 1, opening: 0, spots: [] },
	],
	flames: FLAMES,
	marks: MARKS,
	layouts: YARD_LAYOUTS,
	devices: [HOIST],
}

export const AT_YARD = { x: 0, z: -5.6 }
