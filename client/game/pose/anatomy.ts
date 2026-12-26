// 人的手臂做得到什麼：前臂能扭多少、兩隻前臂有沒有穿在一起。規劃手臂與測試看同一份。
interface Vec3 {
	x: number
	y: number
	z: number
}
const DEG = 180 / Math.PI

/**
 * 前臂扭了幾度，0 是拇指朝著上臂那一側（自然下垂再彎起手肘的樣子），人大約到 ±90。
 * thumb：拇指的方向。手臂幾乎伸直、或拇指順著前臂時量不出來，回傳 null
 */
export function forearmTwist(
	shoulder: any,
	elbow: any,
	wrist: any,
	thumb: any,
	left: boolean,
): number | null {
	const along = wrist.clone().sub(elbow).normalize()
	const flat = (v: any) => v.clone().addScaledVector(along, -v.dot(along))
	const upper = shoulder.clone().sub(elbow)
	const from = flat(upper)
	const to = flat(thumb)
	if (from.length() < 0.3 * upper.length() || to.length() < 0.3 * thumb.length()) return null
	const angle = Math.atan2(from.clone().cross(to).dot(along), from.dot(to)) * DEG
	return left ? angle : -angle
}

/** 兩條線段最近的距離：兩隻前臂的中心線靠多近 */
export function segmentsApart(a: Vec3, b: Vec3, c: Vec3, d: Vec3): number {
	const u = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z }
	const v = { x: d.x - c.x, y: d.y - c.y, z: d.z - c.z }
	const w = { x: a.x - c.x, y: a.y - c.y, z: a.z - c.z }
	const dot = (p: Vec3, q: Vec3) => p.x * q.x + p.y * q.y + p.z * q.z
	const uu = dot(u, u)
	const vv = dot(v, v)
	const uv = dot(u, v)
	const uw = dot(u, w)
	const vw = dot(v, w)
	const cut = (k: number) => Math.max(0, Math.min(1, k))
	const free = uu * vv - uv * uv
	let s = free > 1e-9 ? cut((uv * vw - vv * uw) / free) : 0
	const t = cut((uv * s + vw) / vv)
	s = cut((uv * t - uw) / uu)
	return Math.hypot(w.x + u.x * s - v.x * t, w.y + u.y * s - v.y * t, w.z + u.z * s - v.z * t)
}
