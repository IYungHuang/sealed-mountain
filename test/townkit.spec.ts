// 舊地城的零件：拿走之後還能再用一份，兩份互不影響
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { copyOf, pick } from '../client/set/townkit.js'

const boxOf = () => {
	const scene = new THREE.Group(),
		m = new THREE.Mesh(new THREE.BoxGeometry())
	m.name = 'wall'
	scene.add(m)
	return { scene }
}

describe('舊地城的零件', () => {
	it('先拿走再複製也找得到，而且不動到原來那一份', () => {
		const res = boxOf(),
			a = { id: 'a' },
			b = { id: 'b' }
		const first = pick(res, 'wall', a)
		new THREE.Group().add(first)
		const second = copyOf(res, 'wall', b, false)
		expect(second).not.toBe(first)
		expect(second.geometry).toBe(first.geometry)
		expect([first.material, second.material]).toEqual([a, b])
		expect([first.castShadow, second.castShadow]).toEqual([true, false])
	})

	it('沒有的零件直接報錯', () => {
		expect(() => pick(boxOf(), 'nope', {})).toThrow(/沒有「nope」/)
	})
})
