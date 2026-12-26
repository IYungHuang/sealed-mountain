import { describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { RootMesh, packLive } from '../client/gfx/rootMesh.js'

describe('根鬚只畫還在的', () => {
	it('把長了 0 的跳過，其餘照順序擠到前面', () => {
		const rows = new Float32Array([1, 1, 0.5, 0, 2, 2, 0, 0, 3, 3, 1, 0])
		const out = new Float32Array(rows.length)
		expect(packLive(rows, out, 4)).toBe(2)
		expect([...out.slice(0, 8)]).toEqual([1, 1, 0.5, 0, 3, 3, 1, 0])
	})

	it('沒有根的時候只留一根看不見的，收掉之後也是', () => {
		const roots = new RootMesh(40),
			geo = roots.mesh.geometry as THREE.InstancedBufferGeometry
		roots.flush()
		expect(geo.instanceCount).toBe(1)
		for (const i of [3, 17, 39]) roots.put(i, new THREE.Matrix4(), 0.6, 0)
		roots.flush()
		expect(geo.instanceCount).toBe(3)
		for (const i of [3, 17, 39]) roots.hide(i)
		roots.flush()
		expect(geo.instanceCount).toBe(1)
		expect([...roots.data.array.slice(0, 14)].every((v) => v === 0)).toBe(true)
	})
})
