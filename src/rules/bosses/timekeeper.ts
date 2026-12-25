// 第 18～22 層。議會造來封坑的兩尊石像：計時者照表砸地，砌石像照表砌牆，礦工還在裡面。
// 計時者把接下來三回合要砸哪裡全部公布。地方從不騙人，時間會：越走越快，兩格併成一格砸。
// 三幕：獨戰，倒下，全場安靜；封牆被推開，砌石像爬出來替他上緊發條；兩個都倒了，他自己站起來。
import { type Act } from '../acts.js'
import { Clockwork } from '../agenda.js'
import { angleFrom, dist, type Shape, type Vec } from '../arena.js'
import { Reshape, Rise } from '../arenaChanges.js'
import { AT_BREACH, AT_SEALED, HALF, SEALED } from '../arenas/sealed.js'
import type { Encounter, FoeDef, Scene } from '../bossdata.js'
import { DefeatAll, DefeatLeader } from '../goals.js'
import { Afflict, Blow, Raise, Stagger } from '../moves.js'

const slab = (x: number, z: number, hx: number, hz: number): Shape => ({
	type: 'slab',
	x,
	z,
	hx,
	hz,
})
const disc = (at: Vec, r: number): Shape => ({ type: 'disc', x: at.x, z: at.z, r })
const one = (s: Shape): [Shape[], Shape[]] => [[s], [s]]
const oneOf = <T>(list: readonly T[], k: number): T => list[Math.floor(k * list.length)]

/** 坑道左右兩半 */
const SIDES = [-HALF / 2, HALF / 2]
/** 由近到遠的三段，跟著他站的地方走 */
const BANDS = [
	{ z: 1.4, hz: 1.9 },
	{ z: 4.6, hz: 1.9 },
	{ z: 7.4, hz: 1.8 },
]

const CLOCK = { reach: 1, quick: 0.1 }

export const TIMEKEEPER: FoeDef = {
	id: 'timekeeper',
	name: '計時者',
	hp: [165, 390, 580, 750],
	power: [1.2, 2.42, 3, 3.05],
	turn: 1,
	body: 0.8,
	near: 3,
	foot: 0.9,
	reach: 3.2,
	// 石頭不怕毒也不怕火；水滲進縫裡結冰才會裂
	resists: { poison: 0.6, fire: 0.3, oil: 0.2, ice: -0.25, water: -0.1, magic: 0.1 },
	phases: [
		{
			...CLOCK,
			below: 1,
			moves: ['toll', 'fall', 'seal', 'sweep'],
			cycle: [['toll'], ['fall'], ['toll', 'seal'], ['sweep']],
			patience: 24_000,
			agenda: new Clockwork(3, 0.1, 0.08, 0.6),
		},
		{
			...CLOCK,
			below: 1,
			gated: true,
			moves: ['toll', 'fall', 'sweep'],
			cycle: [['toll'], ['sweep', 'fall'], ['toll'], ['fall']],
			patience: 22_000,
			agenda: new Clockwork(3, 0.1, 0.06, 0.5),
		},
		{
			...CLOCK,
			quick: 0.3,
			below: 1,
			gated: true,
			moves: ['toll', 'fall', 'sweep', 'seal'],
			cycle: [['toll', 'fall'], ['sweep'], ['toll'], ['seal', 'fall']],
			patience: 17_000,
			agenda: new Clockwork(3, 0.35, 0.08, 0.75),
		},
	],
	moves: [
		{
			// 整段坑道的左半或右半
			id: 'toll',
			name: '報時',
			hitOffsetsMs: [1000, 1900],
			dmg: 15,
			// 鐘聲貼著耳朵響
			effects: [new Afflict('rattled')],
			aim: (s) => one(slab(oneOf(SIDES, s.rnd(0)), s.boss.z + 4, HALF / 2, 6.4)),
		},
		{
			// 橫著一整段
			id: 'fall',
			name: '落錘',
			hitOffsetsMs: [1500],
			dmg: 26,
			heavy: [0],
			effects: [new Stagger(1)],
			aim: (s) => {
				const { z, hz } = oneOf(BANDS, s.rnd(0))
				return one(slab(0, s.boss.z + z, HALF, hz))
			},
		},
		{
			id: 'sweep',
			name: '迴擺',
			hitOffsetsMs: [900, 1500, 2100],
			dmg: 11,
			aim: () => one({ type: 'ring', from: 0, to: 3.6 }),
		},
		{
			// 砸下去的地方砌起一段矮牆
			id: 'seal',
			name: '封段',
			hitOffsetsMs: [1200],
			dmg: 20,
			effects: [new Raise('course')],
			aim: (s) => one(disc(oneOf(s.marks.courses, s.rnd(0)), 2)),
		},
	],
}

/** 由近到遠 */
const byGap = (s: Scene) => [...s.heroes].sort((a, b) => dist(a, s.boss) - dist(b, s.boss))

/** 塞滿整條坑道，站不起來，只能爬。身體卡在封牆那一頭 */
export const MASON: FoeDef = {
	id: 'mason',
	name: '砌石像',
	hp: [140, 340, 510, 660],
	power: [1.1, 2.06, 2.6, 2.7],
	turn: 1,
	body: 2.6,
	wedged: true,
	near: 5.2,
	foot: 3,
	reach: 5.4,
	resists: { poison: 0.6, fire: 0.3, oil: 0.2, ice: -0.25, water: -0.1 },
	phases: [
		{ below: 1, moves: ['lay', 'push', 'rake'], reach: 0, quick: 0, patience: 30_000 },
		{
			below: 0.5,
			moves: ['lay', 'push', 'rake', 'breath'],
			reach: 0,
			quick: 0.1,
			patience: 26_000,
		},
	],
	moves: [
		{
			// 在人與人之間砌牆
			id: 'lay',
			name: '砌牆',
			hitOffsetsMs: [1300],
			dmg: 14,
			effects: [new Raise('course')],
			aim: ({ marks: { courses }, rnd }) => {
				const first = Math.floor(rnd(0) * courses.length)
				const at = (k: number) => [disc(courses[(first + k) % courses.length], 1.9)]
				return [at(0), at(1)]
			},
		},
		{
			// 雙掌往前推，沿著坑道的一半
			id: 'push',
			name: '推石',
			hitOffsetsMs: [1500],
			dmg: 18,
			heavy: [0],
			effects: [new Blow(2.2)],
			aim: (s) => {
				const to = byGap(s)[0]
				const near = to && to.x > 0 ? 1 : 0
				const lane = (i: number) => [slab(SIDES[i], -1, HALF / 2, 4.4)]
				return [lane(near), lane(1 - near)]
			},
		},
		{
			id: 'rake',
			name: '扒地',
			hitOffsetsMs: [1000, 1700],
			dmg: 11,
			aim: () => [[{ type: 'ring', from: 0, to: 5.4 }], [{ type: 'ring', from: 4.2, to: 8 }]],
		},
		{
			// 石灰粉噴出來，嗆得人站不穩
			id: 'breath',
			name: '石灰',
			hitOffsetsMs: [1100],
			dmg: 9,
			effects: [new Stagger(1)],
			aim: (s) => {
				const near = byGap(s)
				const lane = (h?: Vec): Shape[] => [
					{ type: 'beam', angle: h ? angleFrom(s.boss, h) : 0, half: 1.8 },
				]
				return [lane(near[0]), lane(near.at(-1))]
			},
		},
	],
}

const ACTS: readonly [Act, ...Act[]] = [
	{ id: 'counted', goal: new DefeatLeader('timekeeper') },
	{
		id: 'rewound',
		goal: new DefeatAll(),
		enter: [new Reshape('breached'), new Rise('mason', 0), new Rise('timekeeper', 1, 0.6, 'wound')],
		curtain: 10_800,
	},
	{
		id: 'unwound',
		goal: new DefeatLeader('timekeeper'),
		enter: [new Reshape('sealed'), new Rise('timekeeper', 2, 0.65, 'alone')],
		curtain: 7000,
	},
]

export const WALLED_UP: Encounter = {
	id: 'sealed',
	name: '砌死坑道',
	...SEALED,
	acts: ACTS,
	loot: ['windingKey'],
	packs: {
		knight: { salve: 1, moss: 1, lime: 1 },
		// 影灰在這裡沒用：計時者不看人站哪
		mage: { salve: 1, moss: 1 },
		archer: { salve: 1, moss: 1, tea: 1 },
		paladin: { moss: 1 },
	},
	flasks: {
		knight: { wood: 1 },
		mage: { wood: 1 },
		archer: { wood: 2 },
		paladin: { wood: 1 },
	},
	foes: [
		{ id: 'timekeeper', foe: TIMEKEEPER, at: AT_SEALED },
		{ id: 'mason', foe: MASON, at: AT_BREACH, absent: true },
	],
}
