// 第 11 層，風井。直通塔外的方形豎井，沿井壁一圈木棧道，中間一座吊橋。井壁那一側是岩石，井裡是懸空的。
import type { Rect } from '../arena.js'
import type { ArenaDef } from '../bossdata.js'
import { type Deck, lay } from '../decks.js'
import type { DeviceSpot, Layout } from '../layout.js'
import type { GaleSpec, Gust } from '../wind.js'

const NORTH: readonly Deck[] = [
	{ id: 'northW', at: { x0: -8, x1: 0, z0: -7, z1: -3.6 } },
	{ id: 'northE', at: { x0: 0, x1: 8, z0: -7, z1: -3.6 } },
]
const SOUTH: Deck = { id: 'south', at: { x0: -8, x1: 8, z0: 5, z1: 8.6 } }
/** 東側架高的絞盤台：搆得到低飛的牠，兩頭都有梯子 */
const STAGE: Deck = {
	id: 'stage',
	name: '絞盤台',
	at: { x0: 4.8, x1: 8, z0: -1.6, z1: 2.6 },
	ladders: [
		{ x: 6.4, z: -1.6 },
		{ x: 6.4, z: 2.6 },
	],
	climb: 1,
	y: 1.5,
	ranged: 1.15,
}
const EAST: readonly Deck[] = [
	{ id: 'eastN', at: { x0: 4.8, x1: 8, z0: -3.6, z1: -1.6 } },
	STAGE,
	{ id: 'eastS', at: { x0: 4.8, x1: 8, z0: 2.6, z1: 5 } },
]
const WHOLE: readonly Deck[] = [
	...NORTH,
	SOUTH,
	...EAST,
	{ id: 'west', at: { x0: -8, x1: -4.8, z0: -3.6, z1: 5 } },
	{ id: 'bridge', name: '吊橋', at: { x0: -1.4, x1: 1.4, z0: -3.6, z1: 5 } },
]
/** 吊橋斷了，西側棧道也塌一段，只剩一條窄板連著 */
const BROKEN: readonly Deck[] = [
	...NORTH,
	SOUTH,
	...EAST,
	{ id: 'westN', at: { x0: -8, x1: -4.8, z0: -3.6, z1: -1.4 } },
	{ id: 'plank', name: '窄板', at: { x0: -7.6, x1: -6.6, z0: -1.4, z1: 2.4 } },
	{ id: 'westS', at: { x0: -8, x1: -4.8, z0: 2.4, z1: 5 } },
	{ id: 'stubN', at: { x0: -1.4, x1: 1.4, z0: -3.6, z1: -2.4 } },
]
const WELL: Rect = { x0: -4.8, x1: 4.8, z0: -3.6, z1: 5 }
/** 塌掉的那一段，窄板內側 */
const GAP: Rect = { x0: -6.6, x1: -4.8, z0: -1.4, z1: 2.4 }

const POSTS = [
	{ x: -2.6, z: 5.8 },
	{ x: 2.6, z: 5.8 },
	{ x: -5.6, z: 4.2 },
	{ x: -5.6, z: -4.4 },
	{ x: 2.6, z: -4.4 },
	{ x: 5.6, z: 1.6 },
]
const to = (degrees: number, force: number): Gust => ({ angle: (degrees * Math.PI) / 180, force })
/** 井底往上灌的風在井壁間打轉：朝井裡吹的最兇，中間夾一次無風 */
const DRAUGHT: GaleSpec = {
	kind: 'rota',
	gusts: [to(180, 2.6), to(90, 2.6), to(0, 2.6), to(0, 0), to(-90, 2.6)],
}
const STORM: GaleSpec = {
	kind: 'rota',
	gusts: [to(180, 3.2), to(90, 3.2), to(0, 3.2), to(-90, 3.2), to(0, 0)],
}
const winch = (id: string, x: number, z: number): DeviceSpot => ({
	id,
	kind: 'harpoon',
	at: { x, z },
	reach: 1.2,
	cost: 2,
	uses: 2,
	dmg: 16,
})
const WINCHES = [winch('winchE', 7.2, 0.5), winch('winchW', -7.2, 4.2)]
const FLAMES = [{ x: 7, z: 7.9 }]
const MARKS = {
	/** 低飛：搆得到絞盤台與吊橋旁 */
	low: [
		{ x: 2.6, z: 0.4 },
		{ x: -2.6, z: 0.8 },
	],
	high: [
		{ x: 0, z: -1.5 },
		{ x: 0, z: 2.5 },
	],
}
const COMMON = { flames: FLAMES, marks: MARKS, moorings: POSTS, devices: WINCHES }

export const SHAFT_LAYOUTS: readonly Layout[] = [
	{ id: 'whole', decks: WHOLE, drops: [WELL], gale: DRAUGHT, ...COMMON },
	{ id: 'broken', decks: BROKEN, drops: [WELL, GAP], gale: STORM, ...COMMON },
]
export const SHAFT: ArenaDef = {
	...lay(WHOLE),
	start: [
		{ x: -0.7, z: 6.8 },
		{ x: 1, z: 7.2 },
		{ x: -2.4, z: 7.6 },
		{ x: 2.7, z: 7.6 },
	],
	props: [
		{
			kind: 'rack',
			count: 3,
			spots: [
				{ x: -4.2, z: 6.6 },
				{ x: 4.4, z: 7 },
				{ x: -6.4, z: 0.6 },
			],
		},
		{ kind: 'barrel', count: 1, spots: [{ x: -3.6, z: -5.8 }] },
	],
	drops: [WELL],
	gale: DRAUGHT,
	...COMMON,
	layouts: SHAFT_LAYOUTS,
}
export const AT_SHAFT = { x: 0, z: -5.2 }
