// 第 26 層：火門背後 → 襯著鐵板的煙道（火當年就是從這裡燒下來的）→ 第一處營火 → 沿著井壁的鐵棧道。
// 走到底踏上的平台，就是跟守弦槍手打的那一個。
import { WELL_AT } from '../../arenas/well.js'
import { Area } from '../area.js'
import { Flat, Slope } from '../ground.js'
import { Exit, Find, Moment, Rest } from '../trigger.js'

const box = (x0: number, x1: number, z0: number, z1: number) => ({ x0, x1, z0, z1 })
/** 豎井裡的東西，照戰場的座標寫 */
const well = (x0: number, x1: number, z0: number, z1: number) =>
	box(x0 + WELL_AT.x, x1 + WELL_AT.x, z0 + WELL_AT.z, z1 + WELL_AT.z)

/** 各段的範圍；建模與畫面都照這一份 */
export const FLUE_ROOMS = {
	sill: box(-4.6, 4.6, -7.4, 3),
	climb: box(-1.7, 1.7, -17, -7.4),
	bend: box(-1.7, 7.5, -20.4, -17),
	camp: box(7.5, 15.9, -24.4, -17),
	arch: box(10, 12.6, -25.1, -24.4),
} as const
/** 豎井那一頭的鐵棧道與平台：模型在 well.glb，戰鬥時也在 */
export const FLUE_IRON = {
	/** 沿著南牆 */
	walk: well(-6.7, 7.7, 8.7, 10.7),
	/** 接到平台 */
	link: well(-6.7, -5.05, 6.8, 8.7),
	deck: well(-7, 4.4, 3, 6.8),
} as const

const R = FLUE_ROOMS,
	W = FLUE_IRON
export const FLUE = new Area({
	id: 'flue',
	name: '煙道',
	leads: 'well',
	grounds: [
		new Flat(R.sill, 0),
		new Slope(R.climb, 'z', 3, 0),
		new Flat(box(-1.7, 1.9, -20.4, -17), 3),
		new Slope(box(1.9, 6.3, -20.4, -17), 'x', 3, WELL_AT.y),
		new Flat(box(6.3, 7.5, -20.4, -17), WELL_AT.y),
		new Flat(R.camp, WELL_AT.y),
		new Flat(R.arch, WELL_AT.y),
		new Flat(W.walk, WELL_AT.y),
		new Flat(W.link, WELL_AT.y),
		new Flat(W.deck, WELL_AT.y),
	],
	// 站在棧道上往井裡看，鏡頭可以懸在外面
	vistas: [well(-7.3, 8.4, -9.4, 10.7)],
	solids: [
		// 門邊燒熔又凝住的石渣
		box(-4.6, -3.1, -5.6, -3.4),
		box(3.3, 4.6, -1.6, 0.4),
		// 營火、行囊、當椅子的木箱、斷掉的弦座
		box(11.6, 13, -21.3, -19.9),
		box(14.3, 15.9, -22.2, -19.8),
		box(12, 13.2, -18.4, -17),
		box(7.5, 8.7, -24.4, -22.9),
		// 平台上的小火盆與割弦的鐵樁：位置同 arenas/well.ts
		well(-4.6, -3.8, 5.8, 6.6),
		well(0.35, 0.9, 3.5, 4.1),
		well(-6.5, -5.9, 5, 5.6),
	],
	entry: {
		spots: [
			{ x: 0, z: 0.4 },
			{ x: 1.1, z: 1.2 },
			{ x: -1.1, z: 1 },
			{ x: 0.1, z: 1.9 },
		],
		turn: Math.PI,
	},
	triggers: [
		new Moment('barred', box(-4.6, 4.6, -4, -1.8)),
		new Find('clay', { x: -3.6, z: -6.4 }, { items: { clay: 1 } }),
		new Moment('brass', box(-1.7, 1.7, -19.8, -16.6)),
		new Moment('roped', box(7.5, 10.4, -21.4, -17)),
		new Rest('fire', { x: 12.3, z: -20.6 }, 'campfire', {
			spots: [
				{ x: 10.7, z: -20.9 },
				{ x: 11.7, z: -19.2 },
				{ x: 11.7, z: -22.3 },
				{ x: 13.4, z: -22.4 },
			],
			turn: Math.PI,
		}),
		new Find('tea', { x: 13.5, z: -18.6 }, { items: { tea: 1 } }),
		new Find('lime', { x: 14.8, z: -23.3 }, { items: { lime: 1 } }),
		new Moment('shaft', well(4.9, 7.5, 8.7, 10.7)),
		new Moment('string', well(-0.9, 0.9, 8.7, 10.7)),
		new Exit('in', well(-7, 4.4, 3, 5.7)),
	],
})
