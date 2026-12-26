// 高度分層。地面是 0，每往上一層樓加 1；地上的元素、攀爬、搆不搆得著都問「第幾層」，不問「是不是高處」。
import type { Vec } from './arena.js'
import type { ArenaDef, Zone } from './bossdata.js'

/** 一層多高（公尺） */
export const STOREY = 1.5
export const storeyOf = (y = 0): number => Math.max(0, Math.round(y / STOREY))

type Heights = Pick<ArenaDef, 'zones'>
/** 站在哪一區。疊在上面的排在前面，見 decks.ts 的 on */
export const zoneAt = (def: Heights, p: Vec): Zone | undefined =>
	def.zones.find((z) => p.x >= z.at.x0 && p.x <= z.at.x1 && p.z >= z.at.z0 && p.z <= z.at.z1)
/** 這裡離地多高（公尺） */
export const heightAt = (def: Heights, p: Vec): number => zoneAt(def, p)?.y ?? 0
/** 這裡是第幾層 */
export const levelAt = (def: Heights, p: Vec): number => storeyOf(heightAt(def, p))
