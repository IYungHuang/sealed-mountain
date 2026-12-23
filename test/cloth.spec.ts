import { describe, expect, it } from 'vitest'
import { createCloth } from '../client/game/cloth.js'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'

function hero() {
	const root = new THREE.Group()
	const add = (name: string, parent: any, x: number, y: number, z: number) => {
		const b = new THREE.Bone()
		b.name = name
		b.position.set(x, y, z)
		parent.add(b)
		return b
	}
	const hips = add('Hips', root, 0, 1, 0)
	const chest = add('Chest', hips, 0, 0.35, 0)
	const capes = [
		['L', 0.14],
		['M', 0],
		['R', -0.14],
	].map(([c, x]) => {
		const first = add(`Cape${c}1`, chest, x as number, 0.1, -0.22)
		first.rotation.x = Math.PI // 本地 +Y 朝下
		const second = add(`Cape${c}2`, first, 0, 0.4, 0)
		add(`Cape${c}3`, second, 0, 0.4, 0)
		return first
	})
	return { root, capes, cloth: createCloth(THREE, root)! }
}
const run = (h: ReturnType<typeof hero>, sec: number, move?: (t: number) => void) => {
	for (let i = 0; i < sec * 60; i++) {
		h.cloth.restore()
		move?.(i / 60)
		h.cloth.step({ dt: 1 / 60, floorY: 0 })
	}
}

describe('披風', () => {
	it('風會讓它一直動，但不會散掉或鑽進地面', () => {
		const h = hero()
		const seen: number[] = []
		run(h, 6, () => {
			const tips = h.cloth.tips().flat() as number[]
			expect(tips.every(Number.isFinite)).toBe(true)
			seen.push(tips[0])
		})
		expect(Math.max(...seen.slice(60)) - Math.min(...seen.slice(60))).toBeGreaterThan(0.1)
		h.root.updateWorldMatrix(true, true)
		const at = (n: string) =>
			new THREE.Vector3().setFromMatrixPosition(h.root.getObjectByName(n)!.matrixWorld)
		expect(at('CapeM2').distanceTo(at('CapeM1'))).toBeCloseTo(0.4, 4)
		for (const [, y] of h.cloth.tips()) expect(y).toBeGreaterThan(0)
	})
	it('往前跑時披風落在身後', () => {
		const h = hero()
		run(h, 1)
		run(h, 0.6, (t) => (h.root.position.z = t * 6))
		const [, tip] = h.cloth.tips()
		expect(h.root.position.z - tip[2]).toBeGreaterThan(0.45)
	})
	it('瞬間換位置不會甩出去；頓幀時布停住', () => {
		const h = hero()
		run(h, 1)
		h.root.position.x = 30
		run(h, 1 / 60)
		expect(Math.abs(h.cloth.tips()[1][0] - 30)).toBeLessThan(0.6)
		const before = JSON.stringify(h.cloth.tips())
		h.cloth.restore()
		h.cloth.step({ dt: 0, floorY: 0 })
		expect(JSON.stringify(h.cloth.tips())).toBe(before)
	})
	it('還原後骨頭回到動作本身的角度', () => {
		const h = hero()
		const q = h.capes[1].quaternion.clone()
		run(h, 1)
		expect(h.capes[1].quaternion.angleTo(q)).toBeGreaterThan(0.01)
		h.cloth.restore()
		expect(h.capes[1].quaternion.angleTo(q)).toBeLessThan(1e-6)
	})
	it('沒有布骨的模型不處理', () => expect(createCloth(THREE, new THREE.Group())).toBeNull())
})
