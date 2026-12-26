import { beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { LIVERIES } from '../client/game/livery.js'
import { planArms } from '../client/game/pose/armPlan.js'
import { armPlanFor } from '../client/game/pose/plans/index.js'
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
	['聖騎士', 'hero_paladin_crier', ['HandL', 'HandR']],
] as const

/** 照遊戲的順序搭好姿勢層；solved 是 false 就只有動作檔加拉弓 */
async function stage(kind: number, solved = true) {
	const model = HEROES[kind][1]
	const { scene, animations: clips } = await loadHero(model)
	const plan = await armPlanFor(`${model}.glb`)
	const animations = solved ? planArms(THREE, scene, clips, HERO_WRISTS[kind], plan) : clips
	const mixer = new THREE.AnimationMixer(scene)
	const bow = BowLayer.create(THREE, scene)
	const wrists = WristLayer.create(THREE, scene, HERO_WRISTS[kind], bow)!
	const stack = new PoseStack(solved ? [bow, wrists] : [bow])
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
		step(mix: [string, number, number][], dt = 1 / 60) {
			stack.restore()
			for (const a of actions.values()) a.setEffectiveWeight(0)
			for (const [name, time, weight] of mix) {
				actions.get(name).time = Math.max(0, time)
				actions.get(name).setEffectiveWeight(weight)
			}
			mixer.update(0)
			const captured = mix.some(([n]) => BossCine.CAPTURED.includes(n)) ? 1 : 0
			stack.step({ dt, floorY: 0, captured })
			scene.updateWorldMatrix(true, true)
		},
	}
}

const SIDES = ['Left', 'Right']
/** 真人動捕實測手腕彎角上限（HANDOFF：揮砍/大劍/投擲 95% 為 61～62°，最大 66～68°） */
const MOCAP_BEND_MAX = 72
const MOCAP_BEND_HIGH = 62
/** 已換成全身動捕的英雄編號（四位英雄皆適用真人實測上限） */
const MOCAP_HEROES = new Set([0, 1, 2, 3])
/** 手肘相對肩膀的位置 */
const elbows = (s: Awaited<ReturnType<typeof stage>>) =>
	SIDES.map((k) => s.at(`${k}LowerArm`).sub(s.at(`${k}UpperArm`)))

it('遊戲裡穿的每一套都有規劃好的手臂走法', async () => {
	for (const [kind, livery] of LIVERIES.entries()) {
		expect(livery.file).toBe(`${HEROES[kind][1]}.glb`)
		expect(Object.keys((await armPlanFor(livery.file)).clips).length).toBeGreaterThan(20)
	}
})

HEROES.forEach(([who, , holds], kind) =>
	describe(`${who}的手腕`, () => {
		let s: Awaited<ReturnType<typeof stage>>
		let raw: Awaited<ReturnType<typeof stage>>
		beforeAll(async () => {
			s = await stage(kind)
			raw = await stage(kind, false)
		})

		it('每個動作：手接在前臂上、手腕不折斷、手肘不瞬移', () => {
			let frames = 0
			let bent = 0
			let wrung = 0
			for (const clip of s.clips) {
				for (let i = 0; i < 12; i++) for (const x of [s, raw]) x.step([[clip.name, 0, 1]])
				let last = elbows(s)
				let past = elbows(raw)
				const own: number[][] = []
				const base: number[][] = []
				for (let t = 1 / 60; t <= clip.duration; t += 1 / 60) {
					for (const x of [s, raw]) x.step([[clip.name, t, 1]])
					const now = elbows(s)
					const was = elbows(raw)
					own.push(now.map((e, i) => e.distanceTo(last[i])))
					base.push(was.map((e, i) => e.distanceTo(past[i])))
					last = now
					past = was
					const maxBend = MOCAP_HEROES.has(kind) ? MOCAP_BEND_MAX : 90
					const highBend = MOCAP_HEROES.has(kind) ? MOCAP_BEND_HIGH : 65
					for (const m of s.wrists.measure()) {
						const where = `${clip.name} ${t.toFixed(2)}s ${m.name}`
						expect(m.gap, where).toBeLessThan(0.002)
						expect(m.bend, where).toBeLessThan(maxBend)
						frames++
						if (m.bend > highBend) bent++
						if (Math.abs(m.turned ?? 0) > 100) wrung++
					}
					// 兩隻手握同一根柄時，前臂不能疊在一起
					if (kind === 0)
						expect(s.wrists.apart(), `${clip.name} ${t.toFixed(2)}s`).toBeGreaterThan(0.04)
				}
				// 動作本來就快的地方手肘跟著快；比前後幾格都多出一截才算瞬移
				own.forEach((f, i) =>
					f.forEach((far, k) => {
						const usual = Math.max(...base.slice(Math.max(0, i - 2), i + 3).map((b) => b[k]))
						expect(far - usual, `${clip.name} ${SIDES[k]} ${i}`).toBeLessThan(0.1)
					}),
				)
			}
			// 盾綁在前臂上，聖騎士的左手只能靠手肘
			expect(bent / frames).toBeLessThan(kind === 3 ? 0.06 : 0.03)
			// 前臂不能像擰毛巾一樣轉過頭
			expect(wrung / frames).toBeLessThan(0.02)
		})

		it('動作交接：手不脫開、不折斷，手肘不會突然換邊', () => {
			for (const clip of s.clips)
				for (const time of [0, clip.duration]) {
					const mix = (x: typeof s, i: number) => {
						// 和 client.js 的 blend 一樣的節奏
						const k = i < 0 ? 0 : 1 - Math.exp((-20 * (i + 1)) / 60)
						x.step([
							['Idle', 0.3, clip.name === 'Idle' ? 1 : 1 - k],
							...(clip.name === 'Idle' ? [] : [[clip.name, time, k] as [string, number, number]]),
						])
						return elbows(x)
					}
					for (let i = 0; i < 5; i++) for (const x of [s, raw]) mix(x, -1)
					let last = elbows(s)
					let past = elbows(raw)
					for (let i = 0; i < 16; i++) {
						const now = mix(s, i)
						const was = mix(raw, i)
						for (const m of s.wrists.measure()) {
							expect(m.gap, clip.name).toBeLessThan(0.002)
							expect(m.bend, `${clip.name} ${i} ${m.name}`).toBeLessThan(115)
						}
						now.forEach((e, k) =>
							expect(
								e.distanceTo(last[k]) - was[k].distanceTo(past[k]),
								`${clip.name} ${i} ${SIDES[k]}`,
							).toBeLessThan(0.17),
						)
						last = now
						past = was
					}
				}
		})

		it('手腕這一層不動武器：和只有動作檔加拉弓時在同一個地方', () => {
			for (const clip of s.clips) {
				const t = clip.duration * 0.4
				for (let i = 0; i < 12; i++) for (const x of [s, raw]) x.step([[clip.name, t, 1]])
				for (const h of holds) {
					const [a, b] = [s, raw].map((x) => x.scene.getObjectByName(h).matrixWorld.toArray())
					a.forEach((v: number, i: number) => expect(v, `${clip.name} ${h}`).toBeCloseTo(b[i], 4))
				}
			}
		})

		it('姿勢不變時手肘不晃', () => {
			for (const clip of s.clips) {
				const pose: [string, number, number][] = [[clip.name, clip.duration, 1]]
				for (let i = 0; i < 30; i++) s.step(pose)
				const before = elbows(s)
				s.step(pose)
				elbows(s).forEach((e, k) => expect(e.distanceTo(before[k]), clip.name).toBeLessThan(0.001))
			}
		})
	}),
)

describe('握法', () => {
	const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).normalize()
	const settle = (grip: any, angle: number, a: any, b: any) => {
		const q = grip.at(THREE, angle, new THREE.Quaternion())
		grip.settle(THREE, a, b, q)
		return { q, deg: (a.clone().applyQuaternion(q).angleTo(b) * 180) / Math.PI }
	}
	it('柄：照規劃的角度繞柄轉，剩下的靠柄在掌心斜，最多斜幾度', () => {
		expect(settle(new Shaft(), Math.PI / 2, v(0, 0, 1), v(1, 0, 0)).deg).toBeLessThan(0.1)
		const { q, deg } = settle(new Shaft([0, 1, 0], 20), Math.PI / 2, v(0, 0, 1), v(1, 1, 0))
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
		expect(settle(new Open(25), 0, v(0, 0, 1), v(1, 0, 0)).deg).toBeCloseTo(25, 1)
		expect(settle(new Fixed(), 1, v(0, 0, 1), v(1, 0, 0)).deg).toBeCloseTo(90, 1)
	})
})
