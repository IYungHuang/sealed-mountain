// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { Extras } from '../client/walk/extras.js'

const man = async () => {
	const scene = new THREE.Group()
	scene.add(new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), new THREE.MeshStandardMaterial()))
	return { scene, animations: [] }
}
const cast = [{ file: 'x.glb', tall: 2, at: [0, 0, 0], turn: 0, clip: 'Idle' }]

describe('劇情裡的人', () => {
	it('模型載入之前就說要藏起來，載入之後也看不到', async () => {
		const extras = new Extras(new THREE.Group(), cast)
		const got = extras.load(man)
		extras.hide()
		await got
		expect(extras.list.map((p: { body: THREE.Object3D }) => p.body.visible)).toEqual([false])
	})
	it('沒說就是看得到', async () => {
		const extras = new Extras(new THREE.Group(), cast)
		await extras.load(man)
		expect(extras.list.map((p: { body: THREE.Object3D }) => p.body.visible)).toEqual([true])
	})
})
