// 赫蘭第 1 階段：背靠山門，不會走，只會轉身
import type { Shape } from '../arena.js'
import { Collapse, Drop, Erupt } from '../arenaChanges.js'
import type { ArenaDef, Encounter, FoeDef, Scene } from '../bossdata.js'
import { Leave, Pull, Raise, RaiseShield, Stagger } from '../moves.js'

const NEAR = 5.8
const MID = 9.4
const FAR = 40
const TURN = 0.42

/** 站最久、其次離魔王最遠的人 */
const settled = (s: Scene) =>
	[...s.heroes].sort((a, b) => b.stay - a.stay || b.z - a.z || a.uid.localeCompare(b.uid))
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
const beam = (side: number): Shape => ({ type: 'beam', angle: side * TURN, half: 1.65 })

/** 山門前的斷橋 */
export const GATE: ArenaDef = {
	floor: [
		{ x0: -3.2, x1: 3.2, z0: -1.9, z1: 9 },
		{ x0: -5.6, x1: -3.2, z0: -3.2, z1: -0.4 },
		{ x0: 3.2, x1: 5.6, z0: -3.2, z1: -0.4 },
		{ x0: -6, x1: -3.3, z0: 5.4, z1: 8.6, gate: { x: -3.3, z: 7 } },
		// 梯腳：接住橋面與高台
		{ x0: -3.3, x1: -3.2, z0: 6.6, z1: 7.4 },
		{ x0: 3.2, x1: 6, z0: 5.4, z1: 8.6 },
	],
	zones: [
		{ id: 'left', name: '左岩肩', at: { x0: -5.6, x1: -3.2, z0: -3.2, z1: -0.4 }, y: 0.35 },
		{ id: 'right', name: '右岩肩', at: { x0: 3.2, x1: 5.6, z0: -3.2, z1: -0.4 }, y: 0.35 },
		{
			id: 'high',
			name: '高台',
			at: { x0: -6, x1: -3.3, z0: 5.4, z1: 8.6 },
			climb: 1,
			y: 1.5,
			ranged: 1.2,
		},
		{ id: 'wall', name: '斷牆', at: { x0: 3.2, x1: 6, z0: 5.4, z1: 8.6 }, out: 0.85, cover: 2 },
	],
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
}
/** 背靠山門站的位置 */
export const AT_GATE = { x: 0, z: -5.6 }

export const HERLAN: FoeDef = {
	id: 'herlan',
	name: '赫蘭',
	hp: [410, 880, 1360, 1840],
	power: [0.9, 1.1, 1.25, 1.5],
	turn: TURN,
	near: NEAR,
	foot: 3.6,
	reach: 8.4,
	phases: [
		{ below: 1, moves: ['sweep', 'cleave', 'rain'], reach: 1, quick: 0.25, patience: 20_000 },
		{
			below: 0.65,
			moves: ['sweep', 'cleave', 'rain', 'slam', 'drag'],
			reach: 1,
			quick: 0.36,
			patience: 15_000,
			// 山體一震，崖上的木架、油桶和石頭掉到橋上
			enter: [
				new Drop('rack', RACKS),
				new Drop('barrel', BARRELS),
				new Drop('boulder', [{ x: 1.6, z: 1.4 }]),
			],
		},
		{
			below: 0.3,
			moves: ['sweep', 'cleave', 'rain', 'slam', 'drag'],
			reach: 2,
			quick: 0.5,
			patience: 11_000,
			// 斷牆垮掉，門縫噴火，把人從他腳邊趕開
			enter: [
				new Collapse('wall'),
				new Drop('boulder', [
					{ x: 2.4, z: 5.4 },
					{ x: -1.6, z: 1.6 },
				]),
				new Drop('rack', [...RACKS].reverse()),
				new Drop('barrel', BARRELS),
				new Erupt('fire', [
					{ x: -2, z: -1 },
					{ x: 2, z: -1 },
				]),
			],
		},
	],
	moves: [
		{
			id: 'sweep',
			name: '橫掃',
			hitOffsetsMs: [950, 1850],
			dmg: 25,
			aim: () => [[{ type: 'ring', from: 0, to: NEAR }], [{ type: 'ring', from: NEAR, to: MID }]],
		},
		{
			id: 'cleave',
			name: '直劈',
			hitOffsetsMs: [1050, 2350],
			dmg: 28,
			heavy: [1],
			aim: (s) => {
				const side = s.facing || (s.rnd(1) < 0.5 ? -1 : 1)
				return s.facing ? [[beam(side)], [beam(0)]] : [[beam(0)], [beam(side)]]
			},
		},
		{
			id: 'slam',
			name: '砸地',
			hitOffsetsMs: [1050, 1900],
			dmg: 23,
			effects: [new Stagger(1), new RaiseShield(), new Leave('fire')],
			aim: (s) => {
				const t = settled(s)[0]
				const front: Shape = { type: 'disc', x: 0, z: -1, r: 3.2 }
				if (!t) return [[front], [front]]
				// 人已經在正前方時，另一個候選改砸他身後，前後都要想
				const back = t.z < 1.2
				return [[{ type: 'disc', x: t.x, z: t.z, r: 2.7 }], [back ? { ...front, z: 3.4 } : front]]
			},
		},
		{
			id: 'rain',
			name: '石雨',
			hitOffsetsMs: [850, 1550, 2250],
			dmg: 18,
			effects: [new Raise('boulder')],
			aim: (s) => {
				const x = s.rnd(2) < 0.5 ? -1 : 1
				const far: Shape = { type: 'ring', from: MID, to: FAR }
				return [
					[far, { type: 'disc', x: 1.7 * x, z: 1.6, r: 2.1 }],
					[far, { type: 'disc', x: -1.7 * x, z: 1.6, r: 2.1 }],
				]
			},
		},
		{
			id: 'drag',
			name: '拖拽',
			hitOffsetsMs: [1500],
			dmg: 38,
			heavy: [0],
			effects: [new Pull(4.5)],
			aim: (s) => {
				const [a, b] = [...s.heroes].sort((p, q) => q.z - p.z || p.uid.localeCompare(q.uid))
				const mark = (h = a): Shape[] => (h ? [{ type: 'mark', uid: h.uid }] : [])
				return [mark(a), b ? mark(b) : [{ type: 'disc', x: 0, z: -1, r: 3.2 }]]
			},
		},
	],
}

export const GATE_FIGHT: Encounter = {
	id: 'herlan',
	name: '赫蘭',
	...GATE,
	foes: [{ id: 'herlan', foe: HERLAN, at: AT_GATE }],
}
