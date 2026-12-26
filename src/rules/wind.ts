// 風：場地的力，不是元素。每回合吹哪個方向、把人與地上的東西推到哪，都在這裡；預覽、AI 與結算問同一份。
import {
	coverFor,
	dist,
	HERO_GAP,
	HERO_R,
	nearestSpot,
	onFloor,
	radiusOf,
	type Rect,
	type Solid,
	type Vec,
	walled,
} from './arena.js'
import type { ArenaDef } from './bossdata.js'
import { GROUND } from './ground.js'
import type { PropState } from './props.js'
import { pour } from './reactions.js'
import type { Element, Reaction, Surface } from './surfaces.js'

/** 往哪個角度吹（和 angleFrom 同一種），把一般人推多遠（公尺） */
export interface Gust {
	angle: number
	force: number
}
/** 場地資料裡的寫法。房間會送到前端，所以只存資料，行為在下面的類別 */
export interface GaleSpec {
	kind: 'rota'
	/** 依序輪流；force 0 是這回合沒風 */
	gusts: readonly Gust[]
}
abstract class Gale {
	constructor(protected readonly gusts: readonly Gust[]) {}
	/** 第幾回合吹什麼；start 是 0～1 的亂數，整場相同 */
	abstract at(turn: number, start: number): Gust | null
}
/** 照順序輪，從哪一個開始每場不同 */
class Rota extends Gale {
	at(turn: number, start: number): Gust | null {
		const n = this.gusts.length
		const gust = this.gusts[(turn - 1 + Math.floor(start * n)) % n]
		return gust.force > 0 ? gust : null
	}
}
const GALES: Record<GaleSpec['kind'], new (gusts: readonly Gust[]) => Gale> = { rota: Rota }
export const gustAt = (spec: GaleSpec, turn: number, start: number): Gust | null =>
	new GALES[spec.kind](spec.gusts).at(turn, start)

/** 抓得到繫繩點的距離 */
export const ROPE_REACH = 1
/** 掉下去：扣多少血、下回合少幾點。人掛在繩上被拉回來，不會直接沒命 */
export const FALL_DMG = 14
export const FALL_TAX = 2

/** 手上搧的風：從 from 吹向 to，前後左右多寬（公尺） */
const DRAFT = { past: 1.6, half: 1.1 }
/** 這一點在不在手搧的風裡。r：那塊東西多大，蓋到一半就算 */
export function inDraft(from: Vec, to: Vec, at: Vec, r = 0): boolean {
	const far = dist(from, to) || 1
	const s = (to.x - from.x) / far
	const c = (to.z - from.z) / far
	const x = at.x - from.x
	const z = at.z - from.z
	const along = x * s + z * c
	return along > 0 && along < far + DRAFT.past && Math.abs(x * c - z * s) < DRAFT.half + r / 2
}
/** 迎面一陣風最多讓人轉過多少（弧度），再照風的抗性打折 */
export const TURNED_BY = 1.2
/** 本來朝 facing，風從 from 那一側來：背過去之後朝哪 */
export function averted(facing: number, from: number, resist: number): number {
	const off = Math.atan2(Math.sin(facing - from), Math.cos(facing - from))
	const room = Math.PI - Math.abs(off)
	const next = facing + (off < 0 ? -1 : 1) * Math.min(room, TURNED_BY * (1 - resist))
	return Math.atan2(Math.sin(next), Math.cos(next))
}

export type Hold = 'rope' | 'lee'
/** 站在這裡吹不吹得動：抓著繩子，或上風處有東西擋著 */
export function holdAt(
	def: Pick<ArenaDef, 'moorings'>,
	props: readonly PropState[],
	at: Vec,
	{ angle }: Gust,
): Hold | null {
	if (def.moorings?.some((m) => dist(m, at) <= ROPE_REACH)) return 'rope'
	const upwind = { x: at.x - Math.sin(angle) * 30, z: at.z - Math.cos(angle) * 30 }
	return coverFor(props, upwind, at) >= 0 ? 'lee' : null
}

export interface Shove {
	/** 停在哪；掉下去的是離開地面的那一點 */
	at: Vec
	fell: boolean
}
const STEP = 0.1
const within = (r: Rect, p: Vec): boolean => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1
/** 從 from 被推出去會停在哪。外面是懸空就掉下去，是牆、台階、東西或人就停住 */
export function shove(
	def: Pick<ArenaDef, 'floor' | 'drops'>,
	solids: readonly Solid[],
	others: readonly Vec[],
	from: Vec,
	{ angle, force }: Gust,
): Shove {
	const s = Math.sin(angle)
	const c = Math.cos(angle)
	let at: Vec = { x: from.x, z: from.z }
	const n = Math.round(force / STEP)
	for (let i = 1; i <= n; i++) {
		const p = { x: from.x + s * STEP * i, z: from.z + c * STEP * i }
		if (!onFloor(def.floor, p)) {
			const open = def.drops?.some((r) => onFloor([r], p))
			if (open) return { at: p, fell: true }
			break
		}
		// 高台的邊是立面，從下面推不上去
		if (def.floor.some((r) => walled(r) && within(r, p) && !within(r, at))) break
		const into = (o: Vec, r: number) => dist(o, p) < r && dist(o, p) < dist(o, at)
		if (solids.some((o) => o.standing && into(o, radiusOf(o) + HERO_R))) break
		if (others.some((o) => into(o, HERO_GAP))) break
		at = p
	}
	const moved = dist(at, from) > STEP
	return { at: moved ? nearestSpot(def.floor, solids, others, at) : from, fell: false }
}
/** 掉下去的人從哪裡被拉上來：最近、站得下的繫繩點 */
export function haulSpot(
	def: Pick<ArenaDef, 'floor' | 'moorings' | 'start'>,
	solids: readonly Solid[],
	others: readonly Vec[],
	from: Vec,
): Vec {
	const posts = [...(def.moorings?.length ? def.moorings : def.start)]
	const post = posts.reduce((a, b) => (dist(b, from) < dist(a, from) ? b : a))
	return nearestSpot(def.floor, solids, others, post)
}

/** 捲起來的碎屑飛多遠（占風力幾成）、散得多開 */
const WHIPPED = { far: 0.4, wider: 0.4 }
/** 地上的東西被吹走：每一塊照自己的脾氣移動，吹到別的東西上就起反應 */
export function waft(
	list: readonly Surface[],
	gustOn: (s: Surface) => Gust | null,
	/** 吹到這裡是第幾層；null 是吹出場外 */
	place: (at: Vec) => number | null,
): { list: Surface[]; reactions: Reaction[] } {
	let out = [...list]
	const reactions: Reaction[] = []
	for (const s of list) {
		const gust = gustOn(s)
		// 前面吹過來的可能已經把它用掉
		if (!gust || !out.includes(s)) continue
		const { whips } = GROUND[s.kind]
		if (whips) {
			out = out.filter((o) => o !== s)
			const far = gust.force * WHIPPED.far
			reactions.push({
				type: whips,
				x: s.x + Math.sin(gust.angle) * far,
				z: s.z + Math.cos(gust.angle) * far,
				r: s.r + WHIPPED.wider,
				level: s.level,
			})
			continue
		}
		const next = GROUND[s.kind].blown(s, gust.force)
		if (next && !next.far && next.surface === s) continue
		out = out.filter((o) => o !== s)
		if (!next) continue
		const at = {
			x: s.x + Math.sin(gust.angle) * next.far,
			z: s.z + Math.cos(gust.angle) * next.far,
		}
		const level = place(at)
		if (level === null) continue
		const met = pour(out, { ...next.surface, ...at, level, kind: s.kind as Element })
		out = met.list
		reactions.push(...met.reactions)
	}
	return { list: out, reactions }
}
