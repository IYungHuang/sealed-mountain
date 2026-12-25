// 換幕的演出。規則一瞬間就換好了：場地變了、倒下的站起來了、沒來過的進場了。
// 這裡先讓大家看到換幕之前的樣子，再照劇本一件一件揭開。
// 劇本是一串 Cue；新增一種演法＝多一個 Cue 子類別，新增一場的演出＝多一份資料，見 interludes.js。
import { RAP } from './leaning.js'
import { Muster, Rise } from '../../src/rules/arenaChanges.ts'
import { curtainOf } from '../../src/rules/acts.ts'

/** 還沒揭開的全部 */
export const ALL = '*'
/** 劇本裡的一件事 */
export class Cue {
	/** at：開演後幾毫秒 */
	constructor(at) {
		if (new.target === Cue) throw new Error('Cue 是抽象類別')
		this.at = at
	}
	/** 這件事會讓誰換成新的樣子，ALL 是剩下的每一個；沒有是 null */
	get reveals() {
		return null
	}
	/** 這件事會不會把場地換成新的 */
	get shifts() {
		return false
	}
	/** stage：見 InterludePlayer 的 env；late：比劇本晚了幾毫秒 */
	run(_stage, _late) {
		throw new Error('Cue.run 要由子類別實作')
	}
}
/** 誰進場或重新站起來。clip：演哪一段，造型沒有這一段就照平常的方式起身 */
export class Enter extends Cue {
	constructor(at, id, clip = null) {
		super(at)
		this.id = id
		this.clip = clip
	}
	get reveals() {
		return this.id
	}
	run(stage) {
		stage.perform(this.id, this.clip)
	}
}
/** 倒著的一群人一起站起來 */
export class RiseUp extends Cue {
	get reveals() {
		return ALL
	}
	run() {}
}
/** 只演一段動作，人還是換幕之前的那個樣子。hold：演完停在最後一格 */
export class Perform extends Cue {
	constructor(at, id, clip, hold = false) {
		super(at)
		Object.assign(this, { id, clip, hold })
	}
	run(stage) {
		stage.perform(this.id, this.clip, this.hold)
	}
}
/** 正在演的人挪到指定的位置，兩個人的動作才對得上。mark：{ x, z, facing }；要接在 Enter 或 Perform 後面 */
export class Stand extends Cue {
	constructor(at, id, mark) {
		super(at)
		this.id = id
		this.mark = mark
	}
	run(stage) {
		stage.stand(this.id, this.mark)
	}
}
/** 撐在牆上的手敲一下；敲到的那一刻是 at */
export class Rap extends Cue {
	constructor(at, id) {
		super(at - RAP)
		this.id = id
	}
	run(stage) {
		stage.rap(this.id)
	}
}
/** 場地換成新的 Layout */
export class Shift extends Cue {
	get shifts() {
		return true
	}
	run(stage) {
		stage.shift()
	}
}
/** 看哪裡。on：跟著哪個敵人；其餘欄位見 ChangeCue。晚了才開演就少看一點，不會擠到下一個鏡頭 */
export class Look extends Cue {
	constructor(at, view) {
		super(at)
		this.view = view
	}
	run(stage, late) {
		const { ms = 2000 } = this.view
		if (ms > late) stage.look({ ...this.view, ms: ms - late })
	}
}
export class Sound extends Cue {
	constructor(at, name, mix = {}) {
		super(at)
		this.name = name
		this.mix = mix
	}
	run(stage) {
		stage.sound(this.name, this.mix)
	}
}
/** 整個場地一震。spot：從哪裡傳來 */
export class Quake extends Cue {
	constructor(at, spot, power) {
		super(at)
		this.spot = spot
		this.power = power
	}
	run(stage) {
		stage.quake(this.spot, this.power)
	}
}

/** 這一幕開始時換了樣子的敵人 */
export const risenIn = (act) => (act.enter || []).filter((c) => c instanceof Rise).map((c) => c.id)

/** 這一幕開始時接過燈的人：他本來就站著，只是還沒回頭 */
export const ledIn = (act) =>
	(act.enter || []).filter((c) => c instanceof Muster).map((c) => c.bearer)

export class Interlude {
	constructor(cues) {
		this.cues = [...cues].sort((a, b) => a.at - b.at)
	}
	/** 沒寫劇本的：安靜一會兒，場地換掉，人一起站起來 */
	static plain(act) {
		const all = curtainOf(act),
			rise = all * 0.55
		return new Interlude([
			new RiseUp(rise + 400),
			new Shift(all * 0.4),
			...[...risenIn(act), ...ledIn(act)].flatMap((id, i) => [
				new Look(rise + i, { on: id }),
				new Enter(rise + i, id),
			]),
		])
	}
}

/**
 * 照劇本演。env：{ ready()（致命的那一下演完了沒）, perform(id, clip, hold), stand(id, mark), rap(id), shift(), look(view), sound(name, mix), quake(spot, power) }
 */
export class InterludePlayer {
	constructor(env) {
		this.env = env
		/** 還沒揭開的敵人 → 換幕之前的樣子 */
		this.before = new Map()
		this.stop()
	}
	stop() {
		this.script = null
		this.left = []
		this.before.clear()
		this.shifted = true
	}
	get on() {
		return !!this.script
	}
	/** act：進入的這一幕；was：換幕前的敵人；until：伺服器時間，演到什麼時候 */
	begin(act, script, was, until) {
		// 上一場還沒演完就又換幕：先把該揭開的揭開
		this.finish()
		this.script = script || Interlude.plain(act)
		this.left = [...this.script.cues]
		this.from = until - curtainOf(act)
		this.until = until
		this.shifted = !this.script.cues.some((c) => c.shifts)
		const risen = risenIn(act),
			led = ledIn(act)
		for (const x of was) {
			if (risen.includes(x.id)) this.before.set(x.id, { ...x, hp: 0 })
			else if (led.includes(x.id)) this.before.set(x.id, { ...x })
			// 群眾跟著帶頭的一起站起來
			else if (led.length && x.hp <= 0 && !x.absent) this.before.set(x.id, { ...x })
		}
	}
	/** 這個敵人還沒揭開：回傳換幕之前的樣子 */
	mask(x) {
		return this.before.get(x.id) || x
	}
	hides(id) {
		return this.before.has(id)
	}
	play(cue, late = 0) {
		if (cue.shifts) this.shifted = true
		// 先揭開再演，演的才是新的那個樣子
		if (cue.reveals === ALL) this.before.clear()
		else if (cue.reveals) this.before.delete(cue.reveals)
		cue.run(this.env, late)
	}
	/** now：伺服器時間 */
	step(now) {
		if (!this.script) return
		if (now >= this.until) return this.finish()
		if (!this.env.ready()) return
		const el = now - this.from
		while (this.left.length && el >= this.left[0].at) {
			const cue = this.left.shift()
			this.play(cue, el - cue.at)
		}
	}
	/** 時間到了：沒演到的不再演，但該換的一定要換完，畫面才跟規則一致 */
	finish() {
		if (!this.script) return
		for (const c of this.left) if (c.shifts || c.reveals) this.play(c)
		this.stop()
	}
}
