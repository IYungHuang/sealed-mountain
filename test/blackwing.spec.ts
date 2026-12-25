// 黑翼：翼獸骨架結構、22 段動作銜接、BossLook 多高度抽象介面與純資料複用
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { BossLook, lookOf } from '../client/game/bosses.js'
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

describe('BossLook 多高度介面與複用', () => {
	it('基底 BossLook 預設支援 altitudeAt 與 transitions，不需寫死特定魔王名稱', () => {
		const plain = new BossLook()
		expect(plain.altitudes).toBeNull()
		expect(plain.altitudeAt('air')).toBeNull()
		expect(plain.transitions).toEqual({})

		class SecondWing extends BossLook {
			altitudes = {
				air: { clip: 'Hover', length: 2.0, y: 1.8, chest: 2.4, tagY: 4.0 },
				ground: { clip: 'Rest', length: 3.0, y: 0, chest: 1.6, tagY: 2.8 },
			}
			transitions = { takeoff: { clip: 'Up', length: 1.0, from: 'ground', to: 'air' } }
		}
		const second = new SecondWing()
		expect(second.altitudeAt('ground')?.clip).toBe('Rest')
		expect(second.altitudeAt('unknown')?.clip).toBe('Hover')
		expect(second.transitions.takeoff.length).toBe(1.0)
	})
})

describe('黑翼的外觀與資料', () => {
	it('登記在 LOOKS，三種高度空間欄位、招式後綴與轉場動作皆為資料', () => {
		expect(look.model).toBe('boss_blackwing.glb')
		expect(look.height).toBeGreaterThan(4.5)
		expect(look.gap).toBeGreaterThanOrEqual(3.8)
		expect(look.jump).toBeGreaterThan(0)
		expect(look.altitudeAt('air').clip).toBe('Idle')
		expect(look.altitudeAt('perch').clip).toBe('IdlePerch')
		expect(look.altitudeAt('perch').perchOffset).toHaveLength(3)
		expect(look.altitudeAt('ground').clip).toBe('IdleGround')
		expect(look.altitudeAt('ground').hit).toBe('HitGround')
		expect(look.altitudeAt('ground').fall).toBe('FallGround')
		expect(look.altitudeAt('unknown').clip).toBe('Idle')
		for (const [move, suffix] of [
			['stoop', 'Stoop'],
			['gale', 'Gale'],
			['rake', 'Rake'],
			['scatter', 'Scatter'],
		])
			expect(look.arm(move)).toBe(suffix)
		expect(look.transitions.takeoff.clip).toBe('Takeoff')
		expect(look.transitions.land.clip).toBe('Land')
		expect(look.transitions.iceFall.clip).toBe('IceFall')
		expect(look.transitions.roar.clip).toBe('Roar')
		expect(look.transitions.down.clip).toBe('Down')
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
	it('三種待機、起降、四招揮擊、空中/地面受擊倒下與演出都存在且長度正確', () => {
		for (const alt of Object.values(look.altitudes) as Array<{ clip: string; length: number }>)
			expect(clip(alt.clip).duration).toBeCloseTo(alt.length, 2)
		for (const name of ['', 'Stoop', 'Gale', 'Rake', 'Scatter']) {
			expect(clip('Windup' + name).duration).toBeCloseTo(0.733, 2)
			expect(clip('Strike' + name).duration).toBeCloseTo(0.667, 2)
		}
		for (const tr of Object.values(look.transitions) as Array<{ clip: string; length: number }>)
			expect(clip(tr.clip).duration).toBeCloseTo(tr.length, 2)
		expect(clip('Hit').duration).toBeCloseTo(0.6, 2)
		expect(clip('HitGround').duration).toBeCloseTo(0.6, 2)
		expect(clip('Fall').duration).toBeCloseTo(1.5, 2)
		expect(clip('FallGround').duration).toBeCloseTo(1.5, 2)
	})

	it('每一招舉到頂接進揮擊，起降／俯衝落地／受擊／倒下與怒吼首尾相接', () => {
		for (const name of ['', 'Stoop', 'Gale', 'Rake', 'Scatter'])
			expect(
				apart(posed('Windup' + name, 0.45), posed('Strike' + name, 0.033)),
				name || 'default',
			).toBeLessThan(0.05)
		expect(apart(posed('Idle', 0), posed('Idle', 2.399))).toBeLessThan(0.05)
		expect(apart(posed('IdlePerch', 0), posed('IdlePerch', 2.799))).toBeLessThan(0.05)
		expect(apart(posed('IdleGround', 0), posed('IdleGround', 2.799))).toBeLessThan(0.05)
		expect(apart(posed('IdleGround', 0), posed('Takeoff', 0))).toBeLessThan(0.05)
		expect(apart(posed('Takeoff', 1.199), posed('Idle', 0))).toBeLessThan(0.05)
		expect(apart(posed('Idle', 0), posed('Land', 0))).toBeLessThan(0.05)
		expect(apart(posed('Land', 1.199), posed('IdleGround', 0))).toBeLessThan(0.05)
		expect(apart(posed('StrikeStoop', 0.666), posed('IdleGround', 0))).toBeLessThan(0.05)
		expect(apart(posed('HitGround', 0), posed('IdleGround', 0))).toBeLessThan(0.05)
		expect(apart(posed('HitGround', 0.599), posed('IdleGround', 0))).toBeLessThan(0.05)
		expect(apart(posed('IceFall', 1.399), posed('Down', 0))).toBeLessThan(0.05)
		expect(apart(posed('Fall', 1.499), posed('Down', 0))).toBeLessThan(0.05)
		expect(apart(posed('FallGround', 1.499), posed('Down', 0))).toBeLessThan(0.05)
		expect(apart(posed('Roar', 0), posed('Idle', 0))).toBeLessThan(0.05)
		expect(apart(posed('Roar', 1.599), posed('Idle', 0))).toBeLessThan(0.05)
	})

	it('四態高度順序正確（空中 > 停高處 > 落地 > 倒下）', () => {
		const hipsY = (name: string) => {
			const mixer = new THREE.AnimationMixer(model.scene)
			mixer.clipAction(clip(name)).play()
			mixer.setTime(0)
			const y = bonesByName(model.scene)['Hips'].position.y
			mixer.stopAllAction()
			return y
		}
		expect(hipsY('Idle')).toBeGreaterThan(hipsY('IdlePerch'))
		expect(hipsY('IdlePerch')).toBeGreaterThan(hipsY('IdleGround'))
		expect(hipsY('IdleGround')).toBeGreaterThan(hipsY('Down'))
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
