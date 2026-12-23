// 教學的示範：時間在該按的瞬間慢下來、停住，只亮出要按的那個鍵，按對了才繼續。
// 畫面、判定、按鍵用的是同一個時鐘（呼叫端把 startedAt 往後推），所以看到的刀和判定不會錯開。
const lerp = (a, b, k) => a + (b - a) * k
const SLOW = 420 // 停住前多久開始變慢（毫秒，演出時間）
const CRAWL = 0.16 // 停住前最慢的速度

/** 一段示範。子類別只要說「下一個要按的是什麼、停在哪裡」 */
export class Coach {
	constructor(guided) {
		this.guided = guided
	}
	/** 下一個停點 { at, key, open }；open：提早多少毫秒內按下也算。沒有就回傳 null */
	next(_s) {
		throw new Error('Coach.next 要由子類別實作')
	}
	/** 這一課收不收這個鍵 */
	knows(_key) {
		return true
	}
	/** 不在停點附近時的速度 */
	pace(_el, _s) {
		return 1
	}
	/** 演出時間從 el 走過 real 毫秒後到哪裡 */
	advance(el, real, s) {
		const stop = this.guided && this.next(s)
		if (!stop) return el + real
		// 一幀可能很長（分頁切走再回來），分段走才不會跳過變慢的那一段
		for (let left = real; left > 0; left -= 16) {
			const lead = stop.at - el
			if (lead <= 0) return Math.max(el, stop.at)
			const k = Math.min(this.pace(el, s), lead > SLOW ? 1 : lerp(CRAWL, 1, lead / SLOW))
			el = Math.min(stop.at, el + Math.min(16, left) * k)
		}
		return el
	}
	/** 現在該亮的鍵 */
	lit(el, s) {
		const stop = this.guided && this.next(s)
		return stop && stop.at - el <= SLOW ? stop.key : null
	}
	/** 示範時按錯或按太早不算數，也不處罰；實做時照規則判 */
	accepts(key, el, s) {
		if (!this.knows(key)) return false
		if (!this.guided) return true
		const stop = this.next(s)
		return !!stop && stop.key === key && stop.at - el <= stop.open
	}
}

const FEINT = 260 // 假動作前後各慢多久
/** 防守。這一課教的鍵都收，重擊只收格擋。s：{ hits, results, heavy, feintAt } */
export class GuardCoach extends Coach {
	constructor(guided, modes) {
		super(guided)
		this.modes = modes
	}
	knows(key) {
		return this.modes.includes(key)
	}
	next(s) {
		const i = s.results.indexOf(null)
		if (i < 0) return null
		const key = s.heavy[i] || this.modes.includes('parry') ? 'parry' : this.modes[0]
		return { at: s.hits[i] - 40, key, open: 80 }
	}
	accepts(key, el, s) {
		if (!this.guided || !this.knows(key)) return super.accepts(key, el, s)
		const stop = this.next(s),
			heavy = !!stop && s.heavy[s.results.indexOf(null)]
		return !!stop && !(heavy && key === 'dodge') && stop.at - el <= stop.open
	}
	// 假動作：慢下來讓人看清楚，但什麼都不亮
	pace(el, s) {
		return s.feintAt && Math.abs(el - s.feintAt) < FEINT ? 0.4 : 1
	}
	lit(el, s) {
		if (s.feintAt && el < s.feintAt + FEINT && el > s.hits[0] + 40) return null
		return super.lit(el, s)
	}
}

/** 單擊與連拍。s：{ pat, grades } */
export class TapCoach extends Coach {
	next({ pat, grades }) {
		const i = pat.beats.findIndex((_, n) => !grades[n])
		return i < 0 ? null : { at: pat.beats[i] - 12, key: 'tap', open: pat.perfect - 25 }
	}
}
/** 按住再放開。s：{ pat, waiting, released } */
export class HoldCoach extends Coach {
	next({ pat, waiting, released }) {
		if (released !== null) return null
		if (waiting) return { at: 0, key: 'hold', open: 0 }
		const at = pat.type === 'charge' ? pat.steps[2] + 40 : pat.full
		return { at, key: 'release', open: pat.type === 'charge' ? 40 : pat.perfect - 25 }
	}
}
export const strikeCoach = (guided, pat) =>
	pat.type === 'tap' ? new TapCoach(guided) : new HoldCoach(guided)

export const KEY_CAP = {
	parry: 'Space',
	dodge: 'D',
	tap: 'Space',
	hold: '按住 Space',
	release: '放開',
}
