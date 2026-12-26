// 場地由一塊塊地拼成。每塊只寫一次：能走的範圍、高度、從哪裡上下、站在上面的好處與代價。
// 規則核心用的 floor 與 zones 由這裡產生，兩邊不會對不上。
// over 的地疊在別塊上面：下面那塊照樣鋪滿，站在重疊處的人算在上面這一層，敵人從底下走；梯口要踩得到下面那塊。
import type { Vec } from './arena.js'
import type { ArenaDef, Zone } from './bossdata.js'
import { linkOf, type LinkSpec } from './links.js'
import type { Plot } from './outline.js'

export interface Deck extends Omit<Zone, 'at' | 'name'> {
	/** 沒有名字的就是普通地面，不算一個區 */
	name?: string
	at: Plot
	/** 圍起來的地：只能從這幾點上下。沒寫就是和旁邊的地直接相通 */
	ladders?: readonly Vec[]
	/** 從哪幾條石階或坡道上下。底下的地照樣鋪滿，佔掉的那塊由 lay() 圍起來 */
	links?: readonly LinkSpec[]
}

/** 鋪好的地。尋路的快取認的是 floor 這個陣列，所以一種場地只鋪一次 */
export function lay(list: readonly Deck[]): Pick<ArenaDef, 'floor' | 'zones'> {
	// 疊在上面的排前面，越高越前面：問「這裡是哪一塊」時先問到最上層
	const top = list.filter((d) => d.over).sort((a, b) => (b.y ?? 0) - (a.y ?? 0))
	const decks = [...top, ...list.filter((d) => !d.over)]
	return {
		floor: [
			...decks.flatMap(({ links = [] }) =>
				links.map((l) => ({ ...linkOf(l).footprint(), shut: true })),
			),
			...decks.map(({ at, ladders, links, y }) =>
				ladders || links
					? { ...at, y, ...(ladders ? { ladders } : {}), ...(links ? { links } : {}) }
					: at,
			),
		],
		zones: decks.flatMap(({ ladders: _, links: __, name, ...rest }) =>
			name ? [{ ...rest, name }] : [],
		),
	}
}
/** 同樣的地，拿掉加成與掩護，只留高低：教學用 */
export const plain = (decks: readonly Deck[]): Deck[] =>
	decks.map(({ id, name, at, y, ladders, links, over }) => ({
		id,
		name,
		at,
		y,
		ladders,
		links,
		over,
	}))
