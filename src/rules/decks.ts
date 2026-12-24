// 場地由一塊塊地拼成。每塊只寫一次：能走的範圍、高度、從哪裡上下、站在上面的好處與代價。
// 規則核心用的 floor 與 zones 由這裡產生，兩邊不會對不上。
import type { Rect, Vec } from './arena.js'
import type { ArenaDef, Zone } from './bossdata.js'

export interface Deck extends Omit<Zone, 'at' | 'name'> {
	/** 沒有名字的就是普通地面，不算一個區 */
	name?: string
	at: Pick<Rect, 'x0' | 'x1' | 'z0' | 'z1'>
	/** 圍起來的地：只能從這幾點上下。沒寫就是和旁邊的地直接相通 */
	ladders?: readonly Vec[]
}

/** 鋪好的地。尋路的快取認的是 floor 這個陣列，所以一種場地只鋪一次 */
export function lay(decks: readonly Deck[]): Pick<ArenaDef, 'floor' | 'zones'> {
	return {
		floor: decks.map(({ at, ladders }) => (ladders ? { ...at, ladders } : at)),
		zones: decks.flatMap(({ ladders: _, name, ...rest }) => (name ? [{ ...rest, name }] : [])),
	}
}
/** 同樣的地，拿掉加成與掩護，只留高低：教學用 */
export const plain = (decks: readonly Deck[]): Deck[] =>
	decks.map(({ id, name, at, y, ladders }) => ({ id, name, at, y, ladders }))
