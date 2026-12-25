// 一大群敵人：人多，但不是每個都動手；同時只有一個提著燈，打到提燈的才有進展。
// 他倒下，下一個人把燈撿起來；沒提燈的倒了，過幾回合又站起來。拖得越久，圍上來動手的人越多。
import { dist, type Vec } from './arena.js'

/** 群眾裡的一個人，規則只需要知道這些 */
export interface Member extends Vec {
	id: string
	hp: number
}
/** 燈現在在哪、傳過幾次 */
export interface Relay {
	/** 誰提著；null 是掉在地上，等下一個站得起來的人撿 */
	bearer: string | null
	/** 傳過幾次：提燈的倒下幾次 */
	passed: number
	/** 同一個人提了幾回合 */
	held: number
	/** 不再往下傳：最後一個人自己提著 */
	last?: boolean
}

export abstract class Throng {
	/** 提燈的人身邊照多遠（公尺） */
	abstract readonly glow: number
	/** 倒下的人隔幾回合站起來 */
	abstract readonly rest: number
	/** 站起來時帶著幾成血 */
	abstract readonly share: number
	/** 同一回合先後動手的人，後面的多忍多久（毫秒） */
	abstract readonly lag: number
	/** 開場誰提燈。all 照隊伍從前面往後排 */
	abstract first(all: readonly Member[]): string
	/** 燈傳給誰；沒有站著的人就是 null */
	abstract heir(all: readonly Member[], from: Vec): string | null
	/** 這回合誰動手，照出手的順序。其餘的只是慢慢圍過來 */
	abstract duty(all: readonly Member[], relay: Relay, heroes: readonly Vec[]): string[]
	/** 站在原地不動的人 */
	still(_id: string, _relay: Relay): boolean {
		return false
	}
}

const standing = (all: readonly Member[]): Member[] => all.filter((m) => m.hp > 0)
const gapTo = (m: Vec, heroes: readonly Vec[]): number =>
	Math.min(...heroes.map((h) => dist(m, h)), Infinity)

export interface QueueSpec {
	/** 排第一個的人：輪到他之前不回頭，也不接燈 */
	front: string
	/** 依人數（1～4）平常幾個人動手，含提燈的 */
	hands: readonly [number, number, number, number]
	/** 拖著不打提燈的，最多再多幾個 */
	surge: number
	glow: number
	rest: number
	share: number
	lag: number
}
/** 排著隊的人：燈照隊伍往前傳，最後才輪到站在最前面的那一個 */
export class Queue extends Throng {
	readonly glow: number
	readonly rest: number
	readonly share: number
	readonly lag: number
	constructor(private readonly spec: QueueSpec) {
		super()
		this.glow = spec.glow
		this.rest = spec.rest
		this.share = spec.share
		this.lag = spec.lag
	}
	private line(all: readonly Member[]): Member[] {
		return standing(all).filter((m) => m.id !== this.spec.front)
	}
	first(all: readonly Member[]): string {
		return (this.line(all).at(-1) ?? all[0]).id
	}
	heir(all: readonly Member[], from: Vec): string | null {
		// 傳給伸手搆得到的下一個
		return this.line(all).sort((a, b) => dist(a, from) - dist(b, from))[0]?.id ?? null
	}
	duty(all: readonly Member[], relay: Relay, heroes: readonly Vec[]): string[] {
		const { hands, surge } = this.spec
		const most = hands[Math.max(0, Math.min(3, heroes.length - 1))] + Math.min(surge, relay.held)
		const rest = this.line(all)
			.filter((m) => m.id !== relay.bearer)
			.sort((a, b) => gapTo(a, heroes) - gapTo(b, heroes))
		const lead = standing(all).some((m) => m.id === relay.bearer) ? [relay.bearer!] : []
		return [...lead, ...rest.map((m) => m.id)].slice(0, most)
	}
	override still(id: string, relay: Relay): boolean {
		return id === this.spec.front && !relay.last
	}
}
