// 沿路的燈：井口的冷光、幾盞快熄的橘紅油燈，再過去就只有自己帶著的光。
import { Carried, Lamp } from '../../lamps.js'

/** 油快燒乾的火：偏紅、會抖 */
const DYING = [1, 0.5, 0.2]
const COLD = [0.55, 0.74, 1]

export const LAMPS = {
	/** 風井底下：天光從背後漏進來，走幾步就沒有了 */
	well: new Lamp({
		at: [0, 4.4, 1.6],
		floor: 1.1,
		r: 8.4,
		gain: 0.8,
		tint: COLD,
		kind: 'none',
		flicker: 0,
	}),
	first: new Lamp({
		at: [-1.45, 2.55, -8.7],
		floor: 0.2,
		r: 5,
		gain: 0.95,
		tint: DYING,
		flicker: 0.14,
		away: [0.7, 0],
	}),
	/** 走到底下就熄了 */
	last: new Lamp({
		at: [1.4, 2.95, -15.3],
		floor: 0.6,
		r: 5,
		gain: 0.85,
		tint: DYING,
		flicker: 0.24,
		away: [-0.7, 0],
	}),
	/** 矮廳的兩盞：位置與規則的燈一致 */
	hallS: new Lamp({
		at: [4.54, 2.68, -22.6],
		floor: 0.9,
		r: 6,
		tint: DYING,
		flicker: 0.12,
		away: [-0.5, -0.3],
	}),
	hallN: new Lamp({
		at: [-3.34, 2.68, -31.8],
		floor: 0.9,
		r: 6,
		tint: DYING,
		flicker: 0.12,
		away: [0.5, 0.5],
	}),
	gap: new Lamp({
		at: [-9.4, 2.95, -28.3],
		floor: 0.9,
		r: 3.8,
		gain: 0.5,
		tint: DYING,
		flicker: 0.34,
		away: [0, 0.6],
	}),
	/** 壁龕裡的一截蠟燭 */
	stub: new Lamp({
		at: [-9, 2.92, -36.75],
		floor: 2.2,
		r: 2.7,
		gain: 0.6,
		tint: [1, 0.62, 0.3],
		kind: 'candle',
		flicker: 0.2,
	}),
}
/** 隊伍自己帶著的光：外面越暗，它越要緊 */
export const OWN = new Carried({
	at: [0, 2, 0],
	floor: 0,
	r: 5.2,
	gain: 0.62,
	tint: [1, 0.8, 0.58],
	flicker: 0.05,
})
/** 還在排隊的人只有一盞，最後面那個提著；開打後就是大家輪流撿的那一盞 */
export const LINE = new Carried({
	at: [1.4, 1.9, -25.5],
	floor: 0.9,
	r: 2.7,
	gain: 1.1,
	flicker: 0.09,
})
/** 門裡面有人提著的燈：只看得到光 */
export const THEIRS = new Carried({
	at: [-12.2, 3.7, -55.4],
	floor: 3.2,
	r: 4.6,
	gain: 1.1,
	tint: [1, 0.68, 0.36],
	flicker: 0.1,
})
OWN.lit = 0
export const HUNG = Object.values(LAMPS)
export const ALL_LAMPS = [...HUNG, LINE, OWN, THEIRS]
