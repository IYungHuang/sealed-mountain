// 比對兩次錄製：tsx tools/camera/compare.ts <a.json> <b.json>。印出第一個不同的幀與最大差距
import { readFileSync } from 'node:fs'

type Row = [string, ...number[]]
const [a, b] = process.argv.slice(2, 4).map((f) => JSON.parse(readFileSync(f, 'utf8')) as Row[])
let first = a.length === b.length ? -1 : Math.min(a.length, b.length)
let worst = 0
for (let i = 0; i < Math.min(a.length, b.length); i++) {
	const gap = Math.max(
		...a[i].slice(1).map((v, k) => Math.abs((v as number) - (b[i][k + 1] as number))),
	)
	worst = Math.max(worst, gap)
	if ((gap > 0 || a[i][0] !== b[i][0]) && (first < 0 || i < first)) first = i
}
console.log(
	first < 0 ? `一致（${a.length} 幀，最大差 ${worst}）` : `第 ${first} 幀開始不同，最大差 ${worst}`,
)
if (first >= 0) console.log(JSON.stringify(a[first]), '\n', JSON.stringify(b[first]))
process.exit(first < 0 ? 0 : 1)
