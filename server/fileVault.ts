// 寫進檔案的收藏：重開伺服器還在。每次改動先寫到旁邊再換上去，寫到一半斷電也不會壞掉原本那份。
import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { GEAR, type Owned } from '../src/rules/gear.js'
import { ITEMS, type Pack } from '../src/rules/items.js'
import { EMPTY, type Holding, Vault } from './vault.js'

const VERSION = 2
interface Save {
	version: number
	players: Record<string, Holding>
}
/** 從第幾版升到下一版 */
const UPGRADES: Record<number, (players: Record<string, any>) => Record<string, any>> = {
	// 第一版只有裝備
	1: (players) =>
		Object.fromEntries(
			Object.entries(players).map(([uid, gear]) => [uid, { ...EMPTY, gear: gear as Owned[] }]),
		),
}
const knownGear = (o: Owned) => Object.hasOwn(GEAR, o.def)
const knownItem = ([id]: [string, unknown]) => Object.hasOwn(ITEMS, id)

export class FileVault extends Vault {
	private readonly held: Map<string, Holding>

	constructor(private readonly file: string) {
		super()
		this.held = new Map(Object.entries(this.read().players))
	}
	of(uid: string): Holding {
		const all = this.held.get(uid)
		if (!all) return EMPTY
		// 不認得的留在檔案裡、不拿出來用：可能是比較新的版本存的
		return {
			...all,
			gear: all.gear.filter(knownGear),
			bag: Object.fromEntries(Object.entries(all.bag).filter(knownItem)) as Pack,
		}
	}
	protected save(uid: string, next: Holding): void {
		const old = this.held.get(uid) ?? EMPTY
		this.held.set(uid, {
			...old,
			...next,
			gear: [...next.gear, ...old.gear.filter((o) => !knownGear(o))],
			bag: {
				...next.bag,
				...Object.fromEntries(Object.entries(old.bag).filter((e) => !knownItem(e))),
			},
		})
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
		let { version, players } = save ?? {}
		if (!players || typeof players !== 'object') throw new Error('存檔的內容不對：' + this.file)
		while (UPGRADES[version]) players = UPGRADES[version++](players)
		if (version !== VERSION) throw new Error('存檔的版本不對：' + this.file)
		return { version, players }
	}
}
