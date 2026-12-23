// 石像守衛：第一關教學「門外」。站在赫蘭守的同一道門前，場地共用，招式照課程演
import type { Shape } from '../arena.js'
import type { BossDef } from '../bossdata.js'
import { CounterLesson, DefendLesson, FeintLesson, StrikeLesson } from '../lessons.js'
import { HERLAN } from './herlan.js'

const ahead: Shape = { type: 'beam', angle: 0, half: 1.9 }
const aim = (): [Shape[], Shape[]] => [[ahead], [ahead]]

export const SENTINEL: BossDef = {
	id: 'sentinel',
	name: '石像守衛',
	seats: 1,
	hp: [300, 300, 300, 300],
	power: [1, 1, 1, 1],
	at: HERLAN.at,
	floor: HERLAN.floor,
	zones: HERLAN.zones.map(({ id, name, at, y }) => ({ id, name, at, y })),
	start: [{ x: 0, z: 0 }],
	props: [],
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
	lessons: [
		new StrikeLesson('strike', 'steady'),
		new DefendLesson('parry', { move: 'slam', tempo: 'even', feint: false }, ['parry']),
		new DefendLesson('dodge', { move: 'swing', tempo: 'even', feint: false }, ['dodge']),
		new FeintLesson('feint', { move: 'swing', tempo: 'late', feint: true }, ['parry', 'dodge']),
		new CounterLesson('counter', { move: 'combo', tempo: 'even', feint: false }, ['parry']),
	],
}
