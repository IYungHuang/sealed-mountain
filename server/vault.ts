// 每個人收集到的裝備。伺服器決定給什麼、能不能演化；前端只送「我要換這一件」。
// 現在只記在這個程序的記憶體裡，重啟就沒了；之後接存檔＝多一個 Vault 子類別。
import { evolve, GEAR, type GearId, type Owned } from '../src/rules/gear.js'

export abstract class Vault {
	abstract all(uid: string): readonly Owned[]
	protected abstract save(uid: string, list: readonly Owned[]): void

	find(uid: string, id: unknown): Owned | undefined {
		return this.all(uid).find((o) => o.def === id)
	}
	/** 已經有的不會重複給，也不會蓋掉演化過的那一件 */
	grant(uid: string, ids: readonly GearId[]): void {
		const fresh = ids.filter((id) => GEAR[id] && !this.find(uid, id))
		if (fresh.length) this.save(uid, [...this.all(uid), ...fresh.map((def) => ({ def, path: [] }))])
	}
	/** 演化一段，不能反悔。做不到就是 null */
	evolve(uid: string, id: unknown, branch: unknown): Owned | null {
		const own = this.find(uid, id)
		const next = own && evolve(own, branch)
		if (!next) return null
		this.save(
			uid,
			this.all(uid).map((o) => (o === own ? next : o)),
		)
		return next
	}
}
export class MemoryVault extends Vault {
	private readonly held = new Map<string, readonly Owned[]>()
	all(uid: string): readonly Owned[] {
		return this.held.get(uid) ?? []
	}
	protected save(uid: string, list: readonly Owned[]): void {
		this.held.set(uid, list)
	}
}
