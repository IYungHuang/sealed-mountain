import { beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { BossCine } from '../client/game/core.js'
import { BowLayer } from '../client/game/pose/bow.js'
import { Fixed, Open, Shaft } from '../client/game/pose/grip.js'
import { PoseStack } from '../client/game/pose/layer.js'
import { HERO_WRISTS, WristLayer } from '../client/game/pose/wrist.js'
import { loadHero } from './helpers.js'

const HEROES = [
	['騎士', 'hero_knight_courier', ['Weapon']],
	['法師', 'hero_mage_timer', ['HandL', 'HandR']],
	['弓手', 'hero_archer_warden', ['HandL', 'HandR']],
	['聖騎士', 'hero_paladin_grip', ['HandL', 'HandR']],
] as const

/** 照遊戲的順序搭好姿勢層；weights 決定各動作混多少 */
async function stage(kind: number) {
	const { scene, animations } = await loadHero(HEROES[kind][1])
	const mixer = new THREE.AnimationMixer(scene)
	const bow = BowLayer.create(THREE, scene)
	const wrists = WristLayer.create(THREE, scene, HERO_WRISTS[kind], bow)!
	const stack = new PoseStack([bow, wrists])
	const actions = new Map<string, any>()
	for (const clip of animations) {
		const a = mixer.clipAction(clip).play()
		a.paused = true
		a.setEffectiveWeight(0)
		actions.set(clip.name, a)
	}
	const at = (name: string) =>
		new THREE.Vector3().setFromMatrixPosition(scene.getObjectByName(name).matrixWorld)
	return {
		clips: animations as { name: string; duration: number }[],
		scene,
		wrists,
		at,
		step(mix: [string, number, number][], solve = true, dt = 1 / 60) {
			stack.restore()
			for (const a of actions.values()) a.setEffectiveWeight(0)
			for (const [name, time, weight] of mix) {
				actions.get(name).time = Math.max(0, time)
				actions.get(name).setEffectiveWeight(weight)
			}
			mixer.update(0)
			const captured = mix.some(([n]) => BossCine.CAPTURED.includes(n)) ? 1 : 0
			if (solve) stack.step({ dt, floorY: 0, captured })
			scene.updateWorldMatrix(true, true)
		},
	}
}

HEROES.forEach(([who, , holds], kind) =>
	describe(`${who}的手腕`, () => {
		let s: Awaited<ReturnType<typeof stage>>
		beforeAll(async () => {
			s = await stage(kind)
		})

		it('每個動作：手接在前臂上，手腕不折斷', () => {
			let frames = 0
			let bent = 0
			for (const clip of s.clips) {
				for (let i = 0; i < 12; i++) s.step([[clip.name, 0, 1]])
				for (let t = 0; t <= clip.duration; t += 1 / 60) {
					s.step([[clip.name, t, 1]])
					for (const m of s.wrists.measure()) {
						const where = `${clip.name} ${t.toFixed(2)}s ${m.name}`
						expect(m.gap, where).toBeLessThan(0.002)
						expect(m.bend, where).toBeLessThan(100)
						frames++
						if (m.bend > 70) bent++
					}
				}
			}
			// 盾綁在前臂上，聖騎士的左手只能靠手肘
			expect(bent / frames).toBeLessThan(kind === 3 ? 0.12 : 0.03)
		})

		it('動作交接到一半，手也不會脫開', () => {
			for (const clip of s.clips)
				for (let i = 0; i <= 10; i++) {
					s.step([
						['Idle', 0.3, 1 - i / 10],
						[clip.name, clip.duration / 2, i / 10],
					])
					for (const m of s.wrists.measure()) expect(m.gap, clip.name).toBeLessThan(0.002)
				}
		})

		// 弓手的手本來就由拉弓那一層搬動，另外在 bow.spec 測
		it.skipIf(kind === 2)('武器一動也不動：只轉拳頭和手臂', () => {
			for (const clip of s.clips) {
				const t = clip.duration * 0.4
				const read = () => holds.map((h) => s.scene.getObjectByName(h).matrix.toArray())
				s.step([[clip.name, t, 1]], false)
				const before = read()
				s.step([[clip.name, t, 1]])
				expect(read()).toEqual(before)
			}
		})

		it('姿勢不變時手肘不晃', () => {
			for (const clip of s.clips.filter((c) => c.name.startsWith('Ready') || c.name === 'Down')) {
				const pose: [string, number, number][] = [[clip.name, clip.duration, 1]]
				for (let i = 0; i < 40; i++) s.step(pose)
				const elbows = ['LeftLowerArm', 'RightLowerArm']
				const before = elbows.map(s.at)
				for (let i = 0; i < 20; i++) {
					s.step(pose)
					elbows.forEach((e, k) =>
						expect(s.at(e).distanceTo(before[k]), clip.name).toBeLessThan(0.02),
					)
				}
			}
		})
	}),
)

describe('握法', () => {
	const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize()
	const left = (grip: any, a: any, b: any) => {
		const q = new THREE.Quaternion()
		grip.turn(THREE, a, b, q)
		return { q, deg: (a.clone().applyQuaternion(q).angleTo(b) * 180) / Math.PI }
	}
	it('柄：繞著柄轉到前臂那一側，柄最多斜幾度', () => {
		expect(left(new Shaft(), v(0, 0, 1), v(1, 0, -0.2)).deg).toBeLessThan(0.1)
		const { q, deg } = left(new Shaft([0, 1, 0], 20), v(0, 0, 1), v(1, 1, 0))
		expect(deg).toBeCloseTo(25, 0)
		expect(
			(v(0, 1, 0)
				.applyQuaternion(q)
				.angleTo(v(0, 1, 0)) *
				180) /
				Math.PI,
		).toBeLessThan(20.1)
	})
	it('空手留一點自然的彎；盾牌不轉', () => {
		expect(left(new Open(25), v(0, 0, 1), v(1, 0, 0)).deg).toBeCloseTo(25, 1)
		expect(left(new Fixed(), v(0, 0, 1), v(1, 0, 0)).deg).toBeCloseTo(90, 1)
	})
})
