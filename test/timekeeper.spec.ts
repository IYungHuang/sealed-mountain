// 計時者：模型、面數、尺寸、Shell0..Shell7 剝落件、19 段動作銜接、步幅相符與 BossLook arms 複用
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { BossLook, lookOf } from '../client/game/bosses.js'
import { bonesByName } from '../client/game/pose/layer.js'
import { loadHero } from './helpers.js'

const look = lookOf('timekeeper') as any
let model: any
beforeAll(async () => {
	model = await loadHero('boss_timekeeper')
})
const clip = (name: string) => model.animations.find((a: any) => a.name === name)
function posed(name: string, t: number): Record<string, any> {
	const mixer = new THREE.AnimationMixer(model.scene)
	mixer.clipAction(clip(name)).play()
	mixer.setTime(t)
	const out: Record<string, any> = {}
	for (const b of Object.values(bonesByName(model.scene))) out[b.name] = b.quaternion.clone()
	mixer.stopAllAction()
	return out
}
const apart = (a: Record<string, any>, b: Record<string, any>) =>
	Math.max(...Object.keys(a).map((k) => a[k].angleTo(b[k])))

describe('BossLook arms 與過場介面複用', () => {
	it('純資料子類別可直接宣告 arms、sheds 與 transitions', () => {
		const plain = new BossLook()
		expect(plain.arms).toEqual({})
		expect(plain.arm('anything')).toBe('')

		class ClockDummy extends BossLook {
			arms = { chime: 'Chime', slam: 'Slam' }
			sheds = [{ phase: 2, takes: (b: string) => b.startsWith('Shell') }]
			transitions = { pause: { clip: 'Pause', length: 2.0 } }
		}
		const d = new ClockDummy()
		expect(d.arm('chime')).toBe('Chime')
		expect(d.arm('other')).toBe('')
		expect(d.sheds[0].takes('Shell0')).toBe(true)
		expect(d.transitions.pause.length).toBe(2.0)
	})
})

describe('計時者的外觀與資料', () => {
	it('登記在 LOOKS，高 3.4 公尺，使用 walk.stride（不另設 stride 欄位）', () => {
		expect(look.model).toBe('boss_timekeeper.glb')
		expect(look.height).toBeCloseTo(3.4, 2)
		expect(look.walk.clip).toBe('Walk')
		expect(look.walk.stride).toBeGreaterThan(0)
		expect(Object.prototype.hasOwnProperty.call(look, 'stride')).toBe(false)
		expect(look.stanceAt(0)).toBeNull()
		expect(look.stanceAt(1)).toBeNull()
		expect(look.stanceAt(2)?.clip).toBe('IdleRage')
		for (const [move, suffix] of [
			['toll', 'Toll'],
			['fall', 'Fall'],
			['sweep', 'Sweep'],
			['seal', 'Seal'],
		])
			expect(look.arm(move)).toBe(suffix)
		expect(look.transitions.feignDown.clip).toBe('FeignDown')
		expect(look.transitions.wound.clip).toBe('Wound')
		expect(look.transitions.riseAlone.clip).toBe('RiseAlone')
	})

	it('面數約 2～3 萬面，含 Shell0..Shell7、鉛錘、胸框、背後石柄與長柄石夯', () => {
		let tris = 0
		const meshes: string[] = []
		model.scene.traverse((o: any) => {
			if (o.isMesh && o.geometry.index) {
				tris += o.geometry.index.count / 3
				meshes.push(o.name)
			}
		})
		expect(tris).toBeGreaterThanOrEqual(19000)
		expect(tris).toBeLessThanOrEqual(30000)
		for (const name of ['tamper', 'chest_frame', 'back_handle', 'emblem_chest', 'plumb_bob'])
			expect(meshes, name).toContain(name)
		const bones = bonesByName(model.scene)
		for (let i = 0; i < 8; i++) expect(bones[`Shell${i}`], `Shell${i}`).toBeDefined()
		for (const b of [
			'Hips',
			'Spine',
			'Chest',
			'Neck',
			'Head',
			'HandL',
			'HandR',
			'LeftFoot',
			'RightFoot',
		])
			expect(bones[b], b).toBeDefined()
		// 靜置高度必須精準為 2.0（normalizeGlb 縮放後才會精準為 3.4m 且腳底貼地）
		model.scene.updateMatrixWorld(true)
		const box = new THREE.Box3().setFromObject(model.scene)
		expect(box.min.y).toBeGreaterThanOrEqual(-0.02)
		expect(box.max.y).toBeCloseTo(2.0, 2)
	})
})

describe('計時者的動作', () => {
	it('19 段動作都存在且長度符合規範', () => {
		expect(model.animations.length).toBe(19)
		expect(clip('Idle').duration).toBeCloseTo(2.8, 2)
		expect(clip('IdleRage').duration).toBeCloseTo(2.4, 2)
		expect(clip('Walk').duration).toBeCloseTo(1.4, 2)
		for (const name of ['', 'Toll', 'Fall', 'Sweep', 'Seal']) {
			expect(clip('Windup' + name).duration).toBeCloseTo(0.733, 2)
			expect(clip('Strike' + name).duration).toBeCloseTo(0.667, 2)
		}
		expect(clip('Hit').duration).toBeCloseTo(0.6, 2)
		expect(clip('Fall').duration).toBeCloseTo(1.5, 2)
		expect(clip('Down').duration).toBeCloseTo(1.0, 2)
		expect(clip('FeignDown').duration).toBeCloseTo(2.0, 2)
		expect(clip('Wound').duration).toBeCloseTo(3.0, 2)
		expect(clip('RiseAlone').duration).toBeCloseTo(3.5, 2)
	})

	it('每招與過場首尾相接，待機／走路循環無接縫', () => {
		const idle = posed('Idle', 0)
		for (const name of ['', 'Toll', 'Fall', 'Sweep', 'Seal']) {
			expect(apart(posed('Windup' + name, 0.033), idle), 'start ' + name).toBeLessThan(0.05)
			expect(
				apart(posed('Windup' + name, 0.45), posed('Strike' + name, 0.033)),
				'join ' + name,
			).toBeLessThan(0.05)
			expect(apart(posed('Strike' + name, 0.666), idle), 'end ' + name).toBeLessThan(0.05)
		}
		expect(apart(idle, posed('Idle', 2.799))).toBeLessThan(0.05)
		expect(apart(posed('IdleRage', 0), posed('IdleRage', 2.399))).toBeLessThan(0.05)
		expect(apart(posed('Walk', 0), posed('Walk', 1.399))).toBeLessThan(0.05)
		expect(apart(posed('Fall', 1.499), posed('Down', 0))).toBeLessThan(0.05)
		expect(apart(posed('Down', 0), posed('FeignDown', 0))).toBeLessThan(0.05)
		expect(apart(posed('FeignDown', 1.999), posed('Wound', 0))).toBeLessThan(0.05)
		expect(apart(posed('Wound', 2.999), idle)).toBeLessThan(0.05)
		expect(apart(posed('Down', 0), posed('RiseAlone', 0))).toBeLessThan(0.05)
		expect(apart(posed('RiseAlone', 3.499), posed('IdleRage', 0))).toBeLessThan(0.05)
	})

	it('Walk 雙腳前後移動幅度與 walk.stride 相符', () => {
		const mixer = new THREE.AnimationMixer(model.scene)
		const action = mixer.clipAction(clip('Walk')).play()
		const bones = bonesByName(model.scene)
		let zMin = Infinity
		let zMax = -Infinity
		const v = new THREE.Vector3()
		for (let t = 0; t <= 1.4; t += 1 / 30) {
			mixer.setTime(t)
			model.scene.updateMatrixWorld(true)
			for (const name of ['LeftFoot', 'RightFoot']) {
				;(bones[name] as any).getWorldPosition(v)
				zMin = Math.min(zMin, v.z)
				zMax = Math.max(zMax, v.z)
			}
		}
		action.stop()
		const measured = 2 * (zMax - zMin) * (look.height / 2)
		expect(Math.abs(measured - look.walk.stride)).toBeLessThan(0.35)
	})

	it('所有動作逐幀取樣都沒有關節翻轉', () => {
		for (const a of model.animations) {
			let last = posed(a.name, 0)
			for (let t = 1 / 60; t < a.duration; t += 1 / 60) {
				const now = posed(a.name, t)
				expect(apart(last, now), `${a.name} ${t.toFixed(2)}`).toBeLessThan(0.9)
				last = now
			}
		}
	})
})
