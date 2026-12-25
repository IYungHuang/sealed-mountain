// 砌石像：模型、面數、尺寸（背高約4m／長約9m／寬約5m）、18 段動作銜接、爬行步幅與 Rewind 對齊計時者石柄
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { lookOf } from '../client/game/bosses.js'
import { bonesByName } from '../client/game/pose/layer.js'
import { loadHero } from './helpers.js'

const look = lookOf('mason') as any
const tkLook = lookOf('timekeeper') as any
let model: any
let tkModel: any
beforeAll(async () => {
	model = await loadHero('boss_mason')
	tkModel = await loadHero('boss_timekeeper')
})
const clip = (m: any, name: string) => m.animations.find((a: any) => a.name === name)
function posed(m: any, name: string, t: number): Record<string, any> {
	const mixer = new THREE.AnimationMixer(m.scene)
	mixer.clipAction(clip(m, name)).play()
	mixer.setTime(t)
	const out: Record<string, any> = {}
	for (const b of Object.values(bonesByName(m.scene))) out[b.name] = b.quaternion.clone()
	mixer.stopAllAction()
	return out
}
const apart = (a: Record<string, any>, b: Record<string, any>) =>
	Math.max(...Object.keys(a).map((k) => a[k].angleTo(b[k])))

describe('砌石像的外觀與資料', () => {
	it('登記在 LOOKS，背高 4 公尺，使用 walk.stride（不另設 stride 欄位）', () => {
		expect(look.model).toBe('boss_mason.glb')
		expect(look.height).toBeCloseTo(4.0, 2)
		expect(look.walk.clip).toBe('Crawl')
		expect(look.walk.stride).toBeGreaterThan(0)
		expect(Object.prototype.hasOwnProperty.call(look, 'stride')).toBe(false)
		for (const [move, suffix] of [
			['lay', 'Lay'],
			['push', 'Push'],
			['rake', 'Rake'],
			['breath', 'Breath'],
		])
			expect(look.arm(move)).toBe(suffix)
		expect(look.transitions.burst.clip).toBe('Burst')
		expect(look.transitions.rewind.clip).toBe('Rewind')
	})

	it('面數約 3～4 萬面，含平背石板、未乾灰漿、未砌完牆臉與議會徽記，比例約 5×4×9 公尺', () => {
		let tris = 0
		const meshes: string[] = []
		model.scene.traverse((o: any) => {
			if (o.isMesh && o.geometry.index) {
				tris += o.geometry.index.count / 3
				meshes.push(o.name)
			}
		})
		expect(tris).toBeGreaterThanOrEqual(30000)
		expect(tris).toBeLessThanOrEqual(42000)
		expect(meshes).toContain('emblem_back')
		model.scene.updateMatrixWorld(true)
		const box = new THREE.Box3().setFromObject(model.scene)
		const size = new THREE.Vector3()
		box.getSize(size)
		const sc = look.height / size.y
		const worldW = size.x * sc
		const worldH = size.y * sc
		const worldL = size.z * sc
		expect(worldH).toBeCloseTo(4.0, 1)
		expect(worldW).toBeGreaterThan(4.4)
		expect(worldW).toBeLessThan(6.2)
		expect(worldL).toBeGreaterThan(8.5)
		expect(worldL).toBeLessThan(10.8)
	})
})

describe('砌石像的動作', () => {
	it('18 段動作都存在且長度符合規範', () => {
		expect(model.animations.length).toBe(18)
		expect(clip(model, 'Idle').duration).toBeCloseTo(2.8, 2)
		expect(clip(model, 'IdleRage').duration).toBeCloseTo(2.4, 2)
		expect(clip(model, 'Crawl').duration).toBeCloseTo(2.0, 2)
		for (const name of ['', 'Lay', 'Push', 'Rake', 'Breath']) {
			expect(clip(model, 'Windup' + name).duration).toBeCloseTo(0.733, 2)
			expect(clip(model, 'Strike' + name).duration).toBeCloseTo(0.667, 2)
		}
		expect(clip(model, 'Hit').duration).toBeCloseTo(0.6, 2)
		expect(clip(model, 'Fall').duration).toBeCloseTo(1.5, 2)
		expect(clip(model, 'Down').duration).toBeCloseTo(1.0, 2)
		expect(clip(model, 'Burst').duration).toBeCloseTo(3.0, 2)
		expect(clip(model, 'Rewind').duration).toBeCloseTo(3.0, 2)
	})

	it('每招首尾相接，待機／爬行／倒下無接縫', () => {
		const idle = posed(model, 'Idle', 0)
		for (const name of ['', 'Lay', 'Push', 'Rake', 'Breath']) {
			expect(apart(posed(model, 'Windup' + name, 0.033), idle), 'start ' + name).toBeLessThan(0.05)
			expect(
				apart(posed(model, 'Windup' + name, 0.45), posed(model, 'Strike' + name, 0.033)),
				'join ' + name,
			).toBeLessThan(0.05)
			expect(apart(posed(model, 'Strike' + name, 0.666), idle), 'end ' + name).toBeLessThan(0.05)
		}
		expect(apart(idle, posed(model, 'Idle', 2.799))).toBeLessThan(0.05)
		expect(apart(posed(model, 'IdleRage', 0), posed(model, 'IdleRage', 2.399))).toBeLessThan(0.05)
		expect(apart(posed(model, 'Crawl', 0), posed(model, 'Crawl', 1.999))).toBeLessThan(0.05)
		expect(apart(posed(model, 'Fall', 1.499), posed(model, 'Down', 0))).toBeLessThan(0.05)
		expect(apart(posed(model, 'Burst', 2.999), idle)).toBeLessThan(0.05)
		expect(apart(posed(model, 'Rewind', 0), idle)).toBeLessThan(0.05)
		expect(apart(posed(model, 'Rewind', 2.999), idle)).toBeLessThan(0.05)
	})

	it('Crawl 四點爬行雙手與雙腳前後幅度皆與 walk.stride 相符', () => {
		const mixer = new THREE.AnimationMixer(model.scene)
		const action = mixer.clipAction(clip(model, 'Crawl')).play()
		const bones = bonesByName(model.scene)
		const rangeOf = (names: string[]) => {
			let zMin = Infinity
			let zMax = -Infinity
			const v = new THREE.Vector3()
			for (let t = 0; t <= 2.0; t += 1 / 30) {
				mixer.setTime(t)
				model.scene.updateMatrixWorld(true)
				for (const name of names) {
					;(bones[name] as any).getWorldPosition(v)
					zMin = Math.min(zMin, v.z)
					zMax = Math.max(zMax, v.z)
				}
			}
			return (zMax - zMin) * (look.height / 2)
		}
		const armMeasured = rangeOf(['HandL', 'HandR'])
		const legMeasured = rangeOf(['LeftFoot', 'RightFoot'])
		action.stop()
		expect(Math.abs(armMeasured - look.walk.stride)).toBeLessThan(0.2)
		expect(Math.abs(legMeasured - look.walk.stride)).toBeLessThan(0.2)
	})

	it('Rewind 右手與計時者 Wound 背後石柄於相對站位 (1.85,0,-3.45) 朝 +Z 時緊密對齊', () => {
		// Timekeeper at (0,0,0) scale 1.7; Mason at (1.85,0,-3.45) scale 2.0
		const tkMixer = new THREE.AnimationMixer(tkModel.scene)
		const msMixer = new THREE.AnimationMixer(model.scene)
		tkMixer.clipAction(clip(tkModel, 'Wound')).play()
		msMixer.clipAction(clip(model, 'Rewind')).play()
		const tkChest = bonesByName(tkModel.scene)['Chest'] as any
		const msHandR = bonesByName(model.scene)['HandR'] as any
		const handleLocal = new THREE.Vector3(0, 1.41 - 1.36, -0.22 - -0.01) // relative to Chest rest (0, 1.36, -0.01)
		const pTk = new THREE.Vector3()
		const pMs = new THREE.Vector3()
		const tkScale = tkLook.height / 2
		const msScale = look.height / 2
		const msOffsetX = 1.85
		const msOffsetZ = -3.45
		let maxDist = 0
		for (const t of [0.45, 1.0, 1.62, 2.28]) {
			tkMixer.setTime(t)
			msMixer.setTime(t)
			tkModel.scene.updateMatrixWorld(true)
			model.scene.updateMatrixWorld(true)
			pTk.copy(handleLocal).applyMatrix4(tkChest.matrixWorld).multiplyScalar(tkScale)
			msHandR.getWorldPosition(pMs)
			pMs.multiplyScalar(msScale)
			pMs.x += msOffsetX
			pMs.z += msOffsetZ
			maxDist = Math.max(maxDist, pTk.distanceTo(pMs))
		}
		tkMixer.stopAllAction()
		msMixer.stopAllAction()
		expect(maxDist).toBeLessThan(0.65)
	})

	it('所有動作逐幀取樣都沒有關節翻轉', () => {
		for (const a of model.animations) {
			let last = posed(model, a.name, 0)
			for (let t = 1 / 60; t < a.duration; t += 1 / 60) {
				const now = posed(model, a.name, t)
				expect(apart(last, now), `${a.name} ${t.toFixed(2)}`).toBeLessThan(0.9)
				last = now
			}
		}
	})
})
