// 一場遭遇戰怎樣算贏。全隊倒地一律算輸，不在這裡判斷。
import type { FoeState } from './battle.js'

export abstract class Goal {
	abstract met(foes: readonly FoeState[]): boolean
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
export const DEFEAT_ALL = new DefeatAll()
