// 地上的元素：一塊塊圓形的火、水、油、冰與蒸汽，以及碰在一起時的反應。純函式，前端預覽直接用同一份。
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
	/** 誰放的；魔王留下的是空字串 */
	by: string
}
/** 反應發生的地方。blast 爆燃、steam 蒸汽、freeze 凍結 */
export interface Reaction extends Vec {
	type: 'blast' | 'steam' | 'freeze'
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

/** 邊緣稍微沾到不算，看起來明顯疊在一起才反應 */
const touch = (a: Surface, b: Surface): boolean => a.high === b.high && dist(a, b) < a.r + b.r - 0.4

/**
 * 放下一塊元素，回傳新的地面與過程中的反應。
 * 火＋油爆燃並燒成火、火＋水兩者消失變蒸汽、水＋冰整片結冰；先放哪個結果都一樣，其餘組合並存。
 * 每次引燃都少一塊油，連環爆一定會停。
 */
export function pour(
	list: readonly Surface[],
	add: Omit<Surface, 'id'>,
): { list: Surface[]; reactions: Reaction[] } {
	let out = [...list]
	let id = list.reduce((n, s) => Math.max(n, s.id), 0)
	const reactions: Reaction[] = []
	const note = (type: Reaction['type'], { x, z, r, high }: Surface) =>
		reactions.push({ type, x, z, r, high })
	const drop = (gone: readonly Surface[]) => (out = out.filter((s) => !gone.includes(s)))
	const queue: Surface[] = [{ ...add, id: ++id }]
	for (let s = queue.shift(); s; s = queue.shift()) {
		const now = s
		const hits = (kind: Surface['kind']) => out.filter((o) => o.kind === kind && touch(o, now))
		const burn = (oil: Surface) => {
			note('blast', oil)
			queue.push({ ...oil, id: ++id, kind: 'fire', left: SURFACE_TURNS })
		}
		if (now.kind === 'oil' && hits('fire').length) {
			burn(now)
			continue
		}
		if (now.kind === 'water') {
			const fires = hits('fire')
			if (fires.length) {
				drop(fires)
				note('steam', now)
				out.push({ ...now, kind: 'steam', left: 1 })
				continue
			}
			if (hits('ice').length) {
				note('freeze', now)
				now.kind = 'ice'
			}
		}
		if (now.kind === 'fire') {
			const oils = hits('oil')
			drop(oils)
			oils.forEach(burn)
			const waters = hits('water')
			if (waters.length) {
				drop(waters)
				for (const w of waters) {
					note('steam', w)
					out.push({ ...w, id: ++id, kind: 'steam', left: 1 })
				}
				continue
			}
		}
		if (now.kind === 'ice')
			for (const w of hits('water')) {
				note('freeze', w)
				drop([w])
				out.push({ ...w, id: ++id, kind: 'ice', left: SURFACE_TURNS })
			}
		// 同一種幾乎疊在一起：換成新的，不累積
		drop(out.filter((o) => o.kind === now.kind && o.high === now.high && dist(o, now) < 0.6))
		out.push(now)
	}
	return { list: out.slice(-MAX_SURFACES), reactions }
}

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
