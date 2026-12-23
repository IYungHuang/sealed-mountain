// 地上的元素：一塊塊圓形的火、水、油、冰與蒸汽。碰在一起的反應在 reactions.ts。前端預覽直接用同一份。
import { dist, type Vec } from './arena.js'

export type Element = 'fire' | 'water' | 'oil' | 'ice'
export interface Surface extends Vec {
	id: number
	kind: Element | 'steam'
	r: number
	/** 在高台上。上下兩層互不影響 */
	high: boolean
	/** 還會撐過幾次魔王出手 */
	left: number
	/** 有油助燃：燒得更旺、更久，還會往外蔓延 */
	fed?: boolean
	/** 誰放的；魔王留下的是空字串 */
	by: string
}
/** 反應發生的地方。blast 爆燃、flare 助燃、steam 蒸汽、freeze 凍結 */
export type ReactionType = 'blast' | 'flare' | 'steam' | 'freeze'
export interface Reaction extends Vec {
	type: ReactionType
	r: number
	high: boolean
}

/** 每位英雄帶的兩種元素，自己的兩種就能互相反應：騎士、法師、弓手、聖騎士 */
export const HERO_ELEMENTS: readonly (readonly [Element, Element])[] = [
	['oil', 'fire'],
	['ice', 'water'],
	['fire', 'oil'],
	['water', 'fire'],
]
export const SURFACE_R = 1.5
export const SURFACE_TURNS = 2
export const MAX_SURFACES = 10
/** 爆燃波及的範圍比油面大多少 */
export const BLAST_REACH = 0.5

export const inSurface = (s: Surface, p: Vec, high: boolean): boolean =>
	s.high === high && dist(s, p) < s.r
export const standingIn = (
	list: readonly Surface[],
	kind: Surface['kind'],
	p: Vec,
	high: boolean,
): boolean => list.some((s) => s.kind === kind && inSurface(s, p, high))

/** 兩塊疊在一起。邊緣稍微沾到不算，看起來明顯疊著才算；within 可改成圓心距離 */
export const touching = (a: Surface, b: Surface, within = a.r + b.r - 0.4): boolean =>
	a.high === b.high && dist(a, b) < within

/** 一段路有多長壓在冰上 */
export function icyLength(
	list: readonly Surface[],
	from: Vec,
	path: readonly Vec[],
	high: (p: Vec) => boolean,
): number {
	const ice = list.filter((s) => s.kind === 'ice')
	if (!ice.length) return 0
	let at = from
	let sum = 0
	for (const b of path) {
		const len = dist(at, b)
		const n = Math.ceil(len / 0.1)
		for (let i = 0; i < n; i++) {
			const k = (i + 0.5) / n
			const p = { x: at.x + (b.x - at.x) * k, z: at.z + (b.z - at.z) * k }
			if (ice.some((s) => inSurface(s, p, high(p)))) sum += len / n
		}
		at = b
	}
	return sum
}
