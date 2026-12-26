// 地上的元素：一塊塊圓形的火、水、油、冰與蒸汽。碰在一起的反應在 reactions.ts。前端預覽直接用同一份。
import { dist, type Vec } from './arena.js'

export type Element = 'fire' | 'water' | 'oil' | 'ice' | 'poison' | 'wood'
export interface Surface extends Vec {
	id: number
	kind: Element | 'steam'
	r: number
	/** 在高台上。上下兩層互不影響 */
	level: number
	/** 還會撐過幾次魔王出手 */
	left: number
	/** 有油助燃：燒得更旺、更久，還會往外蔓延 */
	fed?: boolean
	/** 有多濃，一份一份往上疊；沒寫就是不分濃淡 */
	dose?: number
	/** 從地底冒出來的：不會被後來的擠掉 */
	rooted?: boolean
	/** 誰放的；魔王留下的是空字串 */
	by: string
}
/** 反應發生的地方。blast 爆燃、burst 毒爆、flare 助燃、steam 蒸汽、freeze 凍結、wildfire 野火、bloom 茂生、squall 冰暴 */
export type ReactionType =
	'blast' | 'burst' | 'flare' | 'steam' | 'freeze' | 'wildfire' | 'bloom' | 'squall'
export interface Reaction extends Vec {
	type: ReactionType
	/** 用掉了幾份；沒寫就是不分濃淡 */
	dose?: number
	r: number
	level: number
}

/** 發生在身上的反應：不必說在哪裡 */
export type Flash = Pick<Reaction, 'type' | 'dose'>

export const SURFACE_R = 1.5
export const SURFACE_TURNS = 2
export const MAX_SURFACES = 10
/** 爆燃波及的範圍比油面大多少 */
export const BLAST_REACH = 0.5

export const inSurface = (s: Surface, p: Vec, level: number): boolean =>
	s.level === level && dist(s, p) < s.r
export const standingIn = (
	list: readonly Surface[],
	kind: Surface['kind'],
	p: Vec,
	level: number,
): boolean => list.some((s) => s.kind === kind && inSurface(s, p, level))

/** 太多了就讓最舊的先消失 */
export function trim(list: readonly Surface[]): Surface[] {
	let extra = list.filter((s) => !s.rooted).length - MAX_SURFACES
	return list.filter((s) => !!s.rooted || extra-- <= 0)
}

/** 兩塊疊在一起。邊緣稍微沾到不算，看起來明顯疊著才算；within 可改成圓心距離 */
export const touching = (a: Surface, b: Surface, within = a.r + b.r - 0.4): boolean =>
	a.level === b.level && dist(a, b) < within

/** 一段路有多長壓在冰上 */
export function icyLength(
	list: readonly Surface[],
	from: Vec,
	path: readonly Vec[],
	level: (p: Vec) => number,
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
			if (ice.some((s) => inSurface(s, p, level(p)))) sum += len / n
		}
		at = b
	}
	return sum
}
