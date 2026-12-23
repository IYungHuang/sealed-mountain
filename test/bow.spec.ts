import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
// @ts-expect-error three 沒有附型別宣告
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { ARCHER_BOW, BowLayer } from '../client/game/pose/bow.js'

const load = async (hero: string) => {
	const file = readFileSync(`assets/models/${hero}.glb`)
	const loader = new GLTFLoader()
	// 測試只要骨架與動作，不解貼圖
	loader.register(() => ({ name: 'skip', loadTexture: async () => new THREE.Texture() }))
	return loader.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.length), '')
}
let archer: any
beforeAll(async () => {
	archer = await load('hero_archer')
})
/** 播到第 t 秒，回傳修正前後的幾何 */
function at(clip: string, t: number) {
	const root = archer.scene
	const mixer = new THREE.AnimationMixer(root)
	root.scale.setScalar(1.2)
	const layer = BowLayer.create(THREE, root)!
	mixer.clipAction(archer.animations.find((a: any) => a.name === clip)).play()
	mixer.setTime(t)
	const read = () => {
		root.updateWorldMatrix(true, true)
		const p = (n: string) =>
			new THREE.Vector3().setFromMatrixPosition(root.getObjectByName(n).matrixWorld)
		const [L, R, S, A, E, H] = ['HandL', 'HandR', 'String', 'Arrow', 'RightLowerArm', 'Head'].map(p)
		const back = S.clone().sub(L)
		return {
			off: (E.clone().sub(R).angleTo(back) * 180) / Math.PI,
			grip: R.distanceTo(S),
			arrow: A.distanceTo(S),
			draw: back.length() / 1.2,
			jaw: R.distanceTo(H) / 1.2,
		}
	}
	const before = read()
	layer.step({ dt: 1 / 60, floorY: 0 })
	const after = read()
	layer.restore()
	const restored = read()
	mixer.stopAllAction()
	return { before, after, restored }
}

describe('拉弓', () => {
	const FULL: [string, number][] = [
		['Slash', 0.24],
		['Cleave', 0.3],
		['Cleave', 0.38],
		['Crush', 0.42],
		['Counter', 0.6],
	]
	for (const [clip, t] of FULL)
		it(`${clip} ${t}s：手肘在箭的正後方，手扣著弦、貼近下巴`, () => {
			const { before, after } = at(clip, t)
			expect(after.off).toBeLessThan(25)
			expect(after.off).toBeLessThan(before.off)
			expect(after.grip).toBeLessThan(0.01)
			expect(after.arrow).toBeLessThan(0.01)
			expect(after.jaw).toBeLessThan(0.16)
			expect(after.draw).toBeGreaterThan(0.6)
		})
	it('沒搭弦的動作不受影響，還原後回到動作檔', () => {
		const idle = at('Idle', 0.5)
		expect(idle.after).toEqual(idle.before)
		const full = at('Cleave', 0.3)
		expect(full.restored.off).toBeCloseTo(full.before.off, 4)
	})
	it('沒有弓的角色不建立', async () => {
		expect(BowLayer.create(THREE, new THREE.Group(), ARCHER_BOW)).toBeNull()
	})
})
