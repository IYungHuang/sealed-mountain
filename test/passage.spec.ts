import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PASSAGE, PASSAGE_ROOMS } from '../src/rules/walk/areas/passage.js'

/** 建模腳本裡的那份尺寸 */
const script = readFileSync('tools/world/build_passage.py', 'utf8')
const table = script.slice(script.indexOf('ROOMS = {'), script.indexOf('#: 牆高'))

describe('門後的坑道：模型與規則同一份尺寸', () => {
	it.each(Object.entries(PASSAGE_ROOMS))('%s 的範圍一致', (id, b) => {
		const row = table.match(new RegExp(`"${id}": \\(([^)]+)\\)`))
		expect(row?.[1].split(',').map(Number)).toEqual([b.x0, b.x1, b.z0, b.z1])
	})
	it('模型的地面就是規則的高度', () => {
		const d = readFileSync('assets/models/passage.glb')
		const n = d.readUInt32LE(12),
			j = JSON.parse(d.subarray(20, 20 + n).toString()),
			bin = 28 + n
		for (const [id, b] of Object.entries(PASSAGE_ROOMS)) {
			const node = j.nodes.find((q: { name: string }) => q.name === `floor_${id}`),
				a = j.accessors[j.meshes[node.mesh].primitives[0].attributes.POSITION],
				v = j.bufferViews[a.bufferView],
				[tx, ty, tz] = node.translation || [0, 0, 0],
				at = (i: number) => bin + v.byteOffset + (a.byteOffset || 0) + i * (v.byteStride || 12)
			// 石縫會往下凹，但不能有石頭高過踩的地方，也要有夠多的點貼著它
			let worst = -9,
				flush = 0
			for (let i = 0; i < a.count; i++) {
				const p = { x: d.readFloatLE(at(i)) + tx, z: d.readFloatLE(at(i) + 8) + tz }
				if (p.x < b.x0 || p.x > b.x1 || p.z < b.z0 || p.z > b.z1) continue
				const over = d.readFloatLE(at(i) + 4) + ty - PASSAGE.height(p)
				worst = Math.max(worst, over)
				if (Math.abs(over) < 0.1) flush++
			}
			expect(worst, id).toBeLessThan(id === 'stairs' ? 0.14 : 0.06)
			expect(flush, id).toBeGreaterThan(80)
		}
	})
})
