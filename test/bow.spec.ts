import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
// @ts-expect-error three 沒有附型別宣告
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { BossCine } from '../client/game/core.js'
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

describe('放箭', () => {
	/** 照遊戲的播法走一遍：拉弓進度 → 命中 → 實速收勢，姿勢層的狀態一路帶著 */
	function play(card: string) {
		const m = BossCine.moveOf(2, card)
		const captured = BossCine.CAPTURED.includes(m.clip) ? 1 : 0
		const root = archer.scene
		root.scale.setScalar(1.2)
		const mixer = new THREE.AnimationMixer(root)
		const layer = BowLayer.create(THREE, root)!
		const action = mixer.clipAction(archer.animations.find((a: any) => a.name === m.clip)).play()
		action.paused = true
		const step = (t: number) => {
			action.time = t
			layer.restore()
			mixer.update(0)
			layer.step({ dt: 1 / 60, floorY: 0, captured })
			root.updateWorldMatrix(true, true)
			const p = (n: string) =>
				new THREE.Vector3().setFromMatrixPosition(root.getObjectByName(n).matrixWorld)
			const [L, R, S, E, H, foot] = [
				'HandL',
				'HandR',
				'String',
				'RightLowerArm',
				'Head',
				'LeftFoot',
			].map(p)
			const back = S.clone().sub(L)
			return {
				hand: R,
				foot,
				grip: R.distanceTo(S),
				jaw: R.distanceTo(H),
				off: (E.clone().sub(R).angleTo(back) * 180) / Math.PI,
			}
		}
		const draw = []
		for (let i = 0; i <= 45; i++) draw.push(step(BossCine.swingT(m, i / 45)))
		const loose = []
		for (let t = m.contact; t < m.end; t += 1 / 60) loose.push(step(t))
		layer.restore()
		mixer.stopAllAction()
		return { draw, loose }
	}

	it('普攻：離手前一刻手還扣著弦，手肘和箭成一線', () => {
		const { draw } = play('steady')
		const last = draw.at(-1)!
		expect(last.grip).toBeLessThan(0.01)
		// 真人拉到底時手肘會略繞到背後，比手工姿勢寬一點
		expect(last.off).toBeLessThan(35)
		for (const s of draw) expect(s.grip).toBeLessThan(0.02)
	})
	it('普攻：離手後手往後彈，不往下掉、不停在臉前', () => {
		const { draw, loose } = play('steady')
		const held = draw.at(-1)!
		// 模型面向 +z
		expect(held.hand.z - loose[0].hand.z).toBeGreaterThan(0.1)
		for (const s of loose.slice(0, 7)) {
			expect(s.hand.z).toBeLessThan(held.hand.z)
			expect(s.hand.y).toBeGreaterThan(held.hand.y - 0.03)
		}
		expect(loose[12].jaw).toBeGreaterThan(0.45)
	})
	it('普攻：從頭到尾雙腳釘在原地', () => {
		const { draw, loose } = play('steady')
		for (const s of [...draw, ...loose]) expect(s.foot.distanceTo(draw[0].foot)).toBeLessThan(0.03)
	})
})
