// 第 23～25 層：封牆後面的斜坑 → 卸貨場（在這裡打一場）→ 掛滿鉛牌的吊料道 → 火門前的岩台。
// 越往上石頭越燙；軌道一路通到門口，車卻停在半路。
import { FREIGHT_AT } from '../../arenas/freight.js'
import { Area } from '../area.js'
import { Flat, Slope } from '../ground.js'
import { Ambush, Exit, Find, Moment, Rest } from '../trigger.js'

const box = (x0: number, x1: number, z0: number, z1: number) => ({ x0, x1, z0, z1 })

/** 各段的範圍；建模與畫面都照這一份 */
export const HAULWAY_ROOMS = {
	ramp: box(-5.3, -1.1, -12, 3),
	hall: box(-7, 7, FREIGHT_AT.z - 6.4, FREIGHT_AT.z + 6.4),
	road: box(-5.3, -1.1, -42, -24.8),
	nook: box(-1.1, 4.2, -35.6, -30.4),
	brink: box(-8.2, 1.8, -53, -42),
} as const

const R = HAULWAY_ROOMS
export const HAULWAY = new Area({
	id: 'haulway',
	name: '吊料道',
	leads: 'yard',
	grounds: [
		new Flat(box(-5.3, -1.1, -1, 3), 0),
		new Slope(box(-5.3, -1.1, -12, -1), 'z', FREIGHT_AT.y, 0),
		new Flat(R.hall, FREIGHT_AT.y),
		new Slope(box(-5.3, -1.1, -30.4, -24.8), 'z', 2.8, FREIGHT_AT.y),
		new Flat(box(-5.3, -1.1, -35.6, -30.4), 2.8),
		new Flat(R.nook, 2.8),
		new Slope(box(-5.3, -1.1, -42, -35.6), 'z', 3.6, 2.8),
		new Flat(R.brink, 3.6),
	],
	solids: [
		// 鑿開的封牆留下的石塊
		box(-5.3, -4.4, 1.2, 3),
		// 議會立的封印石碑、熄掉的石燈龕
		box(-5.3, -4.4, -4.3, -2.9),
		box(-1.9, -1.1, -10.5, -9.3),
		box(-8.2, -7.4, -45.1, -43.9),
		// 卸貨場：兩台車、卸貨台、火盆、鎬架與油桶
		box(-4, -2.4, -16.7, -14.9),
		box(1, 2.6, -22.1, -20.3),
		box(4.5, 7, -19.8, -15.4),
		box(-6.4, -5.6, -14.2, -13.4),
		box(3.6, 4.4, -24.4, -23.6),
		box(-1.6, 0.2, -18.2, -17.4),
		box(-6, -5.2, -20, -19.2),
		// 吊料架與綁好的行李
		box(2.4, 4.2, -33.9, -32.1),
		box(0.2, 2.2, -35.6, -34.7),
		// 岩台上沒有人再推的車
		box(-4, -2.4, -48.4, -46.6),
		box(0.7, 1.8, -46, -43.6),
	],
	entry: {
		spots: [
			{ x: -3.2, z: 0.4 },
			{ x: -2.2, z: 1.2 },
			{ x: -4, z: 0.6 },
			{ x: -3, z: 1.9 },
		],
		turn: Math.PI,
	},
	triggers: [
		new Find('mortar', { x: -1.9, z: -2.6 }, { items: { mortar: 1 } }),
		new Moment('haulers', box(-5.3, -1.1, -12.6, -10.4)),
		new Ambush('freight', box(-7, 7, -24.8, -14.2), 'freight'),
		new Find('frostSalt', { x: 6.2, z: -23.6 }, { items: { frostSalt: 1 } }),
		new Moment('tags', box(-5.3, -1.1, -30.4, -28)),
		new Find('warmth', { x: 3.2, z: -31.1 }, { items: { warmth: 1 } }),
		new Rest('sill', { x: 0.2, z: -33 }),
		new Moment('thud', box(-5.3, -1.1, -40.6, -38.6)),
		new Moment('gate', box(-8.2, 1.8, -47, -44.6)),
		new Find('shade', { x: -7.2, z: -49 }, { items: { shade: 1 } }),
		new Exit('in', box(-8.2, 1.8, -53, -50.6)),
	],
})
