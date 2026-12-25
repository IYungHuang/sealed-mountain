// 第 17 層，孩子們待的坑道。三條封死的支線接在一間矮廳上，近黑，只有幾盞燈照得到的地方看得清楚。
// 熄燈之後中間那盞先滅，剩下的更遠、更少。
import type { ArenaDef } from '../bossdata.js'
import { type Deck, lay } from '../decks.js'
import type { Layout } from '../layout.js'

const DECKS: readonly Deck[] = [
	{ id: 'room', at: { x0: -5.4, x1: 5.4, z0: -3.6, z1: 7.4 } },
	{ id: 'north', at: { x0: -1.8, x1: 1.8, z0: -7.2, z1: -3.6 } },
	{ id: 'west', at: { x0: -8.6, x1: -5.4, z0: -1.4, z1: 2.2 } },
	{ id: 'east', at: { x0: 5.4, x1: 8.6, z0: -1.4, z1: 2.2 } },
]
const MARKS = {
	/** 她與分身站的地方，每回合換一輪 */
	haunts: [
		{ x: 0, z: -2.4 },
		{ x: -4, z: -0.2 },
		{ x: 4, z: -0.2 },
		{ x: -2.6, z: 3 },
		{ x: 2.6, z: 3 },
	],
}
const LAMP = 3
export const CRADLE_LAYOUTS: readonly Layout[] = [
	{
		id: 'lit',
		decks: DECKS,
		marks: MARKS,
		lamps: [
			{ x: 0, z: -3, r: LAMP },
			{ x: -4.8, z: 4.6, r: LAMP },
		],
	},
	{ id: 'dim', decks: DECKS, marks: MARKS, lamps: [{ x: 4.8, z: 4.6, r: LAMP }] },
]

export const CRADLE: ArenaDef = {
	...lay(DECKS),
	start: [
		{ x: -0.7, z: 5.8 },
		{ x: 1, z: 6.2 },
		{ x: -2.3, z: 6.4 },
		{ x: 2.6, z: 6.4 },
	],
	props: [
		{
			kind: 'barrel',
			count: 1,
			spots: [
				{ x: 7.4, z: 0.4 },
				{ x: -7.4, z: 0.4 },
			],
		},
	],
	marks: MARKS,
	lamps: CRADLE_LAYOUTS[0].lamps,
	flames: [{ x: -4.8, z: 4.6 }],
	layouts: CRADLE_LAYOUTS,
}
export const AT_CRADLE = MARKS.haunts
