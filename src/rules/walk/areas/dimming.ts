// 第 12～16 層：風井底下的橫坑 → 排隊的矮廳（在這裡打一場）→ 沒有燈的長坡 → 孩子們的門口。
// 越往裡走燈越少，最後一段只剩自己帶的光。
import { QUEUE_AT } from '../../arenas/queue.js'
import { Area } from '../area.js'
import { Flat, Slope } from '../ground.js'
import { Ambush, Exit, Find, Moment, Rest } from '../trigger.js'

const box = (x0: number, x1: number, z0: number, z1: number) => ({ x0, x1, z0, z1 })

/** 各段的範圍；建模與畫面都照這一份 */
export const DIMMING_ROOMS = {
	mouth: box(-3, 3, -5, 3),
	drift: box(-2.1, 2.1, -20.6, -5),
	hall: box(-6.4, 6.4, QUEUE_AT.z - 6.4, QUEUE_AT.z + 6.4),
	gap: box(-12.6, -6.4, -28.9, -25.1),
	slope: box(-16.6, -12.6, -46, -25.1),
	niche: box(-12.6, -8.6, -39.6, -35.4),
	door: box(-18, -11.2, -53, -46),
} as const

const R = DIMMING_ROOMS
export const DIMMING = new Area({
	id: 'dimming',
	name: '漸暗',
	leads: 'cradle',
	grounds: [
		new Flat(R.mouth, 0),
		new Slope(R.drift, 'z', QUEUE_AT.y, 0),
		new Flat(R.hall, QUEUE_AT.y),
		new Flat(R.gap, QUEUE_AT.y),
		new Flat(box(-16.6, -12.6, -28.9, -25.1), QUEUE_AT.y),
		new Slope(box(-16.6, -12.6, -35.4, -28.9), 'z', 2.2, QUEUE_AT.y),
		new Flat(box(-16.6, -12.6, -39.6, -35.4), 2.2),
		new Flat(R.niche, 2.2),
		new Slope(box(-16.6, -12.6, -46, -39.6), 'z', 3.2, 2.2),
		new Flat(R.door, 3.2),
	],
	solids: [
		// 風井口的繩捲與木箱
		box(1.9, 3, -3.6, -2.4),
		// 矮廳：鎬架與兩側的行李
		box(2.6, 3.8, -32, -31.2),
		box(5.4, 6.4, -30.5, -28.4),
		box(5.3, 6.4, -24.4, -23.2),
		// 坡上斷掉的橫樑與塌下來的石頭
		box(-16.6, -15.6, -33.9, -31.7),
		box(-13.7, -12.6, -32.6, -31.2),
		// 壁龕裡的矮凳與木箱
		box(-9.6, -8.6, -38.2, -36.6),
	],
	entry: {
		spots: [
			{ x: 0, z: 0 },
			{ x: 1.2, z: 0.9 },
			{ x: -1.2, z: 0.9 },
			{ x: 0, z: 1.7 },
		],
		turn: Math.PI,
	},
	triggers: [
		new Find('quill', { x: -2.3, z: -3.4 }, { items: { quill: 1 } }),
		new Moment('snuff', box(-2.1, 2.1, -14, -11)),
		new Find('dubbin', { x: 1.5, z: -9 }, { items: { dubbin: 1 } }),
		new Moment('backs', box(-6.4, 6.4, -22, -19.4)),
		new Ambush('queue', box(-6.4, 6.4, -33.4, -23.6), 'queue'),
		new Find('pitch', { x: 5, z: -31 }, { items: { pitch: 1 } }),
		new Find('spore', { x: -13.3, z: -30.6 }, { items: { spore: 1 } }),
		new Moment('small', box(-16.6, -12.6, -37.4, -35)),
		new Rest('stool', { x: -10.2, z: -37.4 }),
		new Moment('lantern', box(-18, -11.2, -49, -45.6)),
		new Exit('in', box(-18, -11.2, -53, -50)),
	],
})
