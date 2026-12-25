// 第 5 層與第 6 層之間：山門背面 → 坑木通道 → 岔路 → 礦工的飯廳 → 石階。往上走一層樓高。
import { Area } from '../area.js'
import { Flat, Slope } from '../ground.js'
import { Exit, Find, Moment, Rest } from '../trigger.js'

const box = (x0: number, x1: number, z0: number, z1: number) => ({ x0, x1, z0, z1 })

/** 各段的範圍；建模與畫面都照這一份 */
export const PASSAGE_ROOMS = {
	gate: box(-4, 4, -7, 3),
	drift: box(-2.2, 2.2, -24.6, -7),
	fork: box(-2.2, 2.2, -28.8, -24.6),
	spur: box(2.2, 8.6, -28.8, -24.6),
	pocket: box(8.6, 12.4, -30.4, -24.6),
	bend: box(-8.6, -2.2, -28.8, -24.6),
	mess: box(-19, -8.6, -33, -21.6),
	stairs: box(-16.8, -12.8, -41, -33),
	landing: box(-17.6, -12, -47, -41),
} as const

const R = PASSAGE_ROOMS
export const PASSAGE = new Area({
	id: 'passage',
	name: '門後',
	leads: 'quarters',
	grounds: [
		new Flat(R.gate, 0),
		new Slope(R.drift, 'z', 1.5, 0),
		new Flat(R.fork, 1.5),
		new Slope(R.spur, 'x', 1.5, 0.8),
		new Flat(R.pocket, 0.8),
		new Slope(R.bend, 'x', 2.1, 1.5),
		new Flat(R.mess, 2.1),
		new Slope(R.stairs, 'z', 5, 2.1),
		new Flat(R.landing, 5),
	],
	solids: [
		// 長桌與兩邊的板凳
		box(-15.6, -10.8, -28.6, -26.6),
		// 牆邊的爐子
		box(-19, -17.2, -24.6, -22.6),
		// 整理燈具的工作檯
		box(-11.6, -9.4, -33, -32),
		// 山門旁的空牌架
		box(-4, -3.3, -4.6, -0.6),
		box(3.3, 4, -4.6, -0.6),
		// 翻倒的板凳，與幾處木箱
		box(-12.9, -10.7, -26.6, -26),
		box(-9.8, -8.6, -23.4, -22.6),
		box(-18.4, -17.4, -32.7, -31.9),
		box(1.35, 2.2, -16, -15.35),
		box(11.4, 12.4, -28, -27.2),
	],
	entry: {
		spots: [
			{ x: 0, z: -0.2 },
			{ x: 1.3, z: 0.7 },
			{ x: -1.3, z: 0.7 },
			{ x: 0, z: 1.5 },
		],
		turn: Math.PI,
	},
	triggers: [
		new Moment('shut', box(-4, 4, -10, -4.6)),
		new Find('salve', { x: 1.6, z: -15.4 }, { items: { salve: 1 } }),
		new Find('chalk', { x: 11.6, z: -27.2 }, { gear: 'chalkStub' }),
		new Find('lime', { x: 10.2, z: -29.3 }, { items: { lime: 1 } }),
		new Moment('knock', box(-17.4, -10, -31.8, -22.6)),
		new Find('tea', { x: -17.1, z: -25.3 }, { items: { tea: 1 } }),
		new Find('crust', { x: -9.4, z: -23 }, { items: { crust: 1 } }),
		new Rest('bench', { x: -10.5, z: -31.3 }),
		new Moment('above', box(-17.6, -12, -47, -40)),
		new Exit('up', box(-17.6, -12, -47, -44)),
	],
})
