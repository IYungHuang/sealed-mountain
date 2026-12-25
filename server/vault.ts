// 每個人收集到的東西：裝備、背包裡的道具、撿過哪些。伺服器決定給什麼、能不能演化；前端只送「我要換這一件」。
// 記在哪裡是子類別的事：測試用記憶體，正式用檔案（fileVault.ts）。
import { evolve, GEAR, type GearId, type Owned } from '../src/rules/gear.js'
import type { ItemId, Pack } from '../src/rules/items.js'

export interface Holding {
	readonly gear: readonly Owned[]
	readonly bag: Pack
	/** 撿過的東西，同一個不會再給 */
	readonly found: readonly string[]
}
export const EMPTY: Holding = { gear: [], bag: {}, found: [] }
/** 同一種道具最多背幾份 */
export const CARRY = 3

export abstract class Vault {
	abstract of(uid: string): Holding
	protected abstract save(uid: string, next: Holding): void

	all(uid: string): readonly Owned[] {
		return this.of(uid).gear
	}
	find(uid: string, id: unknown): Owned | undefined {
		return this.all(uid).find((o) => o.def === id)
	}
	private put(uid: string, part: Partial<Holding>): void {
		this.save(uid, { ...this.of(uid), ...part })
	}
	/** 已經有的不會重複給，也不會蓋掉演化過的那一件 */
	grant(uid: string, ids: readonly GearId[]): void {
		const fresh = ids.filter((id) => GEAR[id] && !this.find(uid, id))
		if (fresh.length)
			this.put(uid, { gear: [...this.all(uid), ...fresh.map((def) => ({ def, path: [] }))] })
	}
	/** 演化一段，不能反悔。做不到就是 null */
	evolve(uid: string, id: unknown, branch: unknown): Owned | null {
		const own = this.find(uid, id)
		const next = own && evolve(own, branch)
		if (!next) return null
		this.put(uid, { gear: this.all(uid).map((o) => (o === own ? next : o)) })
		return next
	}
	/** 撿起一樣東西；撿過就是 false。背不下的道具不拿 */
	collect(uid: string, id: string, what: { gear?: GearId; items?: Pack }): boolean {
		const { found, bag } = this.of(uid)
		if (found.includes(id)) return false
		const next: Pack = { ...bag }
		for (const [k, n] of Object.entries(what.items ?? {}) as [ItemId, number][])
			next[k] = Math.max(next[k] ?? 0, Math.min(CARRY, (next[k] ?? 0) + n))
		this.put(uid, { bag: next, found: [...found, id] })
		if (what.gear) this.grant(uid, [what.gear])
		return true
	}
	/** 戰鬥裡用掉的不會回來；只會變少 */
	spend(uid: string, left: Pack): void {
		const { bag } = this.of(uid)
		const next = Object.fromEntries(
			(Object.entries(bag) as [ItemId, number][])
				.map(([id, n]) => [id, Math.min(n, left[id] ?? 0)] as const)
				.filter(([, n]) => n > 0),
		) as Pack
		const same = (Object.keys(bag) as ItemId[]).every((id) => next[id] === bag[id])
		if (!same) this.put(uid, { bag: next })
	}
}
export class MemoryVault extends Vault {
	private readonly held = new Map<string, Holding>()
	of(uid: string): Holding {
		return this.held.get(uid) ?? EMPTY
	}
	protected save(uid: string, next: Holding): void {
		this.held.set(uid, next)
	}
}
