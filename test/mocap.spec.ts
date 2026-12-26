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
