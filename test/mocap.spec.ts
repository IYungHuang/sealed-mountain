// 驗證 tools/livery/mocap.py 的抽象介面與純資料可複用性：
// 僅靠一份純資料配方即可把 Quaternius CC0 動補與本地 JSON 動補套到任意標準 19 骨模型上，不依賴特定魔王名稱。
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { bonesByName } from '../client/game/pose/layer.js'
import { loadHero } from './helpers.js'

// 外部原檔不進版控，沒有的機器略過（位置與 mocap.py 的 default_mocap_dir 相同）
const SOURCES = process.env.MOCAP_SOURCES ?? resolve('..', 'mocap-sources', 'quaternius')
const ready = ['UAL1_Standard.glb', 'UAL2_Standard.glb'].every((f) => existsSync(join(SOURCES, f)))

describe.skipIf(!ready)('通用動補轉接引擎 (tools/livery/mocap.py)', () => {
	it('可透過純資料配方套用至任意標準 19 骨模型，保留全部網格與骨骼並維持手腕限位與首尾無縫', async () => {
		const dir = mkdtempSync(join(tmpdir(), 'mocap-reuse-'))
		const outGlb = join(dir, 'dummy_retargeted.glb')
		try {
			const py = `
import sys
sys.path.insert(0, "tools/livery")
from mocap import ClipRecipe, MocapActor, SingleToolFreeHandPolicy
from stance import Hold
holds = {
    "Left": Hold("HandL", (0.432, 0.932, 0.0), (0.0, 0.0, 1.0), 130),
    "Right": Hold("HandR", (-0.432, 0.932, 0.0), (0.0, 0.0, 1.0), 130),
}
actor = MocapActor("assets/models/foe_miner.glb", holds, SingleToolFreeHandPolicy(), bend=58, ease=0.12)
recipes = [
    ClipRecipe("Idle", 2.0, "UAL1:Idle_Loop", loop=True, kind="idle"),
    ClipRecipe("Walk", 1.2, "UAL1:Walk_Loop", loop=True, kind="walk", stride_target=0.6),
    ClipRecipe("Windup", 0.733, "UAL2:TreeChopping_Loop", t0=0.0, t1=0.4, kind="windup", pair="Test"),
    ClipRecipe("Strike", 0.667, "UAL2:TreeChopping_Loop", t0=0.4, t1=0.96, kind="strike", pair="Test"),
]
actor.bake(recipes, ${JSON.stringify(outGlb)})
print("REUSE_OK")
`
			const res = execFileSync('python3', ['-c', py], { encoding: 'utf8' })
			expect(res).toContain('REUSE_OK')

			const orig = await loadHero('foe_miner')
			const fs = await import('node:fs')
			// @ts-expect-error three 沒有附型別宣告
			const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js')
			const buf = fs.readFileSync(outGlb)
			const loader = new GLTFLoader()
			loader.register(() => ({ name: 'skip', loadTexture: async () => new THREE.Texture() }))
			const parsed: any = await loader.parseAsync(
				buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
				'',
			)
			expect(parsed.animations.map((a: any) => a.name)).toEqual([
				'Idle',
				'Walk',
				'Windup',
				'Strike',
			])
			expect(Object.keys(bonesByName(parsed.scene)).length).toBe(
				Object.keys(bonesByName(orig.scene)).length,
			)
			// 確認 Windup(0.45) 與 Strike(0.033) 精準對齊，Idle 頭尾無接縫
			const poseAt = (clipName: string, t: number) => {
				const mixer = new THREE.AnimationMixer(parsed.scene)
				const clip = parsed.animations.find((a: any) => a.name === clipName)
				mixer.clipAction(clip).play()
				mixer.setTime(t)
				const out: Record<string, any> = {}
				for (const b of Object.values(bonesByName(parsed.scene))) out[b.name] = b.quaternion.clone()
				mixer.stopAllAction()
				return out
			}
			const apart = (a: Record<string, any>, b: Record<string, any>) =>
				Math.max(...Object.keys(a).map((k) => a[k].angleTo(b[k])))
			expect(apart(poseAt('Idle', 0), poseAt('Idle', 1.999))).toBeLessThan(0.05)
			expect(apart(poseAt('Walk', 0), poseAt('Walk', 1.199))).toBeLessThan(0.05)
			expect(apart(poseAt('Windup', 0.45), poseAt('Strike', 0.033))).toBeLessThan(0.05)
			expect(apart(poseAt('Strike', 0.666), poseAt('Idle', 0))).toBeLessThan(0.05)
		} finally {
			rmSync(dir, { recursive: true, force: true })
		}
	})
})

// ── tools/livery/retarget_bosses.py 疊過真人重心的人形敵人 ──
const LAYERED = [
	'boss_brann',
	'boss_eve',
	'boss_gaffer',
	'boss_timekeeper',
	'foe_miner',
	'foe_waiting',
]

/** 主要跟著這些骨頭動的頂點，此刻最低在哪 */
function lowest(scene: any, names: string[]) {
	let low = Infinity
	const p = new THREE.Vector3()
	scene.traverse((o: any) => {
		if (!o.isSkinnedMesh) return
		const { position, skinIndex, skinWeight } = o.geometry.attributes
		const mine = names.map((n) => o.skeleton.bones.findIndex((b: any) => b.name === n))
		for (let i = 0; i < position.count; i++)
			for (let k = 0; k < 4; k++)
				if (skinWeight.getComponent(i, k) > 0.5 && mine.includes(skinIndex.getComponent(i, k))) {
					o.getVertexPosition(i, p)
					low = Math.min(low, p.applyMatrix4(o.matrixWorld).y)
				}
	})
	return low
}

describe.each(LAYERED)('%s 的動作', (file) => {
	const at = (model: any, name: string, u: number) => {
		const clip = model.animations.find((a: any) => a.name === name)
		const mixer = new THREE.AnimationMixer(model.scene)
		mixer.clipAction(clip).setLoop(THREE.LoopOnce).play().clampWhenFinished = true
		mixer.setTime(clip.duration * u)
		model.scene.updateMatrixWorld(true)
	}
	it('站著時鞋底不陷進地裡，武器最多敲進地面一點點', async () => {
		const model = await loadHero(file)
		for (const { name } of model.animations) {
			// 倒下與跪著另外擺；拖鎚、衝撞、落下是整個人壓低
			if (!/^(Idle|Walk|Hit|Windup|Strike)/.test(name) || /Drag|Charge|Fall/.test(name)) continue
			for (const u of [0, 0.4, 0.7]) {
				at(model, name, u)
				expect(lowest(model.scene, ['LeftFoot', 'RightFoot']), `${name} ${u}`).toBeGreaterThan(-0.1)
				// 布倫的落鎖就是要把劍插進地裡
				if (name !== 'StrikeLock')
					expect(lowest(model.scene, ['HandL', 'HandR']), `${name} ${u}`).toBeGreaterThan(-0.22)
			}
		}
	}, 60_000)
	it('待機接蓄力、蓄力接出手都不跳', async () => {
		const model = await loadHero(file)
		const pose = (name: string, u: number) => {
			at(model, name, u)
			const bones = bonesByName(model.scene) as any
			return ['Hips', 'Head', 'HandL', 'HandR', 'LeftFoot', 'RightFoot'].map((b) =>
				bones[b].getWorldPosition(new THREE.Vector3()),
			)
		}
		const gap = (a: any[], b: any[]) => Math.max(...a.map((v, i) => v.distanceTo(b[i])))
		for (const { name } of model.animations)
			if (name.startsWith('Windup')) {
				expect(gap(pose('Idle', 0), pose(name, 0)), name).toBeLessThan(0.02)
				expect(gap(pose(name, 1), pose(name.replace('Windup', 'Strike'), 0)), name).toBeLessThan(
					0.02,
				)
			}
	})
})
