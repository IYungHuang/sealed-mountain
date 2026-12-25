// 往上這一段沒有人點燈：沿路的燈都是死的，亮的是兩座火盆，和從火門那頭漫過來的熱。
import { FREIGHT, FREIGHT_AT } from '../../../../src/rules/arenas/freight.ts'
import { Carried, Lamp } from '../../lamps.js'

const COALS = [1, 0.5, 0.2]
const SEARED = [1, 0.24, 0.09]
const [south, north] = FREIGHT.flames.map(
	({ x, z }) =>
		new Lamp({
			at: [x + FREIGHT_AT.x, FREIGHT_AT.y + 1.25, z + FREIGHT_AT.z],
			floor: FREIGHT_AT.y,
			r: 7,
			tint: COALS,
			kind: 'fire',
			flicker: 0.12,
			away: [-0.7 * Math.sign(x), -0.7 * Math.sign(z)],
		}),
)
const heat = (x, y, z, r, gain, flicker = 0.1) =>
	new Lamp({ at: [x, y + 1, z], floor: y, r, gain, tint: SEARED, kind: 'none', flicker })

export const LAMPS = {
	south,
	north,
	/** 從封牆的洞口帶進來的一點灰光 */
	breach: new Lamp({
		at: [-3.2, 2, 3],
		floor: 0,
		r: 5.6,
		gain: 0.55,
		tint: [0.8, 0.86, 0.95],
		kind: 'none',
		flicker: 0,
	}),
	/** 有人給行李留的一截蠟燭 */
	stub: new Lamp({
		at: [1.75, 3.5, -34.95],
		floor: 2.8,
		r: 3.2,
		gain: 0.75,
		tint: [1, 0.66, 0.34],
		kind: 'candle',
		flicker: 0.16,
	}),
	road: heat(-3.2, 3.3, -40.5, 6.5, 0.5),
	brink: heat(-3.2, 3.6, -51, 8.5, 0.9),
}
/** 火門本身：從門縫漏出來的，門裡一沉它就亮一下 */
export const GATE = heat(-3.2, 3.6, -62, 9, 1.5, 0.14)
export const OWN = new Carried({
	at: [0, 2, 0],
	floor: 0,
	r: 5.4,
	gain: 0.5,
	tint: [1, 0.78, 0.55],
	flicker: 0.05,
})
export const ALL_LAMPS = [...Object.values(LAMPS), GATE, OWN]
