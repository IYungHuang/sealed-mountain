// 元素相遇的反應。每條規則是一個類別，放下元素時依序詢問；新增元素就是多幾條規則。
import { BLOOM_MAX, BLOOM_STEP, BLOOM_TURNS, GROUND, oilFire } from './ground.js'
import type { PropKind } from './props.js'
import type { StatusId } from './status.js'
import {
	type Element,
	type Reaction,
	type ReactionType,
	type Surface,
	SURFACE_TURNS,
	touching,
	trim,
} from './surfaces.js'

/** 規則能對地面做的事 */
export interface Pool {
	/** 和這一塊疊在一起的某種地面 */
	near(s: Surface, kind: Surface['kind']): Surface[]
	remove(list: readonly Surface[]): void
	/** 直接變成地面，不再觸發反應 */
	settle(s: Omit<Surface, 'id'>): void
	note(type: ReactionType, at: Surface): void
}

export abstract class ReactionRule {
	abstract readonly type: ReactionType
	/** 炸到範圍內每個人與腳邊的魔王 */
	readonly hero: number = 0
	readonly boss: number = 0
	/** 傷害受哪一種抗性影響 */
	readonly kins: readonly Element[] = ['fire', 'oil']
	/** 傷多重；dose 是這次用掉幾份 */
	force(build: 'hero' | 'boss', _dose: number): number {
		return this[build]
	}
	/** 發生在魔王腳邊時，替他加上的狀態 */
	readonly status: StatusId | null = null
	/** 範圍內的人與敵人都沾上這種元素，照平常的規則反應 */
	readonly coat: Element | null = null
	/** 在發生的地方長出這種東西；場地沒準備就不長 */
	readonly grows: PropKind | null = null
	/** 剛放下 now。回傳 true 代表它已經用掉，不會留在地上；可以直接改 now.kind */
	abstract react(now: Surface, pool: Pool): boolean
}

export const BLAST_HERO = 16
export const BLAST_BOSS = 30

/** 從這幾塊油（或根鬚）開始，相連的同一種全部燒起來。每燒一塊就少一塊，一定會停 */
function ignite(fuel: Surface[], type: ReactionType, pool: Pool): void {
	pool.remove(fuel)
	const queue = [...fuel]
	for (let s = queue.shift(); s; s = queue.shift()) {
		pool.note(type, s)
		const next = pool.near(s, s.kind)
		pool.remove(next)
		queue.push(...next)
		pool.settle(oilFire(s))
	}
}
/** 火丟到油上：每塊油炸一次，然後整片燒成油火 */
class Blast extends ReactionRule {
	readonly type = 'blast'
	override readonly hero = BLAST_HERO
	override readonly boss = BLAST_BOSS
	react(now: Surface, pool: Pool): boolean {
		const oils = now.kind === 'fire' ? pool.near(now, 'oil') : []
		if (!oils.length) return false
		ignite(oils, this.type, pool)
		return true
	}
}
/** 毒遇到火：相連的毒氣一次炸光，越濃越痛；火自己不會因此熄掉 */
class Burst extends ReactionRule {
	readonly type = 'burst'
	/** 這兩個是一份毒的份量 */
	override readonly hero = 6
	override readonly boss = 13
	override readonly kins = ['fire', 'poison'] as const
	override force(build: 'hero' | 'boss', dose: number): number {
		return this[build] * dose
	}
	react(now: Surface, pool: Pool): boolean {
		if (now.kind === 'poison') {
			if (!pool.near(now, 'fire').length) return false
			pool.note(this.type, now)
			return true
		}
		if (now.kind !== 'fire') return false
		const queue = pool.near(now, 'poison')
		pool.remove(queue)
		for (let gas = queue.shift(); gas; gas = queue.shift()) {
			pool.note(this.type, gas)
			const next = pool.near(gas, 'poison')
			pool.remove(next)
			queue.push(...next)
		}
		return false
	}
}
/** 油倒進火裡：不爆炸，火勢竄高並重新燒起。已經在燒的地方炸不起來，所以不能每回合重複引爆 */
class Flare extends ReactionRule {
	readonly type = 'flare'
	react(now: Surface, pool: Pool): boolean {
		const fires = now.kind === 'oil' ? pool.near(now, 'fire') : []
		if (!fires.length) return false
		pool.remove(fires)
		for (const f of fires) pool.settle(oilFire(f))
		// 幾乎倒在火的正中央：那團火自己變旺，不另外多一塊
		const heart = fires.find((f) => touching(f, now, 0.6))
		if (!heart) ignite([now], this.type, pool)
		else {
			pool.note(this.type, heart)
			const more = pool.near(now, 'oil')
			if (more.length) ignite(more, this.type, pool)
		}
		return true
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

/** 火＋木：不爆炸，相連的根鬚整片燒成大火，燒得更久。先放哪個都一樣 */
class Wildfire extends ReactionRule {
	readonly type = 'wildfire'
	override readonly kins = ['fire', 'wood'] as const
	react(now: Surface, pool: Pool): boolean {
		if (now.kind !== 'fire' && now.kind !== 'wood') return false
		const met = pool.near(now, now.kind === 'fire' ? 'wood' : 'fire')
		if (!met.length) return false
		if (now.kind === 'fire') ignite(met, this.type, pool)
		else ignite([now], this.type, pool)
		return true
	}
}
/** 水＋木：根鬚把水喝掉，長得更大、纏得更久，中間竄出一叢藤蔓 */
class Bloom extends ReactionRule {
	readonly type = 'bloom'
	override readonly kins = ['water', 'wood'] as const
	override readonly grows = 'vine'
	react(now: Surface, pool: Pool): boolean {
		if (now.kind !== 'water' && now.kind !== 'wood') return false
		const met = pool.near(now, now.kind === 'water' ? 'wood' : 'water')
		if (!met.length) return false
		pool.remove(met)
		for (const s of now.kind === 'water' ? met : [now]) {
			pool.note(this.type, s)
			pool.settle({ ...s, r: Math.min(BLOOM_MAX, s.r + BLOOM_STEP), left: BLOOM_TURNS })
		}
		return true
	}
}

/** 冰＋風：不是放下元素引起的，由風觸發，見 wind.ts 的 waft */
class Squall extends ReactionRule {
	readonly type = 'squall'
	override readonly coat = 'ice'
	react(): boolean {
		return false
	}
}

/** 依序詢問 */
export const REACTIONS: readonly ReactionRule[] = [
	new Burst(),
	new Blast(),
	new Flare(),
	new Wildfire(),
	new Steam(),
	new Bloom(),
	new Freeze(),
	new Squall(),
]
export const ruleOf = (type: ReactionType): ReactionRule => REACTIONS.find((r) => r.type === type)!

/** 放下一塊元素，回傳新的地面與過程中的反應；油與火看先後，其餘先放哪個都一樣；沒有規則的組合並存 */
export function pour(
	list: readonly Surface[],
	add: Omit<Surface, 'id' | 'kind'> & { kind: Element },
	rules: readonly ReactionRule[] = REACTIONS,
): { list: Surface[]; reactions: Reaction[] } {
	let out = [...list]
	let id = list.reduce((n, s) => Math.max(n, s.id), 0)
	const reactions: Reaction[] = []
	const now: Surface = { ...add, id: ++id }
	const pool: Pool = {
		near: (s, kind) => out.filter((o) => o.kind === kind && touching(o, s)),
		remove: (gone) => (out = out.filter((s) => !gone.includes(s))),
		settle: (s) => out.push({ ...s, id: ++id }),
		note: (type, { x, z, r, level, dose }) =>
			reactions.push({ type, x, z, r, level, ...(dose ? { dose } : {}) }),
	}
	if (!rules.some((r) => r.react(now, pool))) {
		// 同一種幾乎疊在一起：併成一塊
		const same = out.filter((o) => o.kind === now.kind && touching(o, now, 0.6))
		out = out.filter((o) => !same.includes(o))
		out.push({ ...GROUND[now.kind].meld(now, same), id: now.id })
	}
	return { list: trim(out), reactions }
}

/** 過一回合之後，會飄的碰到了什麼：每一塊重新放一次 */
export function stir(list: readonly Surface[]): { list: Surface[]; reactions: Reaction[] } {
	let out = [...list]
	const reactions: Reaction[] = []
	for (const s of list) {
		if (!GROUND[s.kind].drifts || !out.includes(s)) continue
		const others = out.filter((o) => o !== s)
		const next = pour(others, { ...s, kind: s.kind as Element })
		if (!next.reactions.length) continue
		out = next.list
		reactions.push(...next.reactions)
	}
	return { list: out, reactions }
}
