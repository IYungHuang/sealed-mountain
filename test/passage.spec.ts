import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { DIMMING, DIMMING_ROOMS } from '../src/rules/walk/areas/dimming.js'
import { WELL_AT } from '../src/rules/arenas/well.js'
import { FLUE, FLUE_IRON, FLUE_ROOMS } from '../src/rules/walk/areas/flue.js'
import { HAULWAY, HAULWAY_ROOMS } from '../src/rules/walk/areas/haulway.js'
import { PASSAGE, PASSAGE_ROOMS } from '../src/rules/walk/areas/passage.js'

/** 每一段路：規則、範圍、哪一份模型 */
const WAYS = [
	{ name: 'passage', area: PASSAGE, rooms: PASSAGE_ROOMS },
	{ name: 'dimming', area: DIMMING, rooms: DIMMING_ROOMS },
	{ name: 'haulway', area: HAULWAY, rooms: HAULWAY_ROOMS },
	{ name: 'flue', area: FLUE, rooms: FLUE_ROOMS },
]

it('豎井的棧道與平台跟規則同一個高度，鋪滿走得到的地方', () => {
	const d = readFileSync('assets/models/well.glb'),
		n = d.readUInt32LE(12),
		j = JSON.parse(d.subarray(20, 20 + n).toString()),
		{ x, y, z } = WELL_AT
	/** 節點頂點的範圍，換算成走路座標 */
	const span = (name: string) => {
		const node = j.nodes.find((q: { name: string }) => q.name === name),
			a = j.accessors[j.meshes[node.mesh].primitives[0].attributes.POSITION],
			t = node.translation || [0, 0, 0],
			at = [x, y - 0.35, z]
		return [a.min, a.max].map((p: number[]) => p.map((v, i) => v + t[i] + at[i]))
	}
	const [lo, hi] = span('walk_S')
	expect(lo[0]).toBeLessThan(FLUE_IRON.walk.x0 + 0.1)
	expect(hi[0]).toBeGreaterThan(FLUE_IRON.walk.x1 - 0.1)
	expect(lo[2]).toBeLessThan(FLUE_IRON.link.z0 + 0.1)
	expect(hi[2]).toBeGreaterThan(FLUE_IRON.walk.z1 - 0.1)
	const deck = span('floor_south')
	expect(Math.abs(deck[1][1] - FLUE.height({ x, z: z + 5 }))).toBeLessThan(0.06)
})

describe.each(WAYS)('$name：模型與規則同一份尺寸', ({ name, area, rooms }) => {
	/** 建模腳本裡的那份尺寸 */
	const script = readFileSync(`tools/world/build_${name}.py`, 'utf8'),
		table = script.slice(script.indexOf('ROOMS = {'), script.indexOf('#: 牆高'))
	it.each(Object.entries(rooms))('%s 的範圍一致', (id, b) => {
		const row = table.match(new RegExp(`"${id}": \\(([^)]+)\\)`))
		const made = row![1].split(',').map(Number)
		expect(made).toHaveLength(4)
		;[b.x0, b.x1, b.z0, b.z1].forEach((v, i) => expect(made[i]).toBeCloseTo(v, 6))
	})
	it('模型的地面就是規則的高度', () => {
		const d = readFileSync(`assets/models/${name}.glb`)
		const n = d.readUInt32LE(12),
			j = JSON.parse(d.subarray(20, 20 + n).toString()),
			bin = 28 + n
		for (const [id, b] of Object.entries(rooms)) {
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
				const over = d.readFloatLE(at(i) + 4) + ty - area.height(p)
				worst = Math.max(worst, over)
				if (Math.abs(over) < 0.1) flush++
			}
			expect(worst, id).toBeLessThan(id === 'stairs' ? 0.14 : 0.06)
			expect(flush, id).toBeGreaterThan(80)
		}
	})
})
