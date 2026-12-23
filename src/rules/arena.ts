// 場地幾何：走位、路徑、攻擊範圍、掩體。伺服器、AI、模擬與前端預覽共用，不可依賴 node。
// 座標沿用舞台：x 橫向、z 縱深，魔王在 -z。角度以魔王正前方（+z）為 0，往 +x 為正。

export interface Vec {
	x: number
	z: number
}
export interface Rect {
	x0: number
	x1: number
	z0: number
	z1: number
	/** 有梯子的地：只能從這一點上下 */
	gate?: Vec
}
/** 可擋刀、可推倒的石柱 */
export interface Pillar extends Vec {
	standing: boolean
}

export type Shape =
	/** 以魔王為圓心的環帶 */
	| { type: 'ring'; from: number; to: number }
	/** 從魔王射出的直條 */
	| { type: 'beam'; angle: number; half: number }
	/** 地面上的圓；從天而降，掩體擋不住 */
	| { type: 'disc'; x: number; z: number; r: number }
	/** 點名某個人，站哪都躲不掉 */
	| { type: 'mark'; uid: string }

export const HERO_R = 0.42
/** 兩人最近能站多近 */
export const HERO_GAP = 0.9
export const PILLAR_R = 0.55
/** 躲在石柱後多近才算有掩護 */
export const COVER_REACH = 2.6
/** 1 行動點走多遠 */
export const STRIDE = 2.4

export const dist = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.z - b.z)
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
			return dx * s + dz * c > 0 && Math.abs(dx * c - dz * s) < shape.half
		}
		case 'disc':
			return dist(shape, p) < shape.r
		case 'mark':
			return shape.uid === uid
	}
}
export const inAny = (shapes: readonly Shape[], boss: Vec, p: Vec, uid = ''): boolean =>
	shapes.some((s) => inShape(s, boss, p, uid))

/** 哪根石柱替他擋刀；沒有則 -1。打不打得到、擋不擋得住由呼叫端先判斷 */
export function coverFor(pillars: readonly Pillar[], boss: Vec, p: Vec): number {
	return pillars.findIndex((c) => {
		if (!c.standing || dist(c, p) > COVER_REACH) return false
		const s = segment(boss, p, c)
		return s.d < PILLAR_R + 0.2 && s.k < 1
	})
}

export function onFloor(floor: readonly Rect[], p: Vec): boolean {
	return floor.some((r) => p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1)
}
const blockR = PILLAR_R + HERO_R
const blocked = (pillars: readonly Pillar[], a: Vec, b: Vec): Pillar | undefined =>
	pillars.find((c) => c.standing && segment(a, b, c).d < blockR - 1e-6)

/** 能不能停在這裡 */
export function canStand(
	floor: readonly Rect[],
	pillars: readonly Pillar[],
	others: readonly Vec[],
	p: Vec,
): boolean {
	return (
		onFloor(floor, p) &&
		!pillars.some((c) => c.standing && dist(c, p) < blockR) &&
		!floor.some((r) => r.gate && dist(r.gate, p) < 0.45) &&
		!others.some((o) => dist(o, p) < HERO_GAP)
	)
}

/** 圍起來的地（高台）只能從梯子進出；其餘相鄰的地可以自由穿過 */
const inside = (r: Rect, p: Vec): boolean => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1
const same = (a: Vec, b: Vec): boolean => Math.abs(a.x - b.x) < 1e-6 && Math.abs(a.z - b.z) < 1e-6

/** 這一小段路是不是全程踩在地上、沒撞石柱、沒翻過圍起來的邊 */
function clear(floor: readonly Rect[], pillars: readonly Pillar[], a: Vec, b: Vec): boolean {
	if (blocked(pillars, a, b)) return false
	const n = Math.ceil(dist(a, b) / 0.15)
	for (let i = 1; i < n; i++) {
		const p = { x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n }
		if (!onFloor(floor, p)) return false
		for (const r of floor) {
			if (!r.gate) continue
			const mine = inside(r, p)
			if (!same(a, r.gate) && inside(r, a) !== mine) return false
			if (!same(b, r.gate) && inside(r, b) !== mine) return false
		}
	}
	return true
}

/** 轉彎點：石柱周圍、兩塊地相接的邊、梯子 */
function corners(floor: readonly Rect[], pillars: readonly Pillar[]): Vec[] {
	const out: Vec[] = []
	for (const c of pillars)
		if (c.standing)
			for (let i = 0; i < 12; i++) {
				const a = (i / 12) * Math.PI * 2
				const r = blockR + 0.12
				out.push({ x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r })
			}
	floor.forEach((r, i) => {
		if (r.gate) out.push(r.gate)
		for (const q of floor.slice(i + 1)) {
			if (r.gate || q.gate) continue
			const x0 = Math.max(r.x0, q.x0)
			const x1 = Math.min(r.x1, q.x1)
			const z0 = Math.max(r.z0, q.z0)
			const z1 = Math.min(r.z1, q.z1)
			if (x0 > x1 || z0 > z1) continue
			for (const k of [0.1, 0.5, 0.9]) out.push({ x: x0 + (x1 - x0) * k, z: z0 + (z1 - z0) * k })
		}
	})
	return out.filter((p) => onFloor(floor, p))
}

/** 走得到的最短路（起點不含在內）；可從隊友身旁穿過。走不到回傳 null */
export function findPath(
	floor: readonly Rect[],
	pillars: readonly Pillar[],
	from: Vec,
	to: Vec,
): Vec[] | null {
	if (clear(floor, pillars, from, to)) return [to]
	const at = [from, ...corners(floor, pillars), to]
	const goal = at.length - 1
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
			if (done[k] || c >= cost[k] || !clear(floor, pillars, at[i], at[k])) continue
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
/** 走這麼遠要花幾點；spare 是上一步沒走完的距離 */
export const moveCost = (length: number, spare: number): number =>
	Math.max(0, Math.ceil((length - spare) / STRIDE - 1e-6))

/** 被推擠或拉扯時，找最近能站的位置 */
export function nearestSpot(
	floor: readonly Rect[],
	pillars: readonly Pillar[],
	others: readonly Vec[],
	p: Vec,
): Vec {
	if (canStand(floor, pillars, others, p)) return p
	for (let r = 0.3; r < 8; r += 0.3)
		for (let i = 0; i < 16; i++) {
			const a = (i / 16) * Math.PI * 2
			const q = { x: p.x + Math.cos(a) * r, z: p.z + Math.sin(a) * r }
			if (canStand(floor, pillars, others, q)) return q
		}
	return p
}
