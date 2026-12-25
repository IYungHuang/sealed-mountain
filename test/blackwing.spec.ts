// 黑翼：翼獸骨架結構、20 段動作銜接與三種高度待機資料
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { lookOf } from '../client/game/bosses.js'
import { bonesByName } from '../client/game/pose/layer.js'
import { loadHero } from './helpers.js'

const look = lookOf('blackwing') as any
let model: any
beforeAll(async () => {
	model = await loadHero('boss_blackwing')
})
const clip = (name: string) => model.animations.find((a: any) => a.name === name)
/** 某個動作的某一刻，每根骨頭的朝向 */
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

describe('黑翼的外觀與資料', () => {
	it('登記在 LOOKS，三種高度待機與招式後綴都寫成資料', () => {
		expect(look.model).toBe('boss_blackwing.glb')
		expect(look.height).toBeGreaterThan(4.5)
		expect(look.altitudeAt('air').clip).toBe('Idle')
		expect(look.altitudeAt('perch').clip).toBe('IdlePerch')
		expect(look.altitudeAt('ground').clip).toBe('IdleGround')
		expect(look.altitudeAt('unknown').clip).toBe('Idle')
		for (const [move, suffix] of [
			['stoop', 'Stoop'],
			['gale', 'Gale'],
			['rake', 'Rake'],
			['scatter', 'Scatter'],
		])
			expect(look.arm(move)).toBe(suffix)
		expect(look.transitions.takeoff).toBe('Takeoff')
		expect(look.transitions.land).toBe('Land')
		expect(look.transitions.iceFall).toBe('IceFall')
		expect(look.transitions.roar).toBe('Roar')
		expect(look.transitions.down).toBe('Down')
	})

	it('面數落在約 2～3 萬面，骨架包含兩翼至少四節＋翼膜與雙腿爪', () => {
		let tris = 0
		model.scene.traverse((o: any) => {
			if (o.isMesh && o.geometry.index) tris += o.geometry.index.count / 3
		})
		expect(tris).toBeGreaterThanOrEqual(18000)
		expect(tris).toBeLessThanOrEqual(32000)
		const bones = bonesByName(model.scene)
		for (const side of ['Left', 'Right']) {
			for (const part of ['WingShoulder', 'WingElbow', 'WingWrist', 'WingTip', 'WingMembrane'])
				expect(bones[side + part], side + part).toBeDefined()
			for (const part of ['UpperLeg', 'LowerLeg', 'Foot', 'Talon'])
				expect(bones[side + part], side + part).toBeDefined()
		}
	})
})

describe('黑翼的動作', () => {
	it('三種待機、起降、四招揮擊與反應演出都存在且長度正確', () => {
		for (const alt of Object.values(look.altitudes) as Array<{ clip: string; length: number }>)
			expect(clip(alt.clip).duration).toBeCloseTo(alt.length, 2)
		for (const name of ['', 'Stoop', 'Gale', 'Rake', 'Scatter']) {
			expect(clip('Windup' + name).duration).toBeCloseTo(0.733, 2)
			expect(clip('Strike' + name).duration).toBeCloseTo(0.667, 2)
		}
		expect(clip('Takeoff').duration).toBeCloseTo(1.2, 2)
		expect(clip('Land').duration).toBeCloseTo(1.2, 2)
		expect(clip('Hit').duration).toBeCloseTo(0.6, 2)
		expect(clip('IceFall').duration).toBeCloseTo(1.4, 2)
		expect(clip('Roar').duration).toBeCloseTo(1.6, 2)
		expect(clip('Fall').duration).toBeCloseTo(1.5, 2)
		expect(clip('Down').duration).toBeCloseTo(1.0, 2)
	})

	it('每一招舉到頂都順利接進揮擊，起降與空中待機首尾相接', () => {
		for (const name of ['', 'Stoop', 'Gale', 'Rake', 'Scatter'])
			expect(
				apart(posed('Windup' + name, 0.45), posed('Strike' + name, 0.033)),
				name || 'default',
			).toBeLessThan(0.05)
		expect(apart(posed('Idle', 0), posed('Idle', 2.4))).toBeLessThan(0.05)
		expect(apart(posed('IdlePerch', 0), posed('IdlePerch', 2.8))).toBeLessThan(0.05)
		expect(apart(posed('IdleGround', 0), posed('IdleGround', 2.8))).toBeLessThan(0.05)
		expect(apart(posed('IdleGround', 0), posed('Takeoff', 0))).toBeLessThan(0.05)
		expect(apart(posed('Takeoff', 1.2), posed('Idle', 0))).toBeLessThan(0.05)
		expect(apart(posed('Idle', 0), posed('Land', 0))).toBeLessThan(0.05)
		expect(apart(posed('Land', 1.2), posed('IdleGround', 0))).toBeLessThan(0.05)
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
