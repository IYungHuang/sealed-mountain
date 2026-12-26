// 地底冒出來的東西。場地只說哪裡有、是哪一種；怎麼湧、什麼時候停，是這裡的類別。
// 換 Layout 就能多開幾處或封掉幾處，不必改規則核心。
import type { Vec } from './arena.js'
import { type Surface, touching } from './surfaces.js'

export type SpringKind = 'vent' | 'seep'
export interface SpringSpot extends Vec {
	kind: SpringKind
}

export abstract class Spring {
	/** 過一回合：own 是這裡已經冒出來的那一塊。回傳它的新樣子，null 是這回合沒有 */
	abstract tend(
		at: Vec,
		own: Surface | undefined,
		list: readonly Surface[],
	): Omit<Surface, 'id'> | null
}

/** 礦道底下的黑濕氣：從地縫冒出來，每回合鋪開一點、濃一點。旁邊有火就先燒掉，積不起來 */
class Vent extends Spring {
	private readonly small = 1.1
	private readonly grow = 0.4
	private readonly big = 2.1
	private readonly thick = 3
	tend(at: Vec, own: Surface | undefined, list: readonly Surface[]): Omit<Surface, 'id'> | null {
		const next = {
			x: at.x,
			z: at.z,
			kind: 'poison',
			r: own ? Math.min(this.big, own.r + this.grow) : this.small,
			dose: own ? Math.min(this.thick, (own.dose ?? 1) + 1) : 1,
			high: false,
			// 每回合重新冒；封掉之後下一回合就散了
			left: 2,
			rooted: true,
			by: '',
		} as const
		const lit = list.some(
			(s) => s.kind === 'fire' && touching(s, { ...next, id: 0, r: this.small }),
		)
		return lit ? null : next
	}
}

/** 一直有水的地方：燒不起來，結了冰下一回合又化開 */
class Seep extends Spring {
	private readonly r = 1.4
	tend(at: Vec): Omit<Surface, 'id'> {
		return {
			x: at.x,
			z: at.z,
			kind: 'water',
			r: this.r,
			high: false,
			left: 2,
			rooted: true,
			by: '',
		}
	}
}

const SPRINGS: Record<SpringKind, Spring> = { vent: new Vent(), seep: new Seep() }

/** 每一處都過一回合 */
export function welling(list: readonly Surface[], spots: readonly SpringSpot[]): Surface[] {
	let out = [...list]
	for (const at of spots) {
		const own = out.find((s) => s.rooted && s.x === at.x && s.z === at.z)
		const next = SPRINGS[at.kind].tend(at, own, out)
		const id = own?.id ?? out.reduce((n, s) => Math.max(n, s.id), 0) + 1
		out = out.filter((s) => s !== own)
		if (next) out.push({ ...next, id })
	}
	return out
}
