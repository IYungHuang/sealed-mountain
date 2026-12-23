// 元素相遇的反應。每條規則是一個類別，放下元素時依序詢問；新增元素就是多幾條規則。
import type { StatusId } from './status.js'
import {
	type Element,
	MAX_SURFACES,
	type Reaction,
	type ReactionType,
	type Surface,
	SURFACE_TURNS,
	touching,
} from './surfaces.js'

/** 規則能對地面做的事 */
export interface Pool {
	/** 和這一塊疊在一起的某種地面 */
	near(s: Surface, kind: Surface['kind']): Surface[]
	remove(list: readonly Surface[]): void
	/** 直接變成地面，不再觸發反應 */
	settle(s: Omit<Surface, 'id'>): void
	/** 當成新放下的一塊，會繼續觸發反應 */
	place(s: Omit<Surface, 'id'>): void
	note(type: ReactionType, at: Surface): void
}

export abstract class ReactionRule {
	abstract readonly type: ReactionType
	/** 炸到範圍內每個人與腳邊的魔王 */
	readonly hero: number = 0
	readonly boss: number = 0
	/** 發生在魔王腳邊時，替他加上的狀態 */
	readonly status: StatusId | null = null
	/** 剛放下 now。回傳 true 代表它已經用掉，不會留在地上；可以直接改 now.kind */
	abstract react(now: Surface, pool: Pool): boolean
}

export const BLAST_HERO = 16
export const BLAST_BOSS = 30

/** 火＋油：每塊油各炸一次並燒成火。每次都少一塊油，連環爆一定會停 */
class Blast extends ReactionRule {
	readonly type = 'blast'
	override readonly hero = BLAST_HERO
	override readonly boss = BLAST_BOSS
	react(now: Surface, pool: Pool): boolean {
		const burn = (oil: Surface) => {
			pool.note('blast', oil)
			pool.place({ ...oil, kind: 'fire', left: SURFACE_TURNS })
		}
		if (now.kind === 'oil' && pool.near(now, 'fire').length) {
			burn(now)
			return true
		}
		if (now.kind === 'fire') {
			const oils = pool.near(now, 'oil')
			pool.remove(oils)
			oils.forEach(burn)
		}
		return false
	}
}
/** 火＋水：兩者消失，水的位置變蒸汽 */
class Steam extends ReactionRule {
	readonly type = 'steam'
	react(now: Surface, pool: Pool): boolean {
		const rise = (water: Surface) => {
			pool.note('steam', water)
			pool.settle({ ...water, kind: 'steam', left: 1 })
		}
		if (now.kind !== 'water' && now.kind !== 'fire') return false
		const other = pool.near(now, now.kind === 'water' ? 'fire' : 'water')
		if (!other.length) return false
		pool.remove(other)
		if (now.kind === 'water') rise(now)
		else other.forEach(rise)
		return true
	}
}
/** 水＋冰：整片結冰 */
class Freeze extends ReactionRule {
	readonly type = 'freeze'
	override readonly status = 'frozen'
	react(now: Surface, pool: Pool): boolean {
		if (now.kind === 'water' && pool.near(now, 'ice').length) {
			pool.note('freeze', now)
			now.kind = 'ice'
		}
		if (now.kind === 'ice')
			for (const w of pool.near(now, 'water')) {
				pool.note('freeze', w)
				pool.remove([w])
				pool.settle({ ...w, kind: 'ice', left: SURFACE_TURNS })
			}
		return false
	}
}

/** 依序詢問 */
export const REACTIONS: readonly ReactionRule[] = [new Blast(), new Steam(), new Freeze()]
export const ruleOf = (type: ReactionType): ReactionRule => REACTIONS.find((r) => r.type === type)!

/** 放下一塊元素，回傳新的地面與過程中的反應；先放哪個結果都一樣，沒有規則的組合並存 */
export function pour(
	list: readonly Surface[],
	add: Omit<Surface, 'id' | 'kind'> & { kind: Element },
	rules: readonly ReactionRule[] = REACTIONS,
): { list: Surface[]; reactions: Reaction[] } {
	let out = [...list]
	let id = list.reduce((n, s) => Math.max(n, s.id), 0)
	const reactions: Reaction[] = []
	const queue: Surface[] = [{ ...add, id: ++id }]
	const pool: Pool = {
		near: (s, kind) => out.filter((o) => o.kind === kind && touching(o, s)),
		remove: (gone) => (out = out.filter((s) => !gone.includes(s))),
		settle: (s) => out.push({ ...s, id: ++id }),
		place: (s) => queue.push({ ...s, id: ++id }),
		note: (type, { x, z, r, high }) => reactions.push({ type, x, z, r, high }),
	}
	for (let now = queue.shift(); now; now = queue.shift()) {
		const s = now
		if (rules.some((r) => r.react(s, pool))) continue
		// 同一種幾乎疊在一起：換成新的，不累積
		out = out.filter((o) => !(o.kind === s.kind && touching(o, s, 0.6)))
		out.push(s)
	}
	return { list: out.slice(-MAX_SURFACES), reactions }
}
