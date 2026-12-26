// 通用角色穿模閘門測試：依 GLB extras.colliders（不綁死人形骨名）驗證
// 1) 碰撞體資料契約完整；2) 武器／盾牌不穿地；3) 布料模擬後骨段端點與中點不穿入雙腿膠囊。
import { describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { createCloth } from '../client/game/cloth.js'
import { readColliders } from '../client/game/pose/collider.js'
import { PoseStack } from '../client/game/pose/layer.js'
import { planArms } from '../client/game/pose/armPlan.js'
import { armPlanFor } from '../client/game/pose/plans/index.js'
import { BowLayer } from '../client/game/pose/bow.js'
import { HERO_WRISTS, WristLayer } from '../client/game/pose/wrist.js'
import { loadHero } from './helpers.js'

const HEROES = [
	['騎士', 'hero_knight_courier', 0, ['Weapon']],
	['法師', 'hero_mage_timer', 1, ['HandR']],
	['弓手', 'hero_archer_warden', 2, ['HandL']],
	['聖騎士', 'hero_paladin_crier', 3, ['HandL', 'HandR']],
] as const

describe('通用穿模閘門（ColliderSpec + ClearancePass + ClothLayer）', () => {
	it.each(HEROES)(
		'%s：GLB 內建 extras.colliders 且武器／盾牌在常態與爬梯動作不穿地',
		async (_who, model, kind, holdBones) => {
			const { scene, animations: rawClips } = await loadHero(model)
			const colliders = readColliders(THREE, scene)
			expect(colliders.length).toBeGreaterThanOrEqual(4)
			for (const c of colliders) {
				expect(c.spec.radius).toBeGreaterThan(0.05)
				expect(c.spec.radius).toBeLessThan(0.4)
			}

			const plan = await armPlanFor(`${model}.glb`)
			const clips = planArms(THREE, scene, rawClips, HERO_WRISTS[kind], plan)
			const mixer = new THREE.AnimationMixer(scene)
			const bow = BowLayer.create(THREE, scene)
			const wrists = WristLayer.create(THREE, scene, HERO_WRISTS[kind], bow)!
			const stack = new PoseStack([bow, wrists])
			const actions = new Map(
				clips.map((c: any) => {
					const a = mixer.clipAction(c).play()
					a.paused = true
					a.setEffectiveWeight(0)
					return [c.name, a]
				}),
			)

			const mesh = scene.getObjectByProperty('isSkinnedMesh', true)
			const posAttr = mesh.geometry.attributes.position
			const si = mesh.geometry.attributes.skinIndex
			const sw = mesh.geometry.attributes.skinWeight
			const holdIdx = new Set(
				holdBones
					.map((n) => mesh.skeleton.bones.findIndex((b: any) => b.name === n))
					.filter((i) => i >= 0),
			)
			const verts: number[] = []
			for (let i = 0; i < posAttr.count; i += 6) {
				for (let k = 0; k < 4; k++) {
					if (holdIdx.has(si.getComponent(i, k)) && sw.getComponent(i, k) > 0.5) {
						verts.push(i)
						break
					}
				}
			}

			const checkClips = ['Idle', 'Run', 'Walk', 'Ward', 'ReadyGuard', 'ReadyDefend', 'Oath']
			const v = new THREE.Vector3()
			for (const name of checkClips) {
				const act = actions.get(name)
				if (!act) continue
				for (const a of actions.values()) a.setEffectiveWeight(0)
				act.setEffectiveWeight(1)
				const dur = act.getClip().duration
				for (let t = 0; t <= dur + 1e-4; t += Math.max(0.1, dur / 6)) {
					stack.restore()
					act.time = Math.min(t, dur)
					mixer.update(0)
					stack.step({ dt: 1 / 30, floorY: 0, captured: 0 })
					scene.updateWorldMatrix(true, true)
					let minY = Infinity
					for (const vi of verts) {
						mesh.getVertexPosition(vi, v)
						if (v.y < minY) minY = v.y
					}
					// ClearancePass 避讓後不可深穿地面
					expect(minY, `${model} ${name}@${t.toFixed(2)}s`).toBeGreaterThan(-0.12)
				}
			}
		},
	)

	it.each(HEROES)(
		'%s：高抬腿與奔跑時布料骨段（端點與中點）不穿入雙腿膠囊',
		async (_who, model, kind) => {
			const { scene, animations: rawClips } = await loadHero(model)
			const cloth = createCloth(THREE, scene)
			if (!cloth) return

			const plan = await armPlanFor(`${model}.glb`)
			const clips = planArms(THREE, scene, rawClips, HERO_WRISTS[kind], plan)
			const mixer = new THREE.AnimationMixer(scene)
			const bow = BowLayer.create(THREE, scene)
			const wrists = WristLayer.create(THREE, scene, HERO_WRISTS[kind], bow)!
			const stack = new PoseStack([bow, wrists, cloth])
			const actions = new Map(
				clips.map((c: any) => {
					const a = mixer.clipAction(c).play()
					a.paused = true
					a.setEffectiveWeight(0)
					return [c.name, a]
				}),
			)

			const limbs = readColliders(THREE, scene, ['limb'])
			const clothPairs: [any, any][] = []
			scene.traverse((o: any) => {
				if (!o.isBone) return
				const m = /^Cloth(\d+)b$/.exec(o.name)
				if (m) {
					const prevBone = scene.getObjectByName(`Cloth${m[1]}a`)
					if (prevBone) clothPairs.push([prevBone, o])
				} else if (/^Cape[LMR][23]$/.test(o.name) && o.parent) {
					clothPairs.push([o.parent, o])
				}
			})

			const p = new THREE.Vector3()
			const prev = new THREE.Vector3()
			const mid = new THREE.Vector3()
			const tmp = new THREE.Vector3()

			for (const name of ['Run', 'Climb', 'Dodge']) {
				const act = actions.get(name)
				if (!act) continue
				for (const a of actions.values()) a.setEffectiveWeight(0)
				act.setEffectiveWeight(1)
				const dur = act.getClip().duration
				// 連續跑 18 幀讓即時布料完成碰撞推出
				for (let f = 0; f < 18; f++) {
					stack.restore()
					act.time = (dur * (f % 12)) / 12
					mixer.update(0)
					stack.step({ dt: 1 / 60, floorY: 0, captured: 0 })
				}
				scene.updateWorldMatrix(true, true)
				for (const c of limbs) c.update()
				for (const [prevBone, b] of clothPairs) {
					p.setFromMatrixPosition(b.matrixWorld)
					prev.setFromMatrixPosition(prevBone.matrixWorld)
					mid.addVectors(prev, p).multiplyScalar(0.5)
					for (const c of limbs) {
						const sdEnd = c.signedDistance(p, tmp)
						const sdMid = c.signedDistance(mid, tmp)
						expect(sdEnd, `${model} ${name} ${b.name} end vs ${c.spec.bone}`).toBeGreaterThan(-0.03)
						expect(sdMid, `${model} ${name} ${b.name} mid vs ${c.spec.bone}`).toBeGreaterThan(
							-0.042,
						)
					}
				}
			}
		},
	)

	it.each(HEROES)('%s：站著不動時布自然垂著，不會被自己的身體撐開', async (_who, model) => {
		const { scene, animations } = await loadHero(model)
		const cloth = createCloth(THREE, scene)
		if (!cloth) return
		const mixer = new THREE.AnimationMixer(scene)
		mixer.clipAction(animations.find((c: any) => c.name === 'Idle')).play()
		const parts: [any, any][] = []
		scene.traverse((o: any) => {
			const m = /^(?:(Cloth\d+)a|(Cape[LMR])([12]))$/.exec(o.name)
			if (m) parts.push([o, scene.getObjectByName(m[1] ? `${m[1]}b` : `${m[2]}${+m[3] + 1}`)])
		})
		const down = new THREE.Vector3(0, -1, 0)
		const a = new THREE.Vector3()
		const b = new THREE.Vector3()
		/** 每一段離「垂直往下」幾度 */
		const lean = () => {
			scene.updateWorldMatrix(true, true)
			return parts.map(([p, q]) => {
				a.setFromMatrixPosition(p.matrixWorld)
				b.setFromMatrixPosition(q.matrixWorld).sub(a)
				return THREE.MathUtils.radToDeg(b.angleTo(down))
			})
		}
		const extra = parts.map(() => 0)
		// 先讓布靜下來 2 秒，再取 2 秒的平均，風一陣一陣的不影響
		for (let i = 0; i < 240; i++) {
			cloth.restore()
			mixer.update(1 / 60)
			const guide = i >= 120 ? lean() : []
			cloth.step({ dt: 1 / 60, floorY: 0 })
			if (i >= 120) lean().forEach((d, k) => (extra[k] += (d - guide[k]) / 120))
		}
		parts.forEach(([p], k) =>
			expect(extra[k], `${model} ${p.name} 比動作本身多張開幾度`).toBeLessThan(35),
		)
	})
})
