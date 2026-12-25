// 寫進檔案的收藏：重開伺服器還在。每次改動先寫到旁邊再換上去，寫到一半斷電也不會壞掉原本那份。
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { GEAR, type Owned } from '../src/rules/gear.js'
import { Vault } from './vault.js'

const VERSION = 1
interface Save {
	version: number
	players: Record<string, readonly Owned[]>
}

export class FileVault extends Vault {
	private readonly held: Map<string, readonly Owned[]>

	constructor(private readonly file: string) {
		super()
		this.held = new Map(Object.entries(this.read().players))
	}
	all(uid: string): readonly Owned[] {
		// 不認得的留在檔案裡、不拿出來用：可能是比較新的版本存的
		return (this.held.get(uid) ?? []).filter((o) => Object.hasOwn(GEAR, o.def))
	}
	protected save(uid: string, list: readonly Owned[]): void {
		const strange = (this.held.get(uid) ?? []).filter((o) => !Object.hasOwn(GEAR, o.def))
		this.held.set(uid, [...list, ...strange])
		const save: Save = { version: VERSION, players: Object.fromEntries(this.held) }
		mkdirSync(dirname(this.file), { recursive: true })
		writeFileSync(this.file + '.new', JSON.stringify(save))
		renameSync(this.file + '.new', this.file)
	}
	/** 讀不懂就停下來，不能拿空的蓋掉玩家的收藏 */
	private read(): Save {
		if (!existsSync(this.file)) return { version: VERSION, players: {} }
		let save: Save
		try {
			save = JSON.parse(readFileSync(this.file, 'utf8'))
		} catch {
			throw new Error('存檔讀不懂，先把它移開再啟動：' + this.file)
		}
		if (save?.version !== VERSION || typeof save.players !== 'object')
			throw new Error('存檔的版本不對：' + this.file)
		return save
	}
}
