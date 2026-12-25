// 敵人開口說話：站在他面前不躲、全段擋下再反擊，才聽得到一句。說什麼是資料，什麼時候說、輪到哪一句在這裡。
// 會說話的敵人多一個＝ voices.js 多一筆；聽得懂別種時機的敵人＝多一個子類別。

/** 一個人的台詞。同一階段的全部說過一輪才會重複 */
export class Voice {
	constructor() {
		if (new.target === Voice) throw new Error('Voice 是抽象的')
		this.reset()
	}
	/** 這個階段、對這位英雄能說的：先說在前面的 */
	lines(_stage, _hero) {
		throw new Error('Voice.lines 要由子類別實作')
	}
	reset() {
		this.said = new Set()
	}
	next(stage, hero) {
		const all = this.lines(stage, hero)
		if (!all.length) return null
		const left = all.filter((line) => !this.said.has(line))
		if (!left.length) for (const line of all) this.said.delete(line)
		const line = (left.length ? left : all)[0]
		this.said.add(line)
		return line
	}
}

/** 照階段輪著說；認得的英雄站在面前，先說給他聽的那幾句 */
export class StagedVoice extends Voice {
	/** stages：[[台詞…]…]；known：{ 英雄: [[台詞…]…] }，沒有的階段留空 */
	constructor(stages, known = {}) {
		super()
		Object.assign(this, { stages, known })
	}
	lines(stage, hero) {
		const at = Math.min(stage, this.stages.length - 1)
		return [...(this.known[hero]?.[at] ?? []), ...this.stages[at]]
	}
}

/** 讀得完要多久（毫秒） */
export const readingTime = (line) => 1500 + line.length * 130

/** 把一句話放到畫面上，時間到自己收掉。el：放字的元素 */
export class Speech {
	constructor(el, voices) {
		Object.assign(this, { el, voices, timer: 0 })
	}
	reset() {
		for (const id in this.voices) this.voices[id].reset()
		this.hush()
	}
	say(foe, stage, hero) {
		const line = this.voices[foe]?.next(stage, hero)
		if (!line) return
		clearTimeout(this.timer)
		this.el.textContent = line
		this.el.classList.add('on')
		this.timer = setTimeout(() => this.hush(), readingTime(line))
	}
	hush() {
		clearTimeout(this.timer)
		this.el.classList.remove('on')
	}
}
