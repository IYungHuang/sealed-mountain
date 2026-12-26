// 第 1～4 層，舊地城。城裡的人每天來打水、洗衣、擺攤的地下街，中間一條淺水道。
// 牆上的弩是守城的人裝的，現在歸哥布林用；哪一條、什麼時候射，一直都看得到。
import type { ArenaDef } from '../bossdata.js'
import { type Deck, lay, plain } from '../decks.js'
import type { DeviceSpot, Layout } from '../layout.js'
import { plot } from '../outline.js'
import type { LinkSpec } from '../links.js'
import type { PowerSpec } from '../power.js'
import type { SpringSpot } from '../springs.js'
import type { TrapSpec } from '../traps.js'

const deck = (id: string, x0: number, x1: number, z0: number, z1: number): Deck => ({
	id,
	at: { x0, x1, z0, z1 },
})
/** 高處：一層一層疊上去，站得越高看得越遠 */
const upper = (
	id: string,
	name: string,
	storey: 1 | 2 | 3,
	at: Deck['at'],
	ways: Pick<Deck, 'ladders' | 'links' | 'over'>,
): Deck => ({
	id,
	name,
	at,
	climb: 1,
	y: 1.5 * storey,
	ranged: [1.15, 1.22, 1.3][storey - 1],
	over: true,
	...ways,
})
const stairs = (id: string, x: number, foot: number, head: number): LinkSpec => ({
	id,
	kind: 'stairs',
	foot: { x, z: foot },
	head: { x, z: head },
	half: 0.65,
})
/** 洗衣房：洗好的布從南邊的石階扛上屋頂，再晾進閣樓 */
const WASHHOUSE = upper(
	'washhouse',
	'洗衣房頂',
	1,
	{ x0: 4.8, x1: 8, z0: -4.6, z1: 2 },
	{ links: [stairs('washstairs', 5.5, 3.6, 2)], over: false },
)
const LOFT = upper(
	'loft',
	'晾衣閣樓',
	2,
	{ x0: 5.6, x1: 8, z0: -7.6, z1: -3 },
	{ ladders: [{ x: 6.8, z: -3 }] },
)
/** 西側店面上的石台，樓上的人從這裡回家 */
const LANDING = upper(
	'landing',
	'石台',
	1,
	{ x0: -8, x1: -6, z0: -7.6, z1: -2.4 },
	{ links: [stairs('landstairs', -7, -0.8, -2.4)], over: false },
)
/** 修橋的木鷹架，搭在石台上；鏈主拉得垮 */
const SCAFFOLD = upper(
	'scaffold',
	'鷹架',
	2,
	{ x0: -8, x1: -6, z0: -7.6, z1: -4.2 },
	{ ladders: [{ x: -7.4, z: -4.2 }] },
)
/** 街坊過街的高橋，從石階口上面跨過去 */
const FOOTBRIDGE = upper(
	'footbridge',
	'高橋',
	3,
	{ x0: -8, x1: 8, z0: -7.6, z1: -6 },
	{
		ladders: [
			{ x: -6.6, z: -6 },
			{ x: 7.3, z: -6 },
		],
	},
)
/** 鷹架垮了，橋只剩東邊下得來 */
const CUT_OFF: Deck = { ...FOOTBRIDGE, ladders: FOOTBRIDGE.ladders!.slice(1) }
const shape = (id: string, ...edge: [number, number][]): Deck => ({ id, at: plot(edge) })
/**
 * 街面不是一塊長方形：屋子底下沒有路，西南角塌了一間，街口歪向東南。
 * 水道過了橋就往東南彎，流進磨坊；水道與街口之間是一塊三角形的空地
 */
const DECKS: readonly Deck[] = [
	// 往上的石階前
	deck('stairs', -6, 8, -7.6, -4.6),
	// 西岸：店面、塌屋旁邊，一路到街口與磨坊牆下
	shape(
		'west',
		[-6, -4.6],
		[-1.8, -4.6],
		[-1.8, 1.1],
		[-1.2, 3.6],
		[1.4, 5.8],
		[4.6, 6.7],
		[8, 7],
		[8, 7.2],
		[3.6, 9],
		[-2.2, 9],
		[-3, 5.8],
		[-5.9, 4.4],
		[-8, 1.6],
		[-8, -2.4],
		[-6, -2.4],
	),
	// 東岸：洗衣房前的窄街與石階腳
	shape(
		'east',
		[1.8, -4.6],
		[4.8, -4.6],
		[4.8, 2],
		[8, 2],
		[8, 4.6],
		[4.2, 3.9],
		[2.4, 2.6],
		[1.8, 1.1],
	),
	// 淺水道與中間的石橋
	deck('waterN', -1.8, 1.8, -4.6, -0.9),
	deck('bridge', -1.8, 1.8, -0.9, 1.1),
	shape(
		'waterS',
		[-1.8, 1.1],
		[1.8, 1.1],
		[2.4, 2.6],
		[4.2, 3.9],
		[8, 4.6],
		[8, 7],
		[4.6, 6.7],
		[1.4, 5.8],
		[-1.2, 3.6],
	),
]
const WHOLE = [...DECKS, WASHHOUSE, LOFT, LANDING, SCAFFOLD, FOOTBRIDGE]
const PULLED_DOWN = [...DECKS, WASHHOUSE, LOFT, LANDING, CUT_OFF]
/** 趕集的日子水道上鋪滿木板，中間空出來給民兵練刀。教學用：沒有水、沒有弩 */
const MARKET: readonly Deck[] = [
	shape(
		'ring',
		[-6, -3.2],
		[4.8, -3.2],
		[4.8, 2],
		[8, 2],
		[8, 7.2],
		[3.6, 9],
		[-2.2, 9],
		[-3, 5.8],
		[-5.9, 4.4],
		[-8, 1.6],
		[-8, -0.7],
		[-6, -0.7],
	),
	{ ...WASHHOUSE, at: { ...WASHHOUSE.at, z0: -3.2 } },
]
export const QUIET_MARKET: Pick<ArenaDef, 'floor' | 'zones'> = lay(plain(MARKET))
/** 木人立在石階前 */
export const AT_MARKET = { x: 0, z: -5.6 }

const pool = (x: number, z: number): SpringSpot => ({ kind: 'seep', x, z })
const POOLS = [pool(0, -3.4), pool(0, -1.9), pool(0.3, 2.6), pool(2.6, 4.6), pool(5.4, 5.6)]

/** 東牆後面的大水車：弩弦、吊籃都靠它。街上那條繩子誰都拉得到 */
export const MILL = 'wheel'
const ROPE = { x: 4.3, z: -1.5 }
const TURNING: PowerSpec[] = [{ id: MILL, rope: ROPE }]
/** 鏈主扯掉閘板：轉得更快，關不起來 */
const WILD: PowerSpec[] = [{ id: MILL, wild: true }]

const volley = (
	id: string,
	from: TrapSpec['from'],
	to: TrapSpec['to'],
	on: number,
	every = 3,
): TrapSpec => ({
	id,
	kind: 'volley',
	from,
	to,
	half: 1,
	dmg: 16,
	share: 0.22,
	every,
	on,
	power: MILL,
})
const LANES = {
	west: [
		{ x: -4.8, z: -7.6 },
		{ x: -4.8, z: 4.9 },
	],
	east: [
		{ x: 3.3, z: -7.6 },
		{ x: 3.3, z: 8.6 },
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
/** 鏈主把三條都接到同一個絞盤上：縱向的兩條輪流，石橋那條每隔一回合；連高橋上也不安全 */
const FAST = [
	lane('west', 1, 2),
	lane('east', 2, 2),
	lane('bridge', 2, 2),
	{ ...volley('above', { x: -8, z: -6.8 }, { x: 8, z: -6.8 }, 1, 2), half: 0.8, level: 3 },
]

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
const CHAINS = [chain('west', -6.6, 2.2), chain('east', 7.3, 3.2), chain('bridge', -2.6, 2.6)]
/** 吊濕布上閣樓的籃子：一個人拉一把就到兩層樓高，籃子只有一個 */
const BASKET: DeviceSpot = {
	id: 'basket',
	kind: 'basket',
	at: { x: 4.95, z: -5.4 },
	to: { x: 6.4, z: -5.2 },
	reach: 0.9,
	cost: 1,
	uses: 99,
	power: MILL,
	// 輪子停了就得自己拉
	idle: { cost: 2 },
}
/** 水閘：把手在閣樓東側，另外牽一條繩子到街上。關了，水從槽口漫到街上 */
const SLUICE: DeviceSpot = {
	id: 'sluice',
	kind: 'sluice',
	at: { x: 7.4, z: -4.4 },
	to: ROPE,
	reach: 1,
	cost: 1,
	uses: 99,
	power: MILL,
	hit: { x: 3.2, z: -2.4, r: 1.3 },
}
/** 橋中央垂著一大捆濕布，鬆開就砸在石階口 */
const LAUNDRY: DeviceSpot = {
	id: 'laundry',
	kind: 'dropLoad',
	at: { x: 0, z: -6.8 },
	reach: 1.3,
	cost: 2,
	uses: 1,
	hit: { x: 0, z: -4.7, r: 1.7 },
	dmg: 30,
	spill: 'water',
	leaves: false,
}
const JAMMED = [...CHAINS, BASKET, LAUNDRY]
const DEVICES = [...JAMMED, SLUICE]

export const OLDTOWN_LAYOUTS: readonly Layout[] = [
	{ id: 'slow', decks: WHOLE, springs: POOLS, traps: SLOW, devices: DEVICES, powers: TURNING },
	{ id: 'fast', decks: PULLED_DOWN, springs: POOLS, traps: FAST, devices: JAMMED, powers: WILD },
]

export const OLDTOWN: ArenaDef = {
	...lay(WHOLE),
	start: [
		{ x: -0.7, z: 6.9 },
		{ x: 0.9, z: 7.3 },
		{ x: -1.2, z: 8.2 },
		{ x: 2.3, z: 8 },
	],
	props: [
		// 翻倒的攤子：擋刀也擋箭，怕火
		{
			kind: 'rack',
			count: 4,
			opening: 3,
			spots: [
				{ x: -4.2, z: 2.6 },
				{ x: 3.2, z: 1.7 },
				{ x: -4.4, z: -2.9 },
			],
		},
		{ kind: 'barrel', count: 1, spots: [{ x: 2.6, z: -3.2 }] },
	],
	flames: [{ x: 5.4, z: 7.5 }],
	springs: POOLS,
	traps: SLOW,
	devices: DEVICES,
	powers: TURNING,
	layouts: OLDTOWN_LAYOUTS,
	marks: {
		/** 水道轉彎的深處 */
		drain: [{ x: 6.6, z: 5.8 }],
		/** 西側店面的雨棚底下 */
		awning: [{ x: -6.6, z: 1.2 }],
		/** 石階底下的水門 */
		culvert: [{ x: 0, z: -4 }],
		/** 樓上的人把桌子推下來的地方 */
		table: [{ x: 3.2, z: 5 }],
		/** 塌屋的地窖口 */
		cellar: [{ x: -3.4, z: 4.5 }],
		/** 石台與洗衣房頂底下的街面 */
		underLanding: [{ x: -5.1, z: -1.5 }],
		underWash: [{ x: 4.2, z: -0.5 }],
	},
}
/** 高處的地塊：有人踩上去，上面的弩手就站不穩 */
export const PERCHES = { west: [LANDING.at, SCAFFOLD.at], east: [WASHHOUSE.at] }
/** 橋南的水道 */
export const DEEP_WATER = DECKS.filter((d) => d.id === 'waterS').map((d) => d.at)
export const AT_OLDTOWN = {
	chief: { x: 1.4, z: -4.9 },
	left: { x: -5.6, z: -1.6 },
	right: { x: 3, z: 1.6 },
	bolter: { x: -3, z: -5 },
	kin: { x: -6.6, z: 1.2 },
	cellar: { x: -3.4, z: 4.5 },
}
