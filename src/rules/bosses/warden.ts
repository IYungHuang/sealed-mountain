// 第二關教學「封道」：坍了一半的坑道裡，另一尊石像擋著去路。教站位、掩體、救人與元素
import { angleFrom, type Shape } from '../arena.js'
import { AT_GATE, QUIET_GATE } from '../arenas/gate.js'
import type { Encounter, FoeDef, Scene } from '../bossdata.js'
import {
	CoverLesson,
	ElementLesson,
	EvadeLesson,
	FlankLesson,
	RescueLesson,
	WalkLesson,
} from '../fieldLessons.js'
import { HERLAN } from './herlan.js'
import { SENTINEL } from './sentinel.js'

const both = (s: Shape): [Shape[], Shape[]] => [[s], [s]]
/** 朝他站的地方劈過去 */
const chase = (s: Scene) => {
	const [me] = s.heroes
	return both({ type: 'beam', angle: me ? angleFrom(s.boss, me) : 0, half: 1.65 })
}
const everywhere = () => both({ type: 'ring', from: 0, to: 40 })
const feet = () => both({ type: 'disc', x: 0, z: -1.2, r: 2 })
const plain = (move: string) => ({ move, tempo: 'even', feint: false }) as const

export const WARDEN: FoeDef = {
	...SENTINEL,
	id: 'warden',
	name: '封道石像',
	turn: HERLAN.turn,
	phases: [{ below: 1, moves: ['slam'], reach: 0, quick: 0 }],
	moves: [
		{ id: 'slam', name: '重砸', hitOffsetsMs: [1300], dmg: 20, aim: chase },
		// 正式戰鬥裡，站在範圍外也會掃到餘波
		{ id: 'quake', name: '震地', hitOffsetsMs: [1200, 2150], dmg: 20, reach: 1, aim: chase },
		{ id: 'crush', name: '崩落', hitOffsetsMs: [1300], dmg: 20, aim: everywhere },
		{ id: 'swing', name: '掄臂', hitOffsetsMs: [1200, 2150], dmg: 20, aim: everywhere },
		{ id: 'stomp', name: '踏地', hitOffsetsMs: [1200, 2150], dmg: 20, aim: feet },
	],
}

export const BLOCKED_WAY: Encounter = {
	id: 'warden',
	name: '封道石像',
	...QUIET_GATE,
	start: [{ x: 0, z: 2.4 }],
	props: [{ kind: 'boulder', count: 1, spots: [] }],
	seats: 1,
	mate: { x: 1.7, z: 7.6 },
	foes: [{ id: 'warden', foe: WARDEN, at: AT_GATE }],
	lessons: [
		new WalkLesson('walk'),
		new EvadeLesson('evade', plain('slam'), plain('quake')),
		new FlankLesson('flank'),
		new CoverLesson('cover', plain('crush'), plain('swing')),
		new RescueLesson('rescue'),
		new ElementLesson('element', plain('stomp')),
	],
}
