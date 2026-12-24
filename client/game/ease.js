// 時間軸共用的小算式
export function clamp(v, lo, hi) {
	return Math.max(lo, Math.min(hi, v))
}
export function lerp(a, b, k) {
	return a + (b - a) * k
}
export function smooth(a, b, v) {
	const k = clamp((v - a) / (b - a), 0, 1)
	return k * k * (3 - 2 * k)
}
