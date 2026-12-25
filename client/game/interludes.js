// 每一場換幕怎麼演：遭遇戰 → 幕 → 劇本。沒寫的照 Interlude.plain
import { Enter, Interlude, Look, Perform, Quake, Shift, Sound } from './interlude.js'

/** 封牆那一頭 */
const WALL = { x: 0, z: -8 }

export const INTERLUDES = {
	sealed: {
		// 倒下之後什麼都沒有，像是打完了；然後牆後面有東西在推
		rewound: new Interlude([
			new Perform(0, 'timekeeper', 'feignDown', true),
			new Look(400, { on: 'timekeeper', r: 2.2, ms: 2700 }),
			new Quake(2900, WALL, 0.35),
			new Sound(2900, 'heavy', { gain: 0.5, rate: 0.55 }),
			new Look(3100, { at: { ...WALL, y: 1.8 }, from: { x: 2.6, y: 2.6, z: 1.6 }, ms: 3100 }),
			new Quake(3700, WALL, 0.6),
			new Sound(3700, 'heavy', { gain: 0.8, rate: 0.5 }),
			new Shift(4400),
			new Quake(4400, WALL, 1.5),
			new Sound(4400, 'slam', { rate: 0.7 }),
			new Enter(4400, 'mason', 'burst'),
			new Look(6200, { on: 'timekeeper', r: 3, ms: 2800 }),
			new Enter(6300, 'timekeeper', 'wound'),
			new Sound(6500, 'taut', { rate: 0.7 }),
			new Sound(7300, 'taut', { rate: 0.8 }),
			new Sound(8100, 'taut', { rate: 0.95 }),
		]),
		// 這一次沒有人替他上發條，也沒有任何聲音先告訴你
		unwound: new Interlude([
			new Perform(0, 'timekeeper', 'feignDown', true),
			new Look(400, { on: 'timekeeper', r: 2.4, ms: 6200 }),
			new Shift(1200),
			new Quake(1200, WALL, 0.7),
			new Sound(1200, 'heavy', { gain: 0.7, rate: 0.5 }),
			new Enter(3400, 'timekeeper', 'riseAlone'),
		]),
	},
}
export const interludeOf = (encounter, act) => INTERLUDES[encounter]?.[act] || null
