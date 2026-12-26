// 地塊的外形。長方形只記四邊；別的形狀再多記一圈頂點（edge），四邊就是它的外框。
// 踩不踩得到、離邊多近、怎麼切成三角形，規則與畫面都問這裡，別處不自己比座標。

interface Vec {
	x: number
	z: number
}
/** 一塊地的範圍。edge 沿著邊走一圈，順逆時針都可以，可以凹，不可以自己交叉 */
export interface Plot {
	x0: number
	x1: number
	z0: number
	z1: number
	edge?: readonly Vec[]
}

const NEAR = 1e-6
type Side = readonly [Vec, Vec]

/** 一圈頂點圍成的地 */
export function plot(edge: readonly (readonly [number, number])[]): Plot {
	const xs = edge.map(([x]) => x)
	const zs = edge.map(([, z]) => z)
	return {
		x0: Math.min(...xs),
		x1: Math.max(...xs),
		z0: Math.min(...zs),
		z1: Math.max(...zs),
		edge: edge.map(([x, z]) => ({ x, z })),
	}
}

/** 這塊地的一圈頂點 */
export const ringOf = ({ x0, x1, z0, z1, edge }: Plot): readonly Vec[] =>
	edge ?? [
		{ x: x0, z: z0 },
		{ x: x1, z: z0 },
		{ x: x1, z: z1 },
		{ x: x0, z: z1 },
	]
export const sidesOf = (r: Plot): Side[] => {
	const ring = ringOf(r)
	return ring.map((a, i) => [a, ring[(i + 1) % ring.length]])
}

/** 線段上離 p 最近的一點 */
function onto([a, b]: Side, p: Vec): Vec {
	const dx = b.x - a.x
	const dz = b.z - a.z
	const k = Math.max(
		0,
		Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)),
	)
	return { x: a.x + dx * k, z: a.z + dz * k }
}
const apart = (a: Vec, b: Vec): number => Math.hypot(a.x - b.x, a.z - b.z)
/** 離邊線多遠，不管在裡面還是外面 */
export const toRim = (r: Plot, p: Vec): number =>
	Math.min(...sidesOf(r).map((s) => apart(onto(s, p), p)))

const inBox = (r: Plot, p: Vec): boolean => p.x >= r.x0 && p.x <= r.x1 && p.z >= r.z0 && p.z <= r.z1
/** 往一邊畫一條線，穿過邊線奇數次就在裡面 */
function within(edge: readonly Vec[], p: Vec): boolean {
	let odd = false
	for (let i = 0, j = edge.length - 1; i < edge.length; j = i++) {
		const [a, b] = [edge[i], edge[j]]
		if (a.z > p.z !== b.z > p.z && p.x < ((b.x - a.x) * (p.z - a.z)) / (b.z - a.z) + a.x) odd = !odd
	}
	return odd
}
const atRim = (r: Plot, p: Vec): boolean => toRim(r, p) < NEAR

/** 踩得到：邊線上也算 */
export const holds = (r: Plot, p: Vec): boolean =>
	inBox(r, p) && (!r.edge || within(r.edge, p) || atRim(r, p))
/** 在邊線以內：邊線上不算 */
export const encloses = (r: Plot, p: Vec): boolean =>
	r.edge
		? inBox(r, p) && within(r.edge, p) && !atRim(r, p)
		: p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1
/** 正好在邊線上 */
export const onRim = (r: Plot, p: Vec): boolean =>
	r.edge
		? inBox(r, p) && atRim(r, p)
		: ((p.x === r.x0 || p.x === r.x1) && p.z >= r.z0 && p.z <= r.z1) ||
			((p.z === r.z0 || p.z === r.z1) && p.x >= r.x0 && p.x <= r.x1)

/** 這塊地裡離 p 最近的一點；room 是離邊至少多遠（凹角旁邊可能略少） */
export function closest(r: Plot, p: Vec, room = 0): Vec {
	if (!r.edge) {
		const fit = (v: number, lo: number, hi: number) => Math.max(lo + room, Math.min(hi - room, v))
		return { x: fit(p.x, r.x0, r.x1), z: fit(p.z, r.z0, r.z1) }
	}
	if (holds(r, p)) return { x: p.x, z: p.z }
	const at = sidesOf(r)
		.map((s) => onto(s, p))
		.sort((a, b) => apart(a, p) - apart(b, p))[0]
	if (!room) return at
	// 沿著進來的方向再往裡面一點；正好在尖角上就往代表點靠
	const mid = heartOf(r)
	for (const to of [{ x: 2 * at.x - p.x, z: 2 * at.z - p.z }, mid]) {
		const k = room / (apart(at, to) || 1)
		const q = { x: at.x + (to.x - at.x) * k, z: at.z + (to.z - at.z) * k }
		if (encloses(r, q)) return q
	}
	return mid
}

const hearts = new WeakMap<readonly Vec[], Vec>()
/** 一定在裡面的代表點：長方形是正中央，其他形狀是離邊最遠的地方 */
export function heartOf(r: Plot): Vec {
	const middle = { x: (r.x0 + r.x1) / 2, z: (r.z0 + r.z1) / 2 }
	if (!r.edge) return middle
	let best = hearts.get(r.edge)
	if (best) return best
	let far = -1
	const STEPS = 24
	for (let i = 1; i < STEPS; i++)
		for (let j = 1; j < STEPS; j++) {
			const p = {
				x: r.x0 + ((r.x1 - r.x0) * i) / STEPS,
				z: r.z0 + ((r.z1 - r.z0) * j) / STEPS,
			}
			const d = within(r.edge, p) ? toRim(r, p) : -1
			if (d > far) [far, best] = [d, p]
		}
	hearts.set(r.edge, (best ??= middle))
	return best
}

const cross = (a: Vec, b: Vec, c: Vec): number =>
	(b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)
/** 頂點繞圈的方向：正或負 */
const spin = (ring: readonly Vec[]): number =>
	Math.sign(
		ring.reduce(
			(s, a, i) => s + a.x * ring[(i + 1) % ring.length].z - ring[(i + 1) % ring.length].x * a.z,
			0,
		),
	)

/** 往裡面凹的角：路會從這裡轉彎 */
export function nooksOf(r: Plot): Vec[] {
	if (!r.edge) return []
	const ring = r.edge
	const way = spin(ring)
	return ring.filter((b, i) => {
		const a = ring[(i + ring.length - 1) % ring.length]
		return cross(a, b, ring[(i + 1) % ring.length]) * way < -NEAR
	})
}

/** 繞著外面走時的轉彎點：每個往外凸的角再往外 room 公尺 */
export function outerTurns(r: Plot, room: number): Vec[] {
	const ring = ringOf(r)
	const nooks = nooksOf(r)
	return ring.flatMap((b, i) => {
		if (nooks.includes(b)) return []
		const away = [ring[(i + ring.length - 1) % ring.length], ring[(i + 1) % ring.length]].map(
			(a) => ({
				x: (b.x - a.x) / apart(a, b),
				z: (b.z - a.z) / apart(a, b),
			}),
		)
		const dx = away[0].x + away[1].x
		const dz = away[0].z + away[1].z
		const long = Math.hypot(dx, dz) || 1
		return [{ x: b.x + (dx / long) * room, z: b.z + (dz / long) * room }]
	})
}

/** 兩塊地相接的地方取幾點：路從這裡過。兩塊都是長方形時由 arena.ts 自己算 */
export function seams(a: Plot, b: Plot): Vec[] {
	const out: Vec[] = []
	for (const [from, to] of [
		[a, b],
		[b, a],
	])
		for (const [p, q] of sidesOf(from))
			for (const k of [0.08, 0.25, 0.5, 0.75, 0.92]) {
				const at = { x: p.x + (q.x - p.x) * k, z: p.z + (q.z - p.z) * k }
				if (holds(to, at)) out.push(at)
			}
	return out
}

/** 切成三角形，畫面用：回傳頂點與三個一組的編號，全部朝同一面 */
export function tiles(r: Plot): { ring: readonly Vec[]; idx: number[] } {
	const ring = ringOf(r)
	const way = spin(ring)
	const left = ring.map((_, i) => i)
	const idx: number[] = []
	const ear = (n: number): boolean => {
		const [i, j, k] = [-1, 0, 1].map((d) => left[(n + d + left.length) % left.length])
		if (cross(ring[i], ring[j], ring[k]) * way <= NEAR) return false
		return left.every((m) => {
			if (m === i || m === j || m === k) return true
			const p = ring[m]
			return !(
				cross(ring[i], ring[j], p) * way > -NEAR &&
				cross(ring[j], ring[k], p) * way > -NEAR &&
				cross(ring[k], ring[i], p) * way > -NEAR
			)
		})
	}
	while (left.length > 2) {
		const n = left.findIndex((_, i) => ear(i))
		// 三點同一直線的角沒有面積，直接拿掉
		const at = n < 0 ? 0 : n
		const three = [-1, 0, 1].map((d) => left[(at + d + left.length) % left.length])
		if (n >= 0) idx.push(...(way > 0 ? three : three.reverse()))
		left.splice(at, 1)
	}
	return { ring, idx }
}
