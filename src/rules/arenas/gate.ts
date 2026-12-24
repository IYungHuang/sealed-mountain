// 山門前的斷橋。只有場地，不認得站在上面的是誰
import type { ArenaDef } from '../bossdata.js'
import { type Deck, lay, plain } from '../decks.js'

const DECKS: readonly Deck[] = [
	{ id: 'bridge', at: { x0: -3.2, x1: 3.2, z0: -1.9, z1: 9 } },
	{ id: 'left', name: '左岩肩', at: { x0: -5.6, x1: -3.2, z0: -3.2, z1: -0.4 }, y: 0.35 },
	{ id: 'right', name: '右岩肩', at: { x0: 3.2, x1: 5.6, z0: -3.2, z1: -0.4 }, y: 0.35 },
	{
		id: 'high',
		name: '高台',
		at: { x0: -6, x1: -3.3, z0: 5.4, z1: 8.6 },
		ladders: [{ x: -3.3, z: 7 }],
		climb: 1,
		y: 1.5,
		ranged: 1.2,
	},
	// 梯腳：接住橋面與高台
	{ id: 'foot', at: { x0: -3.3, x1: -3.2, z0: 6.6, z1: 7.4 } },
	{ id: 'wall', name: '斷牆', at: { x0: 3.2, x1: 6, z0: 5.4, z1: 8.6 }, out: 0.85, cover: 2 },
]

// 都放在橋中段以後與兩側：離魔王腳邊的火遠一點，走過去才有得用
const RACKS = [
	{ x: 0, z: 1 },
	{ x: 0.1, z: 7.6 },
	{ x: -1.9, z: 3.4 },
	{ x: 2, z: 4.6 },
]
const BARRELS = [
	{ x: 2.7, z: 3.9 },
	{ x: -2.7, z: 3.2 },
]

export const GATE: ArenaDef = {
	...lay(DECKS),
	start: [
		{ x: -0.6, z: 3 },
		{ x: 0.9, z: 4.2 },
		{ x: -1.9, z: 4.6 },
		{ x: 2.2, z: 3 },
	],
	props: [
		{
			kind: 'pillar',
			count: 3,
			spots: [
				{ x: -2.2, z: 1.6 },
				{ x: 2.2, z: 1.4 },
				{ x: -1.3, z: 5.6 },
				{ x: 1.7, z: 6 },
			],
		},
		{ kind: 'boulder', count: 3, spots: [] },
		{ kind: 'rack', count: 3, opening: 1, spots: [RACKS[0], RACKS[1]] },
		{ kind: 'barrel', count: 2, opening: 1, spots: BARRELS },
	],
	// 從橋下竄上來的火，貼著兩側岩肩
	flames: [
		{ x: -6.6, z: -4.4 },
		{ x: 6.8, z: -3.8 },
		{ x: -6.2, z: -0.8 },
		{ x: 6.3, z: -0.4 },
	],
	marks: {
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
	},
}
/** 背靠山門站的位置 */
export const AT_GATE = { x: 0, z: -5.6 }

/** 教學共用：同一道門，沒有特殊加成 */
export const QUIET_GATE: Pick<ArenaDef, 'floor' | 'zones'> = lay(plain(DECKS))
