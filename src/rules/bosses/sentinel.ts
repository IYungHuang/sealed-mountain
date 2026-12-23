// 石像守衛：第一關教學「門外」。站在赫蘭守的同一道門前，場地共用，招式照課程演
import type { Shape } from '../arena.js'
import type { Encounter, FoeDef } from '../bossdata.js'
import { CounterLesson, DefendLesson, FeintLesson, StrikeLesson } from '../lessons.js'
import { AT_GATE, GATE, HERLAN } from './herlan.js'

const ahead: Shape = { type: 'beam', angle: 0, half: 1.9 }
const aim = (): [Shape[], Shape[]] => [[ahead], [ahead]]

export const SENTINEL: FoeDef = {
	id: 'sentinel',
	name: '石像守衛',
	hp: [300, 300, 300, 300],
	power: [1, 1, 1, 1],
	turn: HERLAN.turn,
	near: HERLAN.near,
	foot: HERLAN.foot,
	reach: HERLAN.reach,
	phases: [{ below: 1, moves: ['slam', 'swing', 'combo'], reach: 1, quick: 0 }],
	moves: [
		{ id: 'slam', name: '重砸', hitOffsetsMs: [1300], dmg: 20, aim },
		{ id: 'swing', name: '掄臂', hitOffsetsMs: [1200, 2150], dmg: 20, aim },
		{ id: 'combo', name: '連砸', hitOffsetsMs: [1200, 2050, 3050], dmg: 20, heavy: [2], aim },
	],
}

/** 教學共用的場地：同一道門，沒有特殊加成 */
export const QUIET_GATE = {
	floor: GATE.floor,
	zones: GATE.zones.map(({ id, name, at, y }) => ({ id, name, at, y })),
}
export const OUTSIDE: Encounter = {
	id: 'sentinel',
	name: '石像守衛',
	...QUIET_GATE,
	start: [{ x: 0, z: 0 }],
	props: [],
	seats: 1,
	foes: [{ id: 'sentinel', foe: SENTINEL, at: AT_GATE }],
	lessons: [
		new StrikeLesson('strike', 'steady'),
		new DefendLesson('parry', { move: 'slam', tempo: 'even', feint: false }, ['parry']),
		new DefendLesson('dodge', { move: 'swing', tempo: 'even', feint: false }, ['dodge']),
		new FeintLesson('feint', { move: 'swing', tempo: 'late', feint: true }, ['parry', 'dodge']),
		new CounterLesson('counter', { move: 'combo', tempo: 'even', feint: false }, ['parry']),
	],
}
