// 不下場的龐然大物：平常不在，偶爾從遠處走過，有事才湊過來看。牠沒有血條、不能點，只留影子、鼻息與叫聲。
// 新的一隻＝一個子類別，說明長相（build）、三種狀態怎麼擺（pose）、哪些事會引牠過來（lures）；聲音登記在 game/audio 的同名 Voice。
import { Piece } from './piece.js'

const smooth = (t) => t * t * (3 - 2 * t)

export class Lurker extends Piece {
	later = true
	/** 登記在 voices.ts 的哪一個聲音：breath 鼻息、pass 走過、call 遠處的叫聲、stir 湊過來 */
	voice = ''
	/** 聲音從哪一邊來 -1～1 */
	pan = 0
	/** 一次呼吸幾秒；隔幾秒走過一次 [最短, 最長]；走過去要幾秒 */
	lungs = 7
	every = [26, 58]
	crossing = 6
	/** 隔幾秒踏一步；0 是聽不出腳步。踩下去多重見 tread */
	stride = 0
	weight = 0.3
	/** 湊過來、退回去各幾秒；看多久才走（引牠過來的事還在，就一直看） */
	approach = 3.2
	retreat = 5
	/** 湊到最近之後最多看幾秒，看完就走 */
	linger = Infinity
	/** 湊過來幾成 0～1、走過去幾成（null 是沒在走） */
	near = 0
	walk = null
	air = 0
	pace = 0
	stay = 0
	due = 12
	lured = new Set()
	constructor() {
		super()
		if (new.target === Lurker) throw new Error('Lurker 是抽象的')
	}
	/** 事件 → { key, on }：key 這件事引牠過來（on）或不再吸引牠；無關的回 null
	 * @param {any} _event @returns {{ key: string, on: boolean } | null} */
	lures(_event) {
		return null
	}
	/** 把 near、walk、吸氣幾成（0～1）擺成樣子 */
	pose(_near, _walk, _breath) {
		throw new Error('Lurker.pose 要由子類別實作')
	}
	/** 踏了一步：場上跟著震，near 或走過去的時候才有 */
	tread() {
		this.kit?.fx?.loom?.(this.from(), this.weight)
	}
	/** 震動從場上哪裡傳來 */
	from() {
		return { x: 0, z: 0 }
	}
	/** 0～1 的亂數；測試時換掉 */
	random = Math.random
	say(act, gain = 1) {
		this.kit?.fx?.heard?.(this.voice, act, { gain, pan: this.pan })
	}
	on(event) {
		// 導演要牠現在走過一趟（stroll；from：從第幾成開始），halt 立刻不見；beckon：湊過來看、退回去
		if (event.type === 'stroll' && event.id === this.id && this.walk === null) {
			this.stroll()
			this.walk = event.from ?? 0
		}
		if (event.type === 'halt' && event.id === this.id) this.walk = null
		const lure =
			event.type === 'beckon' && event.id === this.id
				? { key: 'beckon', on: event.on }
				: this.lures(event)
		if (!lure) return
		const was = this.lured.size
		this.lured[lure.on ? 'add' : 'delete'](lure.key)
		if (event.snap) this.near = this.lured.size ? 1 : 0
		else if (!was && this.lured.size) this.say('stir')
	}
	step(dv) {
		const s = dv / 1000,
			here = this.lured.size > 0
		this.near = Math.min(1, Math.max(0, this.near + (here ? s / this.approach : -s / this.retreat)))
		this.stay = this.near === 1 ? this.stay + s : 0
		if (this.stay > this.linger) this.lured.clear()
		this.breathe(s)
		this.wander(s, here)
		this.trudge(s, here ? this.near < 1 : this.near > 0)
		this.pose(smooth(this.near), this.walk, 0.5 - 0.5 * Math.cos(this.air * Math.PI * 2))
	}
	/** 走動的時候一步一步踩 */
	trudge(s, moving) {
		if (!this.stride || (!moving && this.walk === null)) return void (this.pace = 0)
		this.pace += s
		if (this.pace < this.stride) return
		this.pace -= this.stride
		this.tread()
	}
	/** 鼻息只有湊近了才聽得到 */
	breathe(s) {
		const was = this.air
		this.air = (this.air + s / this.lungs) % 1
		if (was < 0.5 && this.air >= 0.5 && this.near > 0.5) this.say('breath', this.near)
	}
	wander(s, here) {
		if (this.walk !== null) {
			this.walk += s / this.crossing
			if (this.walk >= 1) this.walk = null
			return
		}
		// 看著的時候不會同時在別處走過
		if (here || this.near > 0) return
		this.due -= s
		if (this.due > 0) return
		const [lo, hi] = this.every
		this.due = lo + (hi - lo) * this.random()
		// 三次裡有一次只聽得到叫聲，看不到影子
		if (this.random() < 0.34) return this.say('call')
		this.stroll()
	}
	stroll() {
		this.walk = 0
		this.say('pass')
	}
}
