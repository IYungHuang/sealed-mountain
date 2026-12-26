// 高度分層。地面是 0，每往上一層樓加 1；地上的元素、攀爬、搆不搆得著都問「第幾層」，不問「是不是高處」。
import type { Vec } from './arena.js'
import type { ArenaDef, Zone } from './bossdata.js'

/** 一層多高（公尺） */
export const STOREY = 1.5
export const storeyOf = (y = 0): number => Math.max(0, Math.round(y / STOREY))

type Heights = Pick<ArenaDef, 'zones'>
const inside = ({ at }: Zone, p: Vec): boolean =>
	p.x >= at.x0 && p.x <= at.x1 && p.z >= at.z0 && p.z <= at.z1
/** 站在哪一區。疊在上面的排在前面，見 decks.ts 的 on */
export const zoneAt = (def: Heights, p: Vec): Zone | undefined =>
	def.zones.find((z) => inside(z, p))
/** 這裡離地多高（公尺） */
export const heightAt = (def: Heights, p: Vec): number => zoneAt(def, p)?.y ?? 0
/** 底下那層的地多高。敵人不上樓，永遠踩在這裡 */
export const groundAt = (def: Heights, p: Vec): number =>
	def.zones.find((z) => !z.over && inside(z, p))?.y ?? 0
/** 這裡是第幾層 */
export const levelAt = (def: Heights, p: Vec): number => storeyOf(heightAt(def, p))

const middle = (a: Vec, b: Vec): Vec => ({ x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 })
/** 照這條路走，往上爬的每一段各花幾點，加起來。往下不花 */
export function climbOn(def: Heights, from: Vec, path: readonly Vec[]): number {
	let was = from
	let at = zoneAt(def, from)
	let sum = 0
	for (const next of path) {
		// 梯口在兩層的邊上，看這一段路的中間踩在哪
		const here = zoneAt(def, middle(was, next))
		if (here !== at && storeyOf(here?.y) >= storeyOf(at?.y)) sum += here?.climb ?? 0
		at = here
		was = next
	}
	const end = zoneAt(def, was)
	return end !== at && storeyOf(end?.y) >= storeyOf(at?.y) ? sum + (end?.climb ?? 0) : sum
}
/** 不找路，估計從一區到另一區要爬幾點：一層一層算 */
export const climbBetween = (from?: Zone, to?: Zone): number =>
	from === to ? 0 : (to?.climb ?? 0) * Math.max(1, storeyOf(to?.y) - storeyOf(from?.y))

/** 掉一層樓站得穩；再高，每多一層傷多少 */
export const DROP_HURT = 8
export const dropHurt = (from: number, to: number): number =>
	Math.max(0, storeyOf(from) - storeyOf(to) - 1) * DROP_HURT
