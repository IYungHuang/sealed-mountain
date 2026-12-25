// 身分與存檔：編號冒用不了、一個瀏覽器只有一個本人、收藏重開還在、壞檔不會被蓋掉
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { newKey, uidOf as clientUid, whoAmI } from '../client/identity.js'
import { FileVault } from '../server/fileVault.js'
import { MemoryVault } from '../server/vault.js'
import { keyFrom, uidOf } from '../server/identity.js'

/** 只有一個位子的鎖；free() 是那個分頁關掉了 */
function locks() {
	let held = false
	const queue: (() => void)[] = []
	return {
		free() {
			held = false
			queue.shift()?.()
		},
		async request(_name: string, o: any, run: (lock: object | null) => unknown) {
			if (held) {
				if (o.ifAvailable) return run(null)
				await new Promise<void>((ok, no) => {
					queue.push(ok)
					o.signal.addEventListener('abort', () => no(new Error('等不到')))
				})
			}
			held = true
			return run({})
		},
	}
}
/** 真的 Storage 自帶 key、clear 這些函式，名字撞到會讀到它們 */
const store = (own = {}): any =>
	Object.assign(Object.create({ key() {}, clear() {}, getItem() {}, length: 0 }), own)

describe('玩家編號', () => {
	it('兩邊算出來一樣，而且看編號推不回私鑰', async () => {
		const key = newKey()
		expect(await clientUid(key)).toBe(uidOf(key))
		expect(uidOf(key)).not.toContain(key.slice(0, 8))
	})
	it('格式不對的私鑰不收，拿別人的編號來也不行', () => {
		const key = newKey()
		expect(keyFrom('key.' + key)).toBe(key)
		for (const bad of [undefined, '', 'key.', key, 'key.' + uidOf(key), 'key.' + key + 'aa'])
			expect(keyFrom(bad)).toBeNull()
	})
})

describe('這個分頁是誰', () => {
	it('關掉再開還是同一個人；同時開的第二個分頁是別人，重新整理後不變', async () => {
		const l = locks(),
			local = store(),
			guest = store()
		const me = await whoAmI({ locks: l, local, session: store() })
		const other = await whoAmI({ locks: l, local, session: guest })
		expect(other.uid).not.toBe(me.uid)
		expect((await whoAmI({ locks: l, local, session: guest })).uid).toBe(other.uid)
		l.free()
		expect((await whoAmI({ locks: l, local, session: store() })).uid).toBe(me.uid)
	})
	it('重新整理時舊頁面慢一點放手，還是本人；複製出來的分頁等不到，變成別人', async () => {
		const l = locks(),
			local = store(),
			session = store()
		const me = await whoAmI({ locks: l, local, session })
		setTimeout(l.free, 20)
		expect((await whoAmI({ locks: l, local, session, grace: 2000 })).uid).toBe(me.uid)
		expect((await whoAmI({ locks: l, local, session: store(session), grace: 20 })).uid).not.toBe(
			me.uid,
		)
	})
})

describe('存檔', () => {
	const dirs: string[] = []
	const file = () => {
		const d = mkdtempSync(join(tmpdir(), 'vault-'))
		dirs.push(d)
		return join(d, 'deep', 'vault.json')
	}
	afterEach(() => dirs.splice(0).forEach((d) => rmSync(d, { recursive: true })))
	it('重開之後，拿到的與演化過的都還在', () => {
		const f = file(),
			v = new FileVault(f)
		v.grant('a', ['gateShield'])
		v.evolve('a', 'gateShield', 'keep')
		v.grant('b', ['gateShield'])
		const again = new FileVault(f)
		expect(again.all('a')).toEqual([{ def: 'gateShield', path: ['keep'] }])
		expect(again.all('b')).toEqual([{ def: 'gateShield', path: [] }])
		expect(again.evolve('a', 'gateShield', 'break')).toBeNull()
		expect(existsSync(f + '.new')).toBe(false)
	})
	it('不認得的裝備不拿來用，但也不弄丟', () => {
		const f = file()
		new FileVault(f).grant('a', ['gateShield'])
		const save = JSON.parse(readFileSync(f, 'utf8'))
		save.players.a.gear = [{ def: '以後的劍', path: [] }]
		save.players.a.bag = { 以後的藥: 2 }
		writeFileSync(f, JSON.stringify(save))
		const v = new FileVault(f)
		expect(v.of('a')).toEqual({ gear: [], bag: {}, found: [] })
		v.grant('a', ['gateShield'])
		expect(readFileSync(f, 'utf8')).toContain('以後的劍')
		expect(readFileSync(f, 'utf8')).toContain('以後的藥')
	})
	it('第一版的存檔只有裝備，接得上來', () => {
		const f = file()
		new FileVault(f).grant('a', ['gateShield'])
		const old = { version: 1, players: { a: [{ def: 'gateShield', path: ['keep'] }] } }
		writeFileSync(f, JSON.stringify(old))
		const v = new FileVault(f)
		expect(v.all('a')).toEqual([{ def: 'gateShield', path: ['keep'] }])
		expect(v.collect('a', 'cup', { items: { salve: 1 } })).toBe(true)
		expect(new FileVault(f).of('a')).toMatchObject({ bag: { salve: 1 }, found: ['cup'] })
	})
	it('撿過的不再給；背不下的不拿；用掉的不會回來', () => {
		const v = new MemoryVault()
		expect(v.collect('a', 'x', { items: { salve: 2 } })).toBe(true)
		expect(v.collect('a', 'x', { items: { salve: 2 } })).toBe(false)
		v.collect('a', 'y', { items: { salve: 2, moss: 1 } })
		expect(v.of('a').bag).toEqual({ salve: 3, moss: 1 })
		v.spend('a', { salve: 1 })
		expect(v.of('a').bag).toEqual({ salve: 1 })
		v.spend('a', { salve: 3 })
		expect(v.of('a').bag).toEqual({ salve: 1 })
	})
	it('讀不懂或版本不對就不啟動，檔案原封不動', () => {
		const f = file()
		new FileVault(f).grant('a', ['gateShield'])
		for (const bad of ['{壞', '{"version":9,"players":{}}']) {
			writeFileSync(f, bad)
			expect(() => new FileVault(f)).toThrow('存檔')
			expect(readFileSync(f, 'utf8')).toBe(bad)
		}
	})
})
