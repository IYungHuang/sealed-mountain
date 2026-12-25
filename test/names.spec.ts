// 畫面端是純 js，型別檢查看不到：搬動程式時漏掉的引用，要進到那一關才會壞。這裡先掃一遍
import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { expect, it } from 'vitest'

/** 找不到名字、匯入了沒有匯出的東西 */
const MISSING = /error TS(2304|2305|2552|18004)\b/
const OPTIONS =
	'--noEmit --ignoreConfig --allowJs --checkJs --strict false --skipLibCheck --target esnext --module esnext --moduleResolution bundler --allowImportingTsExtensions --lib esnext,dom,dom.iterable'

function missing(files: string[]) {
	let out = ''
	try {
		out = execFileSync('node_modules/.bin/tsc', [...OPTIONS.split(' '), ...files], {
			encoding: 'utf8',
			maxBuffer: 1 << 28,
		})
	} catch (e) {
		out = (e as { stdout: string }).stdout
	}
	return { lines: out.split('\n').filter((l) => MISSING.test(l)), out }
}

it('畫面端沒有用到不存在的名字', () => {
	const files = readdirSync('client', { recursive: true, encoding: 'utf8' })
		.filter((f) => f.endsWith('.js'))
		.map((f) => `client/${f}`)
	expect(files.length).toBeGreaterThan(50)
	const { lines, out } = missing(files)
	expect(out).not.toMatch(/error TS(5\d{3}|6\d{3})\b/)
	expect(lines).toEqual([])
}, 120_000)
