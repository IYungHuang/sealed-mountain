// 地面自己的行為：站著會怎樣、每回合怎麼變。每一種是一個類別；之後的藤蔓、毒沼、氣流都加在這裡。
import { type ReactionType, type Surface, touching } from './surfaces.js'

/** 被油助燃的火燒幾回合 */
export const OIL_FIRE_TURNS = 3
/** 油火每回合往外擴多少，最大到多大 */
export const SPREAD_STEP = 0.6
export const SPREAD_MAX = 2.7

/** 根鬚喝了水長多大、最大到多大、撐幾回合 */
export const BLOOM_STEP = 0.6
export const BLOOM_MAX = 2.4
export const BLOOM_TURNS = 3

/** 一塊油或根鬚燒成的火 */
export const oilFire = (s: Surface): Surface => ({
	...s,
	kind: 'fire',
	left: OIL_FIRE_TURNS,
	fed: true,
})

/** 沾在身上的比踩在裡面輕多少 */
const CLING = { hero: 0.5, boss: 1 }

export abstract class GroundBehaviour {
	/** 著火的人踩進去會點著它，起的是哪一種反應；null 是點不著 */
	readonly fuel: ReactionType | null = null
	/** 火舌舔到就整塊燒起來 */
	readonly tinder: boolean = false
	/** 會自己飄：過一回合碰到火就起反應 */
	readonly drifts: boolean = false
	/** 魔王出手後，站在上面的人與腳邊的魔王各掉多少血 */
	hero(_s: Surface): number {
		return 0
	}
	boss(_s: Surface): number {
		return 0
	}
	/** 沾在身上每回合掉多少血；人會拍掉，巨人不會 */
	worn(build: 'hero' | 'boss', s: Surface): number {
		return this[build](s) * CLING[build]
	}
	/** 新放的 now 幾乎疊在同一種的 same 上，併成什麼樣子 */
	meld(now: Surface, _same: readonly Surface[]): Surface {
		return now
	}
	/** 過一回合：回傳自己的新樣子。list 是這一刻的全部地面 */
	age(s: Surface, _list: readonly Surface[]): Surface {
		return s
	}
	/** 變化之後碰到 other，會把它變成什麼；null 是沒影響 */
	reach(_s: Surface, _other: Surface): Surface | null {
		return null
	}
	/** 被風捲起來時起哪一種反應；捲走之後地上就沒了 */
	readonly whips: ReactionType | null = null
	/** 被風吹：變成什麼、移動多遠；null 是散掉。水貼著地，吹不動 */
	blown(s: Surface, _force: number): { surface: Surface; far: number } | null {
		return { surface: s, far: 0 }
	}
}

class Fire extends GroundBehaviour {
	override hero(s: Surface): number {
		return s.fed ? 14 : 10
	}
	override boss(s: Surface): number {
		return s.fed ? 10 : 7
	}
	/** 油火上再放一把火，不會變小 */
	override meld(now: Surface, same: readonly Surface[]): Surface {
		const big = same.find((o) => o.fed)
		return big && !now.fed ? big : now
	}
	/** 有油才會往外燒；旁邊的水與冰擋得住火勢 */
	override age(s: Surface, list: readonly Surface[]): Surface {
		if (!s.fed) return s
		const next = { ...s, r: Math.min(SPREAD_MAX, s.r + SPREAD_STEP) }
		const stop = list.some((o) => (o.kind === 'water' || o.kind === 'ice') && touching(next, o))
		return stop ? s : next
	}
	override reach(_s: Surface, other: Surface): Surface | null {
		return GROUND[other.kind].tinder ? oilFire(other) : null
	}
	/** 火勢往下風處竄；有油助燃的越吹越旺 */
	override blown(s: Surface, force: number): { surface: Surface; far: number } {
		const r = s.fed ? Math.min(SPREAD_MAX, s.r + 0.3) : s.r
		return { surface: { ...s, r }, far: force * 0.5 }
	}
}
class Still extends GroundBehaviour {}
/** 冰面：風一颳就碎成冰屑捲走 */
class Ice extends GroundBehaviour {
	override readonly whips = 'squall'
}
class Steam extends GroundBehaviour {
	override blown(): null {
		return null
	}
}
/** 風把油面推開的幅度，最大到多大 */
const SMEAR = { step: 0.4, max: 2.3 }
class Oil extends GroundBehaviour {
	override readonly fuel = 'blast'
	override readonly tinder = true
	/** 油不會走，只會被推得更薄更開 */
	override blown(s: Surface): { surface: Surface; far: number } {
		const r = Math.max(s.r, Math.min(SMEAR.max, s.r + SMEAR.step))
		return { surface: r === s.r ? s : { ...s, r }, far: 0 }
	}
}
/** 根鬚：站在裡面會被纏住，見 status.ts 的 Snared。不傷人，但一點就著 */
class Root extends GroundBehaviour {
	override readonly fuel = 'wildfire'
	override readonly tinder = true
	/** 已經長大的不會因為再種一次而縮回去 */
	override meld(now: Surface, same: readonly Surface[]): Surface {
		const all = [now, ...same]
		return {
			...now,
			r: Math.max(...all.map((s) => s.r)),
			left: Math.max(...all.map((s) => s.left)),
		}
	}
}

/** 一處最多疊幾份毒 */
export const DOSE_MAX = 5
/** 一份毒每回合掉多少血 */
const VENOM = { hero: 3, boss: 4 }
/** 毒氣：踩在裡面不會當場掉血，而是一份份積在身上；遇火全部炸開 */
class Poison extends GroundBehaviour {
	override readonly fuel = 'burst'
	override readonly drifts = true
	override worn(build: 'hero' | 'boss', s: Surface): number {
		return VENOM[build] * (s.dose ?? 1)
	}
	override meld(now: Surface, same: readonly Surface[]): Surface {
		const all = [now, ...same]
		const rooted = same.find((s) => s.rooted)
		return {
			...(rooted ?? now),
			r: Math.max(...all.map((s) => s.r)),
			left: Math.max(...all.map((s) => s.left)),
			dose: Math.min(
				DOSE_MAX,
				all.reduce((n, s) => n + (s.dose ?? 1), 0),
			),
		}
	}
	/** 吹遠了就變淡，淡到沒有；從地縫冒的不會離開地縫 */
	override blown(s: Surface, force: number): { surface: Surface; far: number } | null {
		const dose = (s.dose ?? 1) - 1
		if (s.rooted) return { surface: s, far: 0 }
		return dose > 0 ? { surface: { ...s, dose }, far: force * 0.7 } : null
	}
}

const still = new Still()
export const GROUND: Record<Surface['kind'], GroundBehaviour> = {
	fire: new Fire(),
	water: still,
	oil: new Oil(),
	ice: new Ice(),
	poison: new Poison(),
	wood: new Root(),
	steam: new Steam(),
}

/** 過一回合。lit：這次被燒過去的有幾塊；剛燒起來的下一回合才會再往外燒 */
export function ageGround(list: readonly Surface[]): { list: Surface[]; lit: number } {
	const alive = list.map((s) => ({ ...s, left: s.left - 1 })).filter((s) => s.left > 0)
	const grown = alive.map((s) => GROUND[s.kind].age(s, alive))
	let lit = 0
	const out = grown.map((s) => {
		for (const o of grown) {
			// 火舌會舔過去：邊緣碰到就算
			if (o === s || !touching(o, s, o.r + s.r + 0.1)) continue
			const next = GROUND[o.kind].reach(o, s)
			if (!next) continue
			lit += 1
			return next
		}
		return s
	})
	return { list: out, lit }
}
