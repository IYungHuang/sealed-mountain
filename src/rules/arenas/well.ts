// 第 26～30 層，門後的豎井。三條弦從上面繃下來，各吊著一塊東西；只有西側的岩棚是真的石頭。
// 弦是槍手的火線，也是自己人過去的路：割哪一條、什麼時候割，兩邊都有得有失。
import type { Rect } from '../arena.js'
import type { ArenaDef } from '../bossdata.js'
import { type Deck, lay } from '../decks.js'
import type { DeviceSpot, Layout } from '../layout.js'
import type { TautString } from '../strings.js'

/** 這個場地在走路座標的哪裡（y 是平台的高度） */
export const WELL_AT = { x: 5.1, y: 4, z: -35.8 } as const

const DECKS: readonly Deck[] = [
	{ id: 'south', at: { x0: -7, x1: 4.4, z0: 3, z1: 6.8 } },
	{ id: 'step', at: { x0: 4.4, x1: 7, z0: 3, z1: 4.2 } },
	{ id: 'north', at: { x0: -7, x1: 7, z0: -6.8, z1: -3.6 } },
	{ id: 'ledge', at: { x0: -7, x1: -4.8, z0: -3.6, z1: 3 } },
	{ id: 'middle', name: '中弦板橋', at: { x0: -1.5, x1: 1.5, z0: -3.6, z1: 3 } },
	{ id: 'east', name: '東弦板橋', at: { x0: 4.4, x1: 7, z0: -3.6, z1: 3 } },
	{
		id: 'perch',
		name: '吊籃',
		at: { x0: 4.4, x1: 7, z0: 4.2, z1: 6.8 },
		ladders: [{ x: 4.4, z: 5.9 }],
		climb: 1,
		y: 1.3,
		ranged: 1.15,
	},
]
const WELL: Rect = { x0: -4.8, x1: 7, z0: -3.6, z1: 3 }

export const WELL_STRINGS = [
	{ id: 'mid', from: { x: 0, z: -6.8 }, to: { x: 0, z: 6.8 }, holds: 'middle' },
	{ id: 'east', from: { x: 5.7, z: -6.8 }, to: { x: 5.7, z: 4.2 }, holds: 'east' },
	{ id: 'cross', from: { x: -7, z: 4.7 }, to: { x: 7, z: 4.7 }, holds: 'perch' },
] as const satisfies readonly TautString[]

/** 割弦的地方就在火線上 */
const cutter = (string: string, x: number, z: number): DeviceSpot => ({
	id: `cut-${string}`,
	kind: 'cutString',
	string,
	at: { x, z },
	reach: 1.3,
	cost: 2,
	uses: 1,
	share: 0.2,
})
const WHOLE: Layout = {
	id: 'whole',
	decks: DECKS,
	drops: [WELL],
	moorings: [
		{ x: -5.9, z: 0 },
		{ x: -3, z: 5.6 },
		{ x: 2.6, z: 5.6 },
		{ x: 2.8, z: -5 },
		{ x: -2.8, z: -5 },
	],
	devices: [cutter('mid', 0, 3.8), cutter('east', 5.7, 3.6), cutter('cross', -6.2, 4.7)],
	marks: {
		/** 他沿著弦盪過去的落腳處，照這個順序輪 */
		perch: [
			{ x: 0, z: -5.2 },
			{ x: 0, z: -0.6 },
			{ x: 5.7, z: -5.2 },
			{ x: 5.7, z: -0.6 },
		],
	},
	flames: [{ x: -4.2, z: 6.2 }],
}
export const WELL_ARENA: ArenaDef = {
	...lay(DECKS),
	start: [
		{ x: -2, z: 5.8 },
		{ x: 1.8, z: 6 },
		{ x: -3.4, z: 3.6 },
		{ x: 2.6, z: 3.6 },
	],
	props: [
		{
			kind: 'rack',
			count: 2,
			spots: [
				{ x: -2.4, z: 3.5 },
				{ x: 3, z: -4.6 },
			],
		},
		{ kind: 'barrel', count: 1, spots: [{ x: -3.2, z: -5.4 }] },
	],
	strings: WELL_STRINGS,
	drops: WHOLE.drops,
	moorings: WHOLE.moorings,
	devices: WHOLE.devices,
	marks: WHOLE.marks,
	flames: WHOLE.flames,
	layouts: [WHOLE],
}
export const AT_WELL = { x: 1.2, z: -5.7 }
