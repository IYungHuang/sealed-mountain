// 敵人快要等不及時的壓迫感：心跳、吸氣，以及給畫面用的強度。沒有數字，也沒有計時條。
import { BossCine } from './core.js'
import { BRINK_MS } from './fuses.js'

const { clamp, smooth } = BossCine
/** 蓄到幾成才開始讓人察覺 */
export const FELT = 0.4
/** 剩多少毫秒時吸氣：這是最後的提醒 */
export const INHALE_MS = BRINK_MS

/** 一種提醒。subclass 只管自己何時響，彼此不知道對方 */
export class Cue {
	/** f：{ dt（毫秒）, level（最急的那個敵人 0～1）, foes: [{ id, k（燒掉幾成）, left（剩幾毫秒）}] } */
	step(_f) {}
	reset() {}
}
/** 越急越快、越大聲的心跳 */
export class Heartbeat extends Cue {
	constructor(play) {
		super()
		this.play = play
		this.wait = 0
	}
	step({ dt, level }) {
		if (level <= 0) {
			this.wait = 0
			return
		}
		this.wait -= dt
		if (this.wait > 0) return
		this.wait = 1050 - 620 * level
		this.play({ gain: 0.35 + 0.65 * level, rate: 1 + 0.12 * level })
	}
	reset() {
		this.wait = 0
	}
}
/** 出手前最後一口氣：每個敵人每次蓄力只吸一次 */
export class Inhale extends Cue {
	constructor(play) {
		super()
		this.play = play
		this.drawn = new Set()
	}
	step({ foes }) {
		for (const { id, k, left, echo } of foes) {
			// 分身不出聲，不然好幾口氣疊在一起
			if (echo) continue
			if (k < 0.5) this.drawn.delete(id)
			else if (left <= INHALE_MS && !this.drawn.has(id)) {
				this.drawn.add(id)
				this.play(id)
			}
		}
	}
	reset() {
		this.drawn.clear()
	}
}

export class Menace {
	constructor(cues) {
		this.cues = cues
		/** 最急的那個敵人有多急，平滑過，0～1 */
		this.level = 0
		this.of = {}
	}
	/** foes：fuses.js 的引信；quiet：正在演出，聲音先收起來 */
	step(dt, foes, quiet) {
		const k = 1 - Math.exp(-dt * 0.006)
		let top = 0
		const seen = {}
		for (const { id, k: burnt } of foes) {
			const to = smooth(FELT, 1, burnt)
			seen[id] = (this.of[id] || 0) + (to - (this.of[id] || 0)) * k
			top = Math.max(top, to)
		}
		this.of = seen
		this.level = clamp(this.level + (top - this.level) * k, 0, 1)
		if (quiet) return
		for (const c of this.cues) c.step({ dt, level: top, foes })
	}
	reset() {
		this.level = 0
		this.of = {}
		for (const c of this.cues) c.reset()
	}
}
