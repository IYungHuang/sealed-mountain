// 照進度漸變的數值：在幾個進度點寫下數字，中間照比例，前後兩頭停在最邊上的值
export type Stop<K extends string> = { readonly at: number } & {
	readonly [P in K]: readonly number[]
}

/** 進度 at 時 key 的數值；stops 由小到大排 */
export function rampAt<K extends string>(stops: readonly Stop<K>[], key: K, at: number): number[] {
	const next = stops.findIndex((s) => s.at > at)
	if (next === 0) return [...stops[0][key]]
	if (next < 0) return [...stops[stops.length - 1][key]]
	const a = stops[next - 1]
	const b = stops[next]
	const k = (at - a.at) / (b.at - a.at)
	return a[key].map((v, i) => v + (b[key][i] - v) * k)
}
