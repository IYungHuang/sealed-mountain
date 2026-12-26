// 帶動場上機關的動力：水車、日後的風車與絞盤。轉不轉存在房間裡，陷阱與機關只寫自己靠哪一個。
import type { Vec } from './arena.js'
import type { DeviceSpot } from './layout.js'

export interface PowerSpec {
	id: string
	/** 停下來之後，敵人從地面的哪裡讓它重新轉起來；沒寫就沒有人會去開 */
	rope?: Vec
	/** 閘門壞了：轉得比平常快，停不下來 */
	wild?: true
}
/** 停著的動力，敵人看得到的樣子 */
export interface IdlePower {
	id: string
	rope: Vec
}

/** 沒寫靠什麼的，永遠算有動力 */
export const powered = (still: readonly string[] | undefined, id?: string): boolean =>
	!id || !still?.includes(id)

/** 沒有動力時換成另一種用法（人力拉、比較貴）；沒寫的照舊 */
export const asPowered = (still: readonly string[] | undefined, spec: DeviceSpot): DeviceSpot =>
	spec.idle && !powered(still, spec.power) ? { ...spec, ...spec.idle } : spec
