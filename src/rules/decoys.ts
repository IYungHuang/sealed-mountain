// 幻：我方留在場上的假人。敵人的分身在 echoes.ts；「有光就看得出沒有影子」兩邊用同一條規則（litAt）。
// 牠信幾分是連續的：魔力抗性差 1% 就差 1%，站在光裡剩一半。沒有「一定引得開」這回事。
import type { Vec } from './arena.js'
import type { Element } from './surfaces.js'

export type DecoyKind = 'likeness'
export interface DecoyState extends Vec {
	id: number
	kind: DecoyKind
	/** 誰留下的，長得像哪位英雄 */
	by: string
	hero: number
	high: boolean
	/** 還會撐過幾次敵人出手 */
	left: number
	/** 身上帶著的元素 */
	carry?: Element
	/** 這回合被誰打中；敵人都出完手才散 */
	struck?: string
}

/** 照得到光的假人沒有影子，敵人只信這麼多 */
export const LIT_DOUBT = 0.5

export abstract class Decoy {
	abstract readonly kind: DecoyKind
	/** 撐過幾次敵人出手 */
	abstract readonly turns: number
	/** 完全相信時，把「打哪一邊」的機率推多少 */
	abstract readonly sway: number
	/** 沾不沾得住這種元素；一個假人只帶一種 */
	abstract holds(d: DecoyState, element: Element): boolean
	/** 牠有幾成會當真。resist 是牠的魔力抗性 */
	belief(resist: number, lit: boolean): number {
		return Math.max(0, Math.min(1, (1 - resist) * (lit ? LIT_DOUBT : 1)))
	}
}

/** 影灰揚起來的人形：跟自己一模一樣，一碰就散 */
class Likeness extends Decoy {
	readonly kind = 'likeness'
	readonly turns = 2
	readonly sway = 0.25
	holds(d: DecoyState): boolean {
		return !d.carry
	}
}

export const DECOYS: Record<DecoyKind, Decoy> = { likeness: new Likeness() }

/** 丟在離假人多近的地方，算是沾到他身上 */
export const DECOY_GRASP = 0.9

/** 放一個新的：每個人同時只有一個，舊的就散了 */
export function placed(
	list: readonly DecoyState[],
	add: Omit<DecoyState, 'id' | 'left'>,
): DecoyState[] {
	const id = list.reduce((n, d) => Math.max(n, d.id), 0) + 1
	return [...list.filter((d) => d.by !== add.by), { ...add, id, left: DECOYS[add.kind].turns }]
}
/** 過一回合：打中的散掉，其餘少一回合 */
export function agedDecoys(list: readonly DecoyState[]): {
	list: DecoyState[]
	broken: DecoyState[]
} {
	return {
		list: list
			.filter((d) => !d.struck)
			.map((d) => ({ ...d, left: d.left - 1 }))
			.filter((d) => d.left > 0),
		broken: list.filter((d) => d.struck),
	}
}
/** 在瞄準的一方眼裡，假人也是一個人 */
export const decoyUid = (d: DecoyState): string => 'decoy:' + d.id
