import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

/** 重做一個就把這個數字往下改 */
const OLD = 72

const run = (code: string) =>
	execFileSync(
		'python3',
		['-c', `import sys; sys.path.insert(0, 'tools/livery'); import fineness as F\n${code}`],
		{
			encoding: 'utf8',
		},
	).trim()

describe('減面的規矩', () => {
	it('每個模型都有合格的收據，或登記過是自己建的、立規矩以前的', () => {
		expect(run(`print('\\n'.join(F.audit('assets/models')))`)).toBe('')
	})
	it('立規矩以前的名單只能變短', () => {
		const { old } = JSON.parse(readFileSync('tools/livery/fineness.json', 'utf8'))
		expect(old.length).toBeLessThanOrEqual(OLD)
	})
	it('走樣、三角形太大、貼圖不夠細都會被擋', () => {
		const faults = (more: string) =>
			run(
				`import dataclasses as d; good = F.Receipt('face', 2.0, 90000, 30000, 11.0, 0.8, 3.0, 2048, 1.2); print(len(d.replace(good, ${more}).faults()))`,
			)
		expect(faults('tris=30000')).toBe('0')
		expect(faults('drift=1.9')).toBe('1')
		expect(faults('worst=9.0')).toBe('1')
		expect(faults('edge=20.0')).toBe('1')
		expect(faults('texel=0.5')).toBe('1')
	})
	it('拍得越近，要的面越多', () => {
		const n = run(
			`print(*[F.GRADES[g].count(1.0, 2.0) for g in ('hand', 'face', 'body', 'near', 'far')])`,
		)
			.split(' ')
			.map(Number)
		expect([...n].sort((a, b) => b - a)).toEqual(n)
	})
})
