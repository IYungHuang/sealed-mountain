// 赫蘭與兩名石衛：第一場同時有好幾個敵人的戰鬥
import { Rouse } from '../arenaChanges.js'
import { AT_GATE, GATE } from '../arenas/gate.js'
import type { Encounter, FoeDef } from '../bossdata.js'
import { DefeatLeader } from '../goals.js'
import { Pounce } from '../moves.js'
import { HERLAN } from './herlan.js'

/** 石衛：人形大小，站在橋上。遠了就躍過來砸，貼著牠就掃開 */
export const GUARD: FoeDef = {
	id: 'guard',
	name: '石衛',
	hp: [85, 130, 180, 230],
	power: [1.35, 1.6, 1.8, 2.1],
	turn: 1,
	body: 0.9,
	reel: 1700,
	near: 3,
	foot: 0.9,
	reach: 3,
	resists: { fire: 0.35, ice: -0.25, water: 0.1, oil: 0.15 },
	phases: [{ below: 1, moves: ['pounce', 'swat'], reach: 0, quick: 0, patience: 24_000 }],
	moves: [
		{
			id: 'pounce',
			name: '躍砸',
			hitOffsetsMs: [1150],
			dmg: 20,
			effects: [new Pounce()],
			// 範圍明擺著：看得到就躲得掉，也能引牠跳進火裡
			aim: ({ heroes, rnd }) => {
				const h = heroes[Math.floor(rnd(1) * heroes.length)]
				const at = { type: 'disc' as const, x: h?.x ?? 0, z: h?.z ?? 2, r: 1.7 }
				return [[at], [at]]
			},
		},
		{
			id: 'swat',
			name: '橫掃',
			hitOffsetsMs: [1000],
			dmg: 16,
			aim: ({ boss }) => {
				const at = { type: 'disc' as const, ...boss, r: 2.9 }
				return [[at], [at]]
			},
		},
	],
}

/** 有護衛的赫蘭：血少一點，只到第二階段；血剩一半時把倒下的石衛再喚起來 */
const KING: FoeDef = {
	...HERLAN,
	hp: [260, 560, 860, 1160],
	phases: [
		HERLAN.phases[0],
		// 先站起來再掉東西：掉落會避開牠們，不把路堵死
		{
			...HERLAN.phases[1],
			below: 0.5,
			enter: [new Rouse('guard', 0.7), ...(HERLAN.phases[1].enter ?? [])],
		},
	],
}

export const COURT: Encounter = {
	id: 'court',
	name: '赫蘭與石衛',
	...GATE,
	foes: [
		{ id: 'king', foe: KING, at: AT_GATE },
		{ id: 'left', foe: GUARD, at: { x: -1.6, z: -0.1 } },
		{ id: 'right', foe: GUARD, at: { x: 1.6, z: -0.1 }, lag: 4000 },
	],
	goal: new DefeatLeader('king'),
}
