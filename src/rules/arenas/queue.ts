// 第 14 層，封牆前面的矮廳。礦工在這裡排隊等門開。燈只剩兩盞，照不到的地方看不清楚人。
import type { ArenaDef } from '../bossdata.js'
import { type Deck, lay } from '../decks.js'

/** 矮廳在 walk/areas/dimming.ts 裡的中心：走路與戰鬥是同一間 */
export const QUEUE_AT = { x: 0, z: -27, y: 0.9 } as const
const DECKS: readonly Deck[] = [
	{ id: 'hall', at: { x0: -6, x1: 6, z0: -6, z1: 6.4 } },
	// 往下走的那條路口
	{ id: 'mouth', at: { x0: -8.6, x1: -6, z0: -1.6, z1: 1.6 } },
]
const LAMPS = [
	{ x: 4.6, z: 4.4, r: 3 },
	{ x: -3.4, z: -4.8, r: 3 },
]
export const QUEUE_HALL: ArenaDef = {
	...lay(DECKS),
	start: [
		{ x: -0.7, z: 4.4 },
		{ x: 1, z: 4.8 },
		{ x: -2.3, z: 5.2 },
		{ x: 2.6, z: 5.2 },
	],
	props: [
		{
			kind: 'barrel',
			count: 1,
			spots: [
				{ x: 4.9, z: -1 },
				{ x: -4.9, z: 3.4 },
			],
		},
		{ kind: 'rack', count: 1, spots: [{ x: 3.2, z: -4.6 }] },
	],
	flames: [{ x: 4.6, z: 4.4 }],
	lamps: LAMPS,
	murk: 0.35,
}
/** 幾個人來，隊伍就排幾個：一人六個，四個人十二個 */
export const inLine = (party: number): number => 4 + 2 * party
/** 一個接一個，面向封牆，從排第一的往後數；隊伍太長，在廳裡折了一折。人少的時候後面幾個位子空著 */
export const AT_QUEUE = [
	{ x: 0.3, z: -5.55 },
	{ x: 0.5, z: -3.9 },
	{ x: 0.8, z: -2.6 },
	{ x: 1.1, z: -1.3 },
	{ x: 1.4, z: 0 },
	{ x: 1.7, z: 1.3 },
	{ x: 0.3, z: 1.9 },
	{ x: -1.1, z: 1.5 },
	{ x: -1.5, z: 0.2 },
	{ x: -1.7, z: -1.1 },
	{ x: -2, z: -2.4 },
	{ x: -3.2, z: -1.7 },
] as const
