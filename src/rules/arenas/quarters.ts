// 第 6～10 層，礦工住處。岩壁裡半埋在地的石屋，巷子窄；兩間矮屋的頂走得上去，毒氣淹不到。
import type { Vec } from '../arena.js'
import type { ArenaDef } from '../bossdata.js'
import { type Deck, lay } from '../decks.js'
import type { Layout } from '../layout.js'
import type { SpringSpot } from '../springs.js'

const street = (id: string, x0: number, x1: number, z0: number, z1: number): Deck => ({
	id,
	at: { x0, x1, z0, z1 },
})
/** 後巷、主巷、兩條窄巷、橫巷與屋前的空地；其間空著的就是屋子 */
const STREETS: readonly Deck[] = [
	street('back', -8, 8, -5.6, -2.4),
	street('west', -8, -6.2, -2.4, 5),
	street('main', -2.3, 2.3, -2.4, 5),
	street('east', 6.2, 8, -2.4, 5),
	street('crossL', -6.2, -2.3, 0.6, 2.2),
	street('crossR', 2.3, 6.2, 0.6, 2.2),
	street('square', -8, 8, 5, 9.4),
]
/** 屋頂：石梯靠在牆邊。屋簷只擋得住一下，遠程從這裡看得到每條巷子 */
const roof = (id: string, at: Deck['at'], ladder: Vec): Deck => ({
	id,
	name: '屋頂',
	at,
	ladders: [ladder],
	climb: 1,
	y: 1.5,
	ranged: 1.15,
})
const ROOFS = [
	roof('roofL', { x0: -6.2, x1: -2.3, z0: 2.2, z1: 5 }, { x: -4.4, z: 5 }),
	roof('roofR', { x0: 2.3, x1: 6.2, z0: -2.4, z1: 0.6 }, { x: 4.4, z: 0.6 }),
]
const vent = (x: number, z: number): SpringSpot => ({ kind: 'vent', x, z })
/** 一開始就在冒的兩處；淹上來之後多三處，屋前的空地也不安全 */
const SEEPING = [vent(0, 1.4), vent(-7.1, -1)]
const RISEN = [...SEEPING, vent(5, 1.4), vent(-1.2, 7), vent(4.6, -3.7)]

const DECKS = [...STREETS, ...ROOFS]
const FLAMES = [{ x: 6.9, z: 8.6 }]

export const QUARTERS_LAYOUTS: readonly Layout[] = [
	{ id: 'low', decks: DECKS, flames: FLAMES, springs: SEEPING },
	{ id: 'risen', decks: DECKS, flames: FLAMES, springs: RISEN },
]

export const QUARTERS: ArenaDef = {
	...lay(DECKS),
	start: [
		{ x: -0.7, z: 6.4 },
		{ x: 1, z: 6.8 },
		{ x: -2.3, z: 7.2 },
		{ x: 2.6, z: 7.2 },
	],
	props: [
		{
			kind: 'barrel',
			count: 2,
			spots: [
				{ x: -1.7, z: -1.9 },
				{ x: 6.8, z: 2.9 },
			],
		},
		{ kind: 'rack', count: 1, spots: [{ x: 1.6, z: 4.1 }] },
	],
	flames: FLAMES,
	springs: SEEPING,
	layouts: QUARTERS_LAYOUTS,
}
export const AT_QUARTERS = {
	gaffer: { x: 0, z: -2 },
	miner: { x: -5.6, z: 1.4 },
	// 拴在後巷，從屋後繞出來
	horse: { x: 4, z: -4 },
	// 傷兵守在另一邊
	hurtMiner: { x: 5.4, z: 1.4 },
	hurtHorse: { x: -4.4, z: -4 },
}
