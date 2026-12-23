// 地面自己的行為：站著會怎樣、每回合怎麼變。每一種是一個類別；之後的藤蔓、毒沼、氣流都加在這裡。
import { type Surface, touching } from './surfaces.js'

/** 被油助燃的火燒幾回合 */
export const OIL_FIRE_TURNS = 3
/** 油火每回合往外擴多少，最大到多大 */
export const SPREAD_STEP = 0.6
export const SPREAD_MAX = 2.7

/** 一塊油燒成的火 */
export const oilFire = (s: Surface): Surface => ({
	...s,
	kind: 'fire',
	left: OIL_FIRE_TURNS,
	fed: true,
})

export abstract class GroundBehaviour {
	/** 魔王出手後，站在上面的人與腳邊的魔王各掉多少血 */
	hero(_s: Surface): number {
		return 0
	}
	boss(_s: Surface): number {
		return 0
	}
	/** 過一回合：回傳自己的新樣子。list 是這一刻的全部地面 */
	age(s: Surface, _list: readonly Surface[]): Surface {
		return s
	}
	/** 變化之後碰到 other，會把它變成什麼；null 是沒影響 */
	reach(_s: Surface, _other: Surface): Surface | null {
		return null
	}
}

class Fire extends GroundBehaviour {
	override hero(s: Surface): number {
		return s.fed ? 14 : 10
	}
	override boss(s: Surface): number {
		return s.fed ? 10 : 7
	}
	/** 有油才會往外燒；旁邊的水與冰擋得住火勢 */
	override age(s: Surface, list: readonly Surface[]): Surface {
		if (!s.fed) return s
		const next = { ...s, r: Math.min(SPREAD_MAX, s.r + SPREAD_STEP) }
		const stop = list.some((o) => (o.kind === 'water' || o.kind === 'ice') && touching(next, o))
		return stop ? s : next
	}
	override reach(_s: Surface, other: Surface): Surface | null {
		return other.kind === 'oil' ? oilFire(other) : null
	}
}
class Still extends GroundBehaviour {}

const still = new Still()
export const GROUND: Record<Surface['kind'], GroundBehaviour> = {
	fire: new Fire(),
	water: still,
	oil: still,
	ice: still,
	steam: still,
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
