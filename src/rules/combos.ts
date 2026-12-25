// 隊友連續技：同一回合裡，隊友先碰過這個敵人，換一個人接上去。每一種是一個類別，預覽、AI 與結算問同一份。
// 都要敵人身上有某種狀態才成立，所以沒有那種狀態的場地完全不受影響。
import type { StatusId } from './status.js'

/** 這一擊的情形 */
export interface ComboHit {
	card: string
	has(status: StatusId): boolean
	/** 從側面或背後 */
	flank: boolean
	/** 這回合上一個碰到牠的是別的隊友 */
	relay: boolean
}
export type ComboId = 'uproot' | 'pincer'

export abstract class Combo {
	abstract readonly id: ComboId
	abstract readonly name: string
	/** 傷害變成幾倍 */
	abstract readonly boost: number
	/** 敵人身上要有這個 */
	abstract readonly needs: StatusId
	/** 打完就把那個狀態用掉 */
	readonly spends: boolean = false
	/** 越走越快的敵人倒退幾回合 */
	readonly unwinds: number = 0
	fits(hit: ComboHit): boolean {
		return hit.relay && hit.has(this.needs) && this.suits(hit)
	}
	protected abstract suits(hit: ComboHit): boolean
}
/** 拔根：連著根鬚一起扯起來。纏住就沒了，但牠的腳步也亂了 */
class Uproot extends Combo {
	readonly id = 'uproot'
	readonly name = '拔根'
	readonly boost = 1.5
	readonly needs = 'snared'
	override readonly spends = true
	override readonly unwinds = 3
	protected suits({ card }: ComboHit): boolean {
		return card === 'power' || card === 'smash'
	}
}
/** 夾擊：牠轉不過來，繞到側面連斬。纏住還在，可以一直接 */
class Pincer extends Combo {
	readonly id = 'pincer'
	readonly name = '夾擊'
	readonly boost = 1.25
	readonly needs = 'snared'
	protected suits({ card, flank }: ComboHit): boolean {
		return card === 'steady' && flank
	}
}

/** 依序詢問，第一個成立的算 */
export const COMBOS: readonly Combo[] = [new Uproot(), new Pincer()]
export const comboFor = (hit: ComboHit): Combo | undefined => COMBOS.find((c) => c.fits(hit))
