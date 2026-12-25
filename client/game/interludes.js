// 每一場換幕怎麼演：遭遇戰 → 幕 → 劇本。沒寫的照 Interlude.plain
import {
	Enter,
	Interlude,
	Look,
	Perform,
	Quake,
	Rap,
	RiseUp,
	Shift,
	Sound,
	Stand,
} from './interlude.js'

/** 封牆那一頭 */
const WALL = { x: 0, z: -8 }
/** 上發條時兩尊石像的站位：砌石像的右手剛好握得到計時者背後的絞柄（test/mason.spec.ts 量過） */
const WINDER = { ...WALL, facing: 0 }
const WINDEE = { x: WALL.x - 1.95, z: WALL.z + 4.1, facing: 0 }

/** 排第一的人與他面前的封牆 */
const HEAD_OF_LINE = { x: 0.3, y: 1.7, z: -5.4 }
export const INTERLUDES = {
	queue: {
		// 燈傳完了。最前面那個人還在敲牆，三下，沒有人應；倒著的都站起來，他才回頭
		front: new Interlude([
			new Look(300, { at: HEAD_OF_LINE, from: { x: -1.9, y: 2.1, z: -2 }, ms: 7000 }),
			...[1500, 2250, 3000].map((at) => new Rap(at, 'front')),
			new Sound(1500, 'knock', { gain: 0.8 }),
			new Sound(2250, 'knock', { gain: 0.9 }),
			new Sound(3000, 'knock', { gain: 1, rate: 0.9 }),
			new Shift(3000),
			new RiseUp(3900),
			new Enter(4700, 'front'),
		]),
	},
	sealed: {
		// 倒下之後什麼都沒有，像是打完了；然後牆後面有東西在推
		rewound: new Interlude([
			new Perform(0, 'timekeeper', 'feignDown', true),
			new Look(400, { on: 'timekeeper', r: 2.2, ms: 2700 }),
			new Quake(2900, WALL, 0.35),
			new Sound(2900, 'heavy', { gain: 0.5, rate: 0.55 }),
			new Look(3100, { at: { ...WALL, y: 1.8 }, from: { x: 2.6, y: 2.6, z: 1.6 }, ms: 3800 }),
			new Quake(3700, WALL, 0.6),
			new Sound(3700, 'heavy', { gain: 0.8, rate: 0.5 }),
			new Shift(4400),
			new Quake(4400, WALL, 1.5),
			new Sound(4400, 'slam', { rate: 0.7 }),
			new Enter(4400, 'mason', 'burst'),
			// 牆倒的時候把他撞到一邊，正好在砌石像的手邊
			new Stand(4500, 'timekeeper', WINDEE),
			new Look(6900, {
				at: { x: -1.5, y: 1.9, z: -4.6 },
				from: { x: 2.6, y: 2.7, z: 0.4 },
				ms: 3900,
			}),
			new Perform(7500, 'mason', 'rewind'),
			new Stand(7500, 'mason', WINDER),
			new Enter(7500, 'timekeeper', 'wound'),
			new Stand(7500, 'timekeeper', WINDEE),
			new Sound(7950, 'taut', { rate: 0.7 }),
			new Sound(8500, 'taut', { rate: 0.8 }),
			new Sound(9120, 'taut', { rate: 0.95 }),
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
