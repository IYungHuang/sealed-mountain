// 第 1～4 層，舊地城。城裡的人每天來打水、洗衣、擺攤的地下街，中間一條淺水道。
// 牆上的弩是守城的人裝的，現在歸哥布林用；哪一條、什麼時候射，一直都看得到。
import type { ArenaDef } from '../bossdata.js'
import { type Deck, lay, plain } from '../decks.js'
import type { DeviceSpot, Layout } from '../layout.js'
import type { SpringSpot } from '../springs.js'
import type { TrapSpec } from '../traps.js'

const deck = (id: string, x0: number, x1: number, z0: number, z1: number): Deck => ({
	id,
	at: { x0, x1, z0, z1 },
})
const WASHHOUSE: Deck = {
	id: 'washhouse',
	name: '洗衣房頂',
	at: { x0: 4.8, x1: 8, z0: -4.6, z1: 2 },
	ladders: [{ x: 4.8, z: -1.6 }],
	climb: 1,
	y: 1.5,
	ranged: 1.15,
}
const DECKS: readonly Deck[] = [
	// 往上的石階前、兩側的攤位街、入口的空地
	deck('stairs', -8, 8, -7.6, -4.6),
	deck('west', -8, -1.8, -4.6, 4.8),
	deck('east', 1.8, 4.8, -4.6, 4.8),
	deck('nook', 4.8, 8, 2, 4.8),
	deck('square', -8, 8, 4.8, 9),
	// 淺水道與中間的石橋
	deck('waterN', -1.8, 1.8, -4.6, -0.9),
	deck('bridge', -1.8, 1.8, -0.9, 1.1),
	deck('waterS', -1.8, 1.8, 1.1, 4.8),
	WASHHOUSE,
]
/** 趕集的日子水道上鋪滿木板，中間空出來給民兵練刀。教學用：沒有水、沒有弩 */
const MARKET: readonly Deck[] = [
	deck('ring', -8, 4.8, -3.2, 9),
	deck('corner', 4.8, 8, 2, 9),
	{ ...WASHHOUSE, at: { ...WASHHOUSE.at, z0: -3.2 } },
]
export const QUIET_MARKET: Pick<ArenaDef, 'floor' | 'zones'> = lay(plain(MARKET))
/** 木人立在石階前 */
export const AT_MARKET = { x: 0, z: -5.6 }

const pool = (x: number, z: number): SpringSpot => ({ kind: 'seep', x, z })
const POOLS = [pool(0, -3.4), pool(0, -1.9), pool(0, 2.2), pool(0, 3.7)]

const volley = (
	id: string,
	from: TrapSpec['from'],
	to: TrapSpec['to'],
	on: number,
	every = 3,
): TrapSpec => ({ id, kind: 'volley', from, to, half: 1, dmg: 16, share: 0.22, every, on })
const LANES = {
	west: [
		{ x: -4.8, z: -7.6 },
		{ x: -4.8, z: 9 },
	],
	east: [
		{ x: 3.3, z: -7.6 },
		{ x: 3.3, z: 9 },
	],
	bridge: [
		{ x: -8, z: 0.1 },
		{ x: 4.8, z: 0.1 },
	],
} as const
type Lane = keyof typeof LANES
const lane = (id: Lane, on: number, every?: number) =>
	volley(id, LANES[id][0], LANES[id][1], on, every)
/** 一回合一條，三回合一輪 */
const SLOW = [lane('bridge', 1), lane('west', 2), lane('east', 3)]
/** 鏈主把三條都接到同一個絞盤上：縱向的兩條輪流，橋上那條每隔一回合 */
const FAST = [lane('west', 1, 2), lane('east', 2, 2), lane('bridge', 2, 2)]

/** 每一條旁邊都有一根拉發的鏈子，站的地方不在那一條的範圍裡 */
const chain = (trap: Lane, x: number, z: number): DeviceSpot => ({
	id: 'chain-' + trap,
	kind: 'pullChain',
	at: { x, z },
	reach: 1.3,
	cost: 1,
	uses: 3,
	trap,
})
const CHAINS = [chain('west', -7.2, 3.6), chain('east', 6.4, 3.4), chain('bridge', -2.6, 2.6)]

export const OLDTOWN_LAYOUTS: readonly Layout[] = [
	{ id: 'slow', decks: DECKS, springs: POOLS, traps: SLOW, devices: CHAINS },
	{ id: 'fast', decks: DECKS, springs: POOLS, traps: FAST, devices: CHAINS },
]

export const OLDTOWN: ArenaDef = {
	...lay(DECKS),
	start: [
		{ x: -0.7, z: 6.6 },
		{ x: 0.9, z: 6.9 },
		{ x: -2.2, z: 7.4 },
		{ x: 1.6, z: 8.1 },
	],
	props: [
		// 翻倒的攤子：擋刀也擋箭，怕火
		{
			kind: 'rack',
			count: 3,
			spots: [
				{ x: -4.2, z: 2.6 },
				{ x: 3.2, z: 3 },
				{ x: -5.6, z: -2.4 },
			],
		},
		{ kind: 'barrel', count: 1, spots: [{ x: 2.6, z: -3.2 }] },
	],
	flames: [{ x: -7.3, z: 7.9 }],
	springs: POOLS,
	traps: SLOW,
	devices: CHAINS,
	layouts: OLDTOWN_LAYOUTS,
}
export const AT_OLDTOWN = {
	chief: { x: 1.4, z: -5.8 },
	left: { x: -5.6, z: -1.6 },
	right: { x: 3, z: 1.6 },
	bolter: { x: -3, z: -5.4 },
}
