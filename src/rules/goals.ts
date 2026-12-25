// 一場遭遇戰怎樣算贏。全隊倒地一律算輸，不在這裡判斷。
import type { FoeState } from './battle.js'
import type { Relay } from './throng.js'

export abstract class Goal {
	/** relay：群眾傳燈的進度，只有 Throng 的場合才有 */
	abstract met(foes: readonly FoeState[], relay?: Relay, party?: number): boolean
}
/** 全部打倒 */
export class DefeatAll extends Goal {
	met(foes: readonly FoeState[]): boolean {
		return foes.every((f) => f.echo || f.hp <= 0)
	}
}
/** 只要打倒指定的敵人，其餘跟著潰散 */
export class DefeatLeader extends Goal {
	constructor(private readonly id: string) {
		super()
	}
	met(foes: readonly FoeState[]): boolean {
		return foes.some((f) => f.id === this.id && f.hp <= 0)
	}
}
/** 提燈的人倒下幾次，依人數（1～4） */
export class LampsPassed extends Goal {
	constructor(private readonly times: readonly [number, number, number, number]) {
		super()
	}
	met(_foes: readonly FoeState[], relay?: Relay, party = 1): boolean {
		return (relay?.passed ?? 0) >= this.times[Math.max(0, Math.min(3, party - 1))]
	}
}
export const DEFEAT_ALL = new DefeatAll()
