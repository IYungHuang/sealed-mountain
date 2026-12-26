// 場地幾何：走位、路徑、攻擊範圍、掩體。伺服器、AI、模擬與前端預覽共用，不可依賴 node。
// 座標沿用舞台：x 橫向、z 縱深，魔王在 -z。角度以魔王正前方（+z）為 0，往 +x 為正。

import { propOf, type PropState, shelterOf } from './props.js'

export interface Vec {
	x: number
	z: number
}
export interface Rect {
	x0: number
	x1: number
	z0: number
	z1: number
	/** 圍起來的地：只能從這幾點上下 */
	ladders?: readonly Vec[]
	/** 離地多高（公尺）；沒寫是地面 */
	y?: number
}

/** 站在地上、會佔位置的敵人：不能穿過，也不能站進去 */
export interface Body extends Vec {
	body: number
	standing: true
}
/** 擋路的東西 */
export type Solid = PropState | Body

export type Shape =
	/** 以魔王為圓心的環帶 */
	| { type: 'ring'; from: number; to: number }
	/** 從魔王射出的直條；far 是多長，沒寫就到底 */
	| { type: 'beam'; angle: number; half: number; far?: number }
	/** 地面上的圓；從天而降，掩體擋不住 */
	| { type: 'disc'; x: number; z: number; r: number }
	/** 地面上的一塊長方形，hx、hz 是半寬；從天而降，掩體擋不住 */
	| { type: 'slab'; x: number; z: number; hx: number; hz: number }
	/** 點名某個人，站哪都躲不掉 */
	| { type: 'mark'; uid: string }

export const HERO_R = 0.42
/** 兩人最近能站多近 */
export const HERO_GAP = 0.9
/** 一般人 1 行動點走多遠 */
export const STRIDE = 2.4

export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.z - b.z)
/** 兩個角度差多少，0～π */
export const turnBetween = (a: number, b: number): number => {
	const d = Math.abs(a - b)
	return d > Math.PI ? Math.abs(2 * Math.PI - d) : d
}
export const angleFrom = (boss: Vec, p: Vec): number => Math.atan2(p.x - boss.x, p.z - boss.z)

/** 點到線段的距離，與落在線段上的比例 */
export function segment(a: Vec, b: Vec, p: Vec): { d: number; k: number } {
	const dx = b.x - a.x
	const dz = b.z - a.z
	const len = dx * dx + dz * dz
	const k = len ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / len)) : 0
	return { d: Math.hypot(a.x + dx * k - p.x, a.z + dz * k - p.z), k }
}

export function inShape(shape: Shape, boss: Vec, p: Vec, uid = ''): boolean {
	switch (shape.type) {
		case 'ring': {
			const d = dist(boss, p)
			return d >= shape.from && d < shape.to
		}
		case 'beam': {
			const dx = p.x - boss.x
			const dz = p.z - boss.z
			const s = Math.sin(shape.angle)
			const c = Math.cos(shape.angle)
			const along = dx * s + dz * c
			return along > 0 && along < (shape.far ?? Infinity) && Math.abs(dx * c - dz * s) < shape.half
		}
		case 'disc':
			return dist(shape, p) < shape.r
		case 'slab':
			return Math.abs(p.x - shape.x) < shape.hx && Math.abs(p.z - shape.z) < shape.hz
		case 'mark':
			return shape.uid === uid
	}
}
export const inAny = (shapes: readonly Shape[], boss: Vec, p: Vec, uid = ''): boolean =>
	shapes.some((s) => inShape(s, boss, p, uid))

/** 這個範圍靠玩家那一側、離邊 inset 的地方，畫面拿來放標記。點名的沒有固定位置，算在敵人身前 */
export function brinkOf(s: Shape, boss: Vec, inset = 1): Vec {
	if (s.type === 'disc') return { x: s.x, z: s.z + Math.max(0, s.r - inset) }
	if (s.type === 'slab') return { x: s.x, z: s.z + Math.max(0, s.hz - inset) }
	if (s.type === 'mark') return { x: boss.x, z: boss.z + 2 }
	const a = s.type === 'beam' ? s.angle : 0
	const d = s.type === 'beam' ? 6 : (s.from + Math.min(s.to, 12)) / 2 + 0.8
	return { x: boss.x + Math.sin(a) * d, z: boss.z + Math.cos(a) * d }
}
/** 從頭上來的，躲在東西後面沒有用 */
export const fromAbove = (s: Shape): boolean =>
	s.type === 'disc' || s.type === 'slab' || s.type === 'mark'

/** 哪一個替他擋刀；沒有則 -1。打不打得到、擋不擋得住由呼叫端先判斷 */
export function coverFor(props: readonly PropState[], boss: Vec, p: Vec): number {
	return props.findIndex((c) => {
		const { radius } = propOf(c)
		if (!c.standing || dist(c, p) > shelterOf(c)) return false
		const s = segment(boss, p, c)
		return s.d < radius + 0.2 && s.k < 1
	})
}

export function onFloor(floor: readonly Rect[], p: Vec): boolean {
	return floor.some((r) => p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1)
}
export const radiusOf = (c: Solid): number => ('body' in c ? c.body : propOf(c).radius)
const blockR = (c: Solid) => radiusOf(c) + HERO_R
const blocked = (props: readonly Solid[], a: Vec, b: Vec): Solid | undefined =>
	props.find((c) => c.standing && segment(a, b, c).d < blockR(c) - 1e-6)

/** 圍起來的地的邊線：踩得到，但不算在裡面，停在這裡會走不出來 */
const onRim = (r: Rect, p: Vec): boolean =>
	((p.x === r.x0 || p.x === r.x1) && p.z >= r.z0 && p.z <= r.z1) ||
	((p.z === r.z0 || p.z === r.z1) && p.x >= r.x0 && p.x <= r.x1)

/** 能不能停在這裡 */
export function canStand(
	floor: readonly Rect[],
	props: readonly Solid[],
	others: readonly Vec[],
	p: Vec,
): boolean {
	return (
		onFloor(floor, p) &&
		!props.some((c) => c.standing && dist(c, p) < blockR(c)) &&
		!floor.some((r) => r.ladders && (onRim(r, p) || r.ladders.some((l) => dist(l, p) < 0.45))) &&
		!others.some((o) => dist(o, p) < HERO_GAP)
	)
}

/** 圍起來的地（高台）只能從梯子進出；其餘相鄰的地可以自由穿過 */
const inside = (r: Rect, p: Vec): boolean => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1
const same = (a: Vec, b: Vec): boolean => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.z - b.z) < 1e-6
const onLadder = (r: Rect, p: Vec): boolean => !!r.ladders?.some((l) => same(l, p))

/** 這一小段路是不是全程踩在地上、沒撞石柱、沒翻過圍起來的邊 */
function clear(floor: readonly Rect[], props: readonly Solid[], a: Vec, b: Vec): boolean {
	if (blocked(props, a, b)) return false
	const n = Math.ceil(dist(a, b) / 0.15)
	for (let i = 1; i < n; i++) {
		const p = { x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n }
		if (!onFloor(floor, p)) return false
		for (const r of floor) {
			if (!r.ladders) continue
			const mine = inside(r, p)
			if (!onLadder(r, a) && inside(r, a) !== mine) return false
			if (!onLadder(r, b) && inside(r, b) !== mine) return false
		}
	}
	return true
}

/** 轉彎點：石柱周圍、兩塊地相接的邊、梯子 */
function corners(floor: readonly Rect[], props: readonly Solid[]): Vec[] {
	const out: Vec[] = []
	for (const c of props)
		if (c.standing)
			for (let i = 0; i < 12; i++) {
				const a = (i / 12) * Math.PI * 2
				const r = blockR(c) + 0.12
				out.push({ x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r })
			}
	floor.forEach((r, i) => {
		if (r.ladders) out.push(...r.ladders)
		for (const q of floor.slice(i + 1)) {
			if (r.ladders || q.ladders) continue
			const x0 = Math.max(r.x0, q.x0)
			const x1 = Math.min(r.x1, q.x1)
			const z0 = Math.max(r.z0, q.z0)
			const z1 = Math.min(r.z1, q.z1)
			if (x0 > x1 || z0 > z1) continue
			for (const k of [0.1, 0.5, 0.9]) out.push({ x: x0 + (x1 - x0) * k, z: z0 + (z1 - z0) * k })
		}
	})
	// 卡在別的東西裡面的點永遠走不到
	return out.filter((p) => onFloor(floor, p) && !blocked(props, p, p))
}

/** 兩塊地接不接得起來：圍起來的只認梯子 */
function joined(a: Rect, b: Rect): boolean {
	const steps = [...(a.ladders ?? []), ...(b.ladders ?? [])]
	if (steps.length) return steps.some((p) => onFloor([a], p) && onFloor([b], p))
	return a.x0 <= b.x1 && b.x0 <= a.x1 && a.z0 <= b.z1 && b.z0 <= a.z1
}
const isles = new WeakMap<readonly Rect[], number[]>()
/** 每塊地屬於第幾座互不相通的平台 */
function islesOf(floor: readonly Rect[]): number[] {
	let out = isles.get(floor)
	if (out) return out
	const mark = floor.map(() => -1)
	let n = 0
	floor.forEach((_, i) => {
		if (mark[i] >= 0) return
		const queue = [i]
		mark[i] = n
		for (let k = queue.pop(); k !== undefined; k = queue.pop())
			floor.forEach((r, j) => {
				if (mark[j] >= 0 || !joined(floor[k!], r)) return
				mark[j] = n
				queue.push(j)
			})
		n += 1
	})
	isles.set(floor, (out = mark))
	return out
}
/** 從 from 出發，不管路上擋著什麼，走得到的那些地 */
export function landOf(floor: readonly Rect[], from: Vec): readonly Rect[] {
	const all = islesOf(floor)
	if (all.every((n) => n === 0)) return floor
	const own = new Set(all.filter((_, i) => onFloor([floor[i]], from)))
	return floor.filter((_, i) => own.has(all[i]))
}

/** 一種擺法的轉彎點，以及兩兩之間走不走得通（算過才記） */
interface Web {
	turns: Vec[]
	open: Map<number, boolean>
}
const WEBS_KEPT = 48
const webs = new WeakMap<readonly Rect[], Map<string, Web>>()
/** 同一種擺法只算一次：AI 一個決定要找上百條路 */
function webOf(floor: readonly Rect[], props: readonly Solid[]): Web {
	let kept = webs.get(floor)
	if (!kept) webs.set(floor, (kept = new Map()))
	const key = props
		.map((c) => (c.standing ? `${'body' in c ? c.body : c.kind},${c.x},${c.z}` : ''))
		.join(';')
	let web = kept.get(key)
	if (!web) {
		if (kept.size >= WEBS_KEPT) kept.delete(kept.keys().next().value!)
		kept.set(key, (web = { turns: corners(floor, props), open: new Map() }))
	}
	return web
}

/** 走得到的最短路（起點不含在內）；可從隊友身旁穿過。走不到回傳 null */
export function findPath(
	floor: readonly Rect[],
	props: readonly Solid[],
	from: Vec,
	to: Vec,
): Vec[] | null {
	if (clear(floor, props, from, to)) return [to]
	const web = webOf(floor, props)
	const at = [from, ...web.turns, to]
	const goal = at.length - 1
	const open = (i: number, k: number): boolean => {
		if (i === 0 || k === goal) return clear(floor, props, at[i], at[k])
		const id = i * at.length + k
		let ok = web.open.get(id)
		if (ok === undefined) web.open.set(id, (ok = clear(floor, props, at[i], at[k])))
		return ok
	}
	const cost = at.map(() => Infinity)
	const back = at.map(() => -1)
	const done = at.map(() => false)
	cost[0] = 0
	for (;;) {
		let i = -1
		for (let k = 0; k < at.length; k++)
			if (!done[k] && cost[k] < Infinity && (i < 0 || cost[k] < cost[i])) i = k
		if (i < 0) return null
		if (i === goal) break
		done[i] = true
		for (let k = 1; k < at.length; k++) {
			const c = cost[i] + dist(at[i], at[k])
			if (done[k] || c >= cost[k] || !open(i, k)) continue
			cost[k] = c
			back[k] = i
		}
	}
	const path: Vec[] = []
	for (let i = goal; i > 0; i = back[i]) path.unshift(at[i])
	return path
}
export function pathLength(from: Vec, path: readonly Vec[]): number {
	let at = from
	let n = 0
	for (const p of path) {
		n += dist(at, p)
		at = p
	}
	return n
}
/** 走這麼遠要花幾點；spare 是上一步沒走完的距離，stride 是一點走多遠 */
export const moveCost = (length: number, spare: number, stride: number): number =>
	Math.max(0, Math.ceil((length - spare) / stride - 1e-6))

/** 被推擠或拉扯時，找最近能站的位置 */
export function nearestSpot(
	floor: readonly Rect[],
	props: readonly Solid[],
	others: readonly Vec[],
	p: Vec,
): Vec {
	if (canStand(floor, props, others, p)) return p
	for (let r = 0.3; r < 8; r += 0.3)
		for (let i = 0; i < 16; i++) {
			const a = (i / 16) * Math.PI * 2
			const q = { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r }
			if (canStand(floor, props, others, q)) return q
		}
	return p
}
