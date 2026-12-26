// 敵人的雙手兵器：該握著的時候副手真的在柄上，柄不從自己的肚子穿過去。尺寸與 tools/livery/clasp.py 一致
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { bonesByName } from '../client/game/pose/layer.js'
import { loadHero } from './helpers.js'

type V3 = [number, number, number]
interface Held {
	model: string
	/** 柄上一點、柄的方向、副手掌心：靜置時的模型座標 */
	haft: V3
	way: V3
	palm: V3
	/** 柄尾到主手多長 */
	butt: number
	/** 軀幹的半寬與半深：柄不能進到這裡面 */
	trunk: [number, number]
	/** 一直握著的那幾段：[動作, 從幾秒, 到幾秒] */
	spans: [string, number, number][]
}
const IMPACT = 0.267
const HELD: Held[] = [
	{
		model: 'boss_gaffer',
		haft: [-0.47, 0.926, 0.11],
		way: [0, 0, 1],
		palm: [0.47, 0.926, 0.11],
		butt: 0.38,
		trunk: [0.16, 0.12],
		spans: [
			['Idle', 0, 2.8],
			['Walk', 0, 1.7],
			['Windup', 0.45, 0.733],
			['Strike', 0, 0.667],
			['WindupSweep', 0.45, 0.733],
			['StrikeSweep', IMPACT, 0.3],
			['StrikeBack', IMPACT, 0.4],
			['StrikeDrag', IMPACT, 0.4],
			['StrikeCall', IMPACT, 0.4],
		],
	},
	{
		model: 'boss_timekeeper',
		haft: [-0.401, 0.945, 0.05],
		way: [0, 0, 1],
		palm: [0.401, 0.925, 0.05],
		butt: 0.55,
		trunk: [0.12, 0.08],
		spans: [
			['IdleRage', 0, 2.4],
			['Windup', 0.45, 0.733],
			['Strike', 0, 0.4],
			['StrikeToll', IMPACT, 0.4],
			['StrikeFall', 0, 0.4],
			['StrikeSweep', IMPACT, 0.4],
			['StrikeSeal', IMPACT, 0.4],
		],
	},
	{
		model: 'foe_bolter',
		haft: [-0.335, 0.45, 0],
		way: [0, -0.819, 0.574],
		palm: [0.318, 0.435, 0],
		butt: 0.1,
		trunk: [0.06, 0.04],
		spans: [
			['Idle', 0, 3],
			['Windup', 0.45, 0.733],
			['Strike', 0, 0.667],
			['WindupButt', 0.45, 0.733],
			['StrikeButt', IMPACT, 0.38],
		],
	},
]

HELD.forEach((h) =>
	describe(`${h.model} 的雙手兵器`, () => {
		let scene: any
		let clips: any[]
		let at: (bone: string, p: V3) => any
		beforeAll(async () => {
			const model = await loadHero(h.model)
			scene = model.scene
			clips = model.animations
			const bones = bonesByName(scene) as Record<string, any>
			let skin: any
			scene.traverse((o: any) => (skin ||= o.isSkinnedMesh && o))
			const rest = new Map<string, any>(
				skin.skeleton.bones.map((b: any, i: number) => [b.name, skin.skeleton.boneInverses[i]]),
			)
			at = (bone, p) =>
				new THREE.Vector3(...p).applyMatrix4(rest.get(bone)).applyMatrix4(bones[bone].matrixWorld)
		})
		function* frames(name: string, from: number, to: number) {
			const mixer = new THREE.AnimationMixer(scene)
			mixer.clipAction(clips.find((c) => c.name === name)).play()
			for (let t = from + 0.001; t < to; t += 1 / 30) {
				mixer.setTime(t)
				scene.updateMatrixWorld(true)
				yield t
			}
			mixer.stopAllAction()
		}
		/** 從主手往兵器頭走 s 的那一點 */
		const along = (s: number) => at('HandR', h.haft.map((v, i) => v + h.way[i] * s) as V3)

		it.each(h.spans)('%s：副手握在柄上', (name, from, to) => {
			for (const t of frames(name, from, to)) {
				const line = new THREE.Line3(along(-h.butt), along(0.6))
				const palm = at('HandL', h.palm)
				const near = line.closestPointToPoint(palm, true, new THREE.Vector3())
				expect(near.distanceTo(palm), `${name} ${t.toFixed(2)}s`).toBeLessThan(0.03)
			}
		})

		it.each(h.spans)('%s：柄不穿過身體', (name, from, to) => {
			const chest = new THREE.Matrix4()
			for (const t of frames(name, from, to)) {
				for (const bone of ['Spine', 'Chest']) {
					const base = at(bone, [0, 0, 0])
					chest.makeBasis(
						at(bone, [1, 0, 0]).sub(base),
						at(bone, [0, 1, 0]).sub(base),
						at(bone, [0, 0, 1]).sub(base),
					)
					chest.setPosition(base).invert()
					const root = new THREE.Vector3().setFromMatrixPosition(
						scene.getObjectByName(bone).matrixWorld,
					)
					const low = root.applyMatrix4(chest).y
					for (let s = -h.butt; s <= 0; s += 0.04) {
						const p = along(s).applyMatrix4(chest)
						if (p.y < low || p.y > low + 0.2) continue
						const deep = Math.hypot(p.x / h.trunk[0], p.z / h.trunk[1])
						expect(deep, `${name} ${t.toFixed(2)}s ${bone}`).toBeGreaterThan(1)
					}
				}
			}
		})
	}),
)
