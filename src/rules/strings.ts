// 繃緊的弦。每條弦吊著一塊地，也是會沿著弦出手的敵人的一條火線。
// 割斷一條：他少一條火線，吊著的那塊地連同上面的人與東西一起掉下去。
import type { Shape, Vec } from './arena.js'
import type { Laid, Layout } from './layout.js'
import { groundOf } from './layout.js'

export interface TautString {
	id: string
	/** 兩端，沿著 x 或 z */
	from: Vec
	to: Vec
	/** 吊著哪一塊地（Deck 的 id） */
	holds: string
}

/** 沿著弦打出去的範圍；half 是半寬 */
export function laneOf({ from, to }: TautString, half: number): Extract<Shape, { type: 'slab' }> {
	const alongX = Math.abs(to.x - from.x) > Math.abs(to.z - from.z)
	return {
		type: 'slab',
		x: (from.x + to.x) / 2,
		z: (from.z + to.z) / 2,
		hx: alongX ? Math.abs(to.x - from.x) / 2 : half,
		hz: alongX ? half : Math.abs(to.z - from.z) / 2,
	}
}

export const intact = (strings: readonly TautString[], cut: readonly string[]): TautString[] =>
	strings.filter((s) => !cut.includes(s.id))

/** 斷了幾條弦之後的地面：少掉的地塊變成懸空 */
export function hungGround(
	layout: Layout,
	strings: readonly TautString[],
	cut: readonly string[],
): Laid {
	const lost = new Set(strings.filter((s) => cut.includes(s.id)).map((s) => s.holds))
	if (!lost.size) return groundOf(layout)
	return groundOf({
		...layout,
		decks: layout.decks.filter((d) => !lost.has(d.id)),
		drops: [
			...(layout.drops ?? []),
			...layout.decks.filter((d) => lost.has(d.id)).map((d) => d.at),
		],
	})
}
