// 赫蘭第 1 階段：背靠山門，不會走，只會轉身
import type { Shape } from '../arena.js'
import { Collapse, Drop, Erupt, Reshape } from '../arenaChanges.js'
import { AT_GATE, GATE } from '../arenas/gate.js'
import { AT_YARD, YARD } from '../arenas/yard.js'
import type { Encounter, FoeDef, Scene } from '../bossdata.js'
import { Leave, Pull, Raise, RaiseShield, Stagger } from '../moves.js'

const NEAR = 5.8
const MID = 9.4
const FAR = 40
const TURN = 0.42

/** 站最久、其次離魔王最遠的人 */
const settled = (s: Scene) =>
	[...s.heroes].sort((a, b) => b.stay - a.stay || b.z - a.z || a.uid.localeCompare(b.uid))
const beam = (side: number): Shape => ({ type: 'beam', angle: side * TURN, half: 1.65 })

export const HERLAN: FoeDef = {
	id: 'herlan',
	name: '赫蘭',
	hp: [370, 670, 980, 1250],
	power: [0.9, 1.15, 1.29, 1.5],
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
				new Drop('rack', 'racks'),
				new Drop('barrel', 'barrels'),
				new Drop('boulder', 'rocks'),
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
				new Drop('boulder', 'rocksLate'),
				new Drop('rack', 'racksLate'),
				new Drop('barrel', 'barrels'),
				new Erupt('fire', 'vents'),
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
				const front: Shape = { type: 'disc', ...s.marks.front[0], r: 3.2 }
				if (!t) return [[front], [front]]
				// 人已經在正前方時，另一個候選改砸他身後，前後都要想
				const back = t.z < 1.2
				return [
					[{ type: 'disc', x: t.x, z: t.z, r: 2.7 }],
					[back ? { ...front, ...s.marks.behind[0] } : front],
				]
			},
		},
		{
			id: 'rain',
			name: '石雨',
			hitOffsetsMs: [850, 1550, 2250],
			dmg: 18,
			effects: [new Raise('boulder')],
			aim: (s) => {
				const { rain } = s.marks
				const first = s.rnd(2) < 0.5 ? 0 : 1
				const far: Shape = { type: 'ring', from: MID, to: FAR }
				return [
					[far, { type: 'disc', ...rain[first], r: 2.1 }],
					[far, { type: 'disc', ...rain[1 - first], r: 2.1 }],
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
				return [mark(a), b ? mark(b) : [{ type: 'disc', ...s.marks.front[0], r: 3.2 }]]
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

/** 卸貨場的赫蘭：階段變化換地面，不掉直橋那些東西 */
export const YARD_HERLAN: FoeDef = {
	...HERLAN,
	phases: [
		HERLAN.phases[0],
		{
			...HERLAN.phases[1],
			enter: [new Reshape('crack'), new Erupt('fire', 'crack')],
		},
		{
			...HERLAN.phases[2],
			enter: [new Reshape('fall'), new Collapse('dock'), new Erupt('fire', 'vents')],
		},
	],
}

/** 同一隻赫蘭，卸貨場。直橋那一場不動 */
export const YARD_FIGHT: Encounter = {
	id: 'yard',
	name: '赫蘭',
	...YARD,
	loot: ['foremanBand'],
	packs: {
		knight: { salve: 1, crust: 1, clay: 1 },
		mage: { salve: 1, crust: 1 },
		archer: { salve: 1, quill: 1, dubbin: 1 },
		paladin: { salve: 1, mortar: 1 },
	},
	foes: [{ id: 'herlan', foe: YARD_HERLAN, at: AT_YARD }],
}
