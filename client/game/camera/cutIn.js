/** 切進格擋鏡頭的節奏：先引導、直接切、留一小段看清楚，才開始揮。揮擊的時鐘等 done() 才起算 */
export class CutIn {
	/** 出手者閃一下、鏡頭朝他推近 */
	static LEAD = 180
	/** 切過去之後留給眼睛的時間 */
	static READ = 110
	static TOTAL = CutIn.LEAD + CutIn.READ
	constructor() {
		this.clear()
	}
	clear() {
		this.at = this.key = null
		this.cutAt = this.goAt = Infinity
	}
	get on() {
		return this.at !== null
	}
	/** key：這是第幾次出手，換了一次就要重來。soft：從看全場的鏡頭切過來，要先引導；已經在特寫裡就直接切 */
	begin(key, now, soft) {
		this.key = key
		this.at = now
		this.cutAt = now + (soft ? CutIn.LEAD : 0)
		this.goAt = this.cutAt + CutIn.READ
	}
	cut(now) {
		return now >= this.cutAt
	}
	done(now) {
		return now >= this.goAt
	}
	/** 引導走到哪，0～1；切過去之後是 0 */
	lead(now) {
		return this.on && !this.cut(now) ? (now - this.at) / (this.cutAt - this.at) : 0
	}
}
