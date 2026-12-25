// 同一層有兩個同名函式時，後面的會悄悄蓋掉前面的，型別檢查抓不到
import { globSync, readFileSync } from 'node:fs'
import { expect, it } from 'vitest'

it('前端每個檔案裡，同一層的函式沒有重名', () => {
	const files = globSync('client/**/*.js')
	expect(files.length).toBeGreaterThan(50)
	for (const file of files) {
		// 只看最外層與包住整個模組的那一層，這兩層才放得下互相看不見的兩份
		for (const tabs of ['', '\t']) {
			const names = [
				...readFileSync(file, 'utf8').matchAll(
					new RegExp(`^${tabs}(?:async )?function (\\w+)\\(`, 'gm'),
				),
			].map((m) => m[1])
			expect(
				names.filter((n, i) => names.indexOf(n) !== i),
				file,
			).toEqual([])
		}
	}
})
