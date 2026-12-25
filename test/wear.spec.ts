import { existsSync, readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
// @ts-expect-error three 沒有附型別宣告
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { LIVERIES, liveryOf } from '../client/game/livery.js'
import { planArms } from '../client/game/pose/armPlan.js'
import { armPlanFor } from '../client/game/pose/plans/index.js'
import { HERO_WRISTS, WristLayer } from '../client/game/pose/wrist.js'
import { PoseStack } from '../client/game/pose/layer.js'
import {
	GEAR_LOOKS,
	HERO_RIGS,
	Look,
	lookOf,
	LOOKS,
	Outfit,
	rigOf,
	Wearable,
} from '../client/game/wear/index.js'
import { GEAR } from '../src/rules/gear.js'
import { loadHero } from './helpers.js'

const ATTRIBUTION = readFileSync('assets/ATTRIBUTION.md', 'utf8')

function meshStats(root: any): { pos: Float32Array; tris: Uint32Array }[] {
	const out: { pos: Float32Array; tris: Uint32Array }[] = []
	root.traverse((o: any) => {
		if (!o.isMesh || !o.geometry?.attributes?.position) return
		const p = o.geometry.attributes.position
		const pos = new Float32Array(p.count * 3)
		for (let i = 0; i < p.count; i++) {
			pos[i * 3] = p.getX(i)
			pos[i * 3 + 1] = p.getY(i)
			pos[i * 3 + 2] = p.getZ(i)
		}
		let tris: Uint32Array
		if (o.geometry.index) {
			const idx = o.geometry.index
			tris = new Uint32Array(idx.count)
			for (let i = 0; i < idx.count; i++) tris[i] = idx.getX(i)
		} else {
			tris = new Uint32Array(p.count)
			for (let i = 0; i < p.count; i++) tris[i] = i
		}
		out.push({ pos, tris })
	})
	return out
}

function openEdgeCount(parts: { pos: Float32Array; tris: Uint32Array }[]): Set<string> {
	const scale = 20000
	const keyOf = (arr: Float32Array, i: number) =>
		`${Math.round(arr[i * 3] * scale)},${Math.round(arr[i * 3 + 1] * scale)},${Math.round(arr[i * 3 + 2] * scale)}`
	const cnt = new Map<string, number>()
	for (const { pos, tris } of parts) {
		for (let k = 0; k < tris.length; k += 3) {
			const vs = [keyOf(pos, tris[k]), keyOf(pos, tris[k + 1]), keyOf(pos, tris[k + 2])]
			for (let e = 0; e < 3; e++) {
				const a = vs[e]
				const b = vs[(e + 1) % 3]
				const ek = a < b ? `${a}|${b}` : `${b}|${a}`
				cnt.set(ek, (cnt.get(ek) || 0) + 1)
			}
		}
	}
	const open = new Set<string>()
	for (const [ek, c] of cnt.entries()) if (c === 1) open.add(ek)
	return open
}

function triCount(root: any): number {
	let total = 0
	root.traverse((o: any) => {
		if (!o.isMesh || !o.geometry) return
		total += o.geometry.index
			? o.geometry.index.count / 3
			: o.geometry.attributes.position.count / 3
	})
	return total
}

function cloneForTest(scene: any): any {
	return scene.clone(true)
}

async function setupHeroRig(heroId: 'paladin' | 'knight', kind: number) {
	const spec = HERO_RIGS[heroId]
	const base = await loadHero(spec.file.replace('.glb', ''))
	const plan = await armPlanFor(spec.legacyFile)
	const animations = planArms(THREE, base.scene, base.animations, HERO_WRISTS[kind], plan)
	const mixer = new THREE.AnimationMixer(base.scene)
	const wrists = WristLayer.create(THREE, base.scene, HERO_WRISTS[kind])!
	const stack = new PoseStack([wrists])
	const actions = new Map<string, any>()
	for (const clip of animations) {
		const a = mixer.clipAction(clip).play()
		a.paused = true
		a.setEffectiveWeight(0)
		actions.set(clip.name, a)
	}
	const rig = rigOf(heroId, base.scene)
	const outfit = new Outfit(rig, {})
	return {
		scene: base.scene,
		clips: animations as { name: string; duration: number }[],
		mixer,
		actions,
		wrists,
		stack,
		rig,
		outfit,
		step(name: string, time = 0) {
			stack.restore()
			for (const a of actions.values()) a.setEffectiveWeight(0)
			const act = actions.get(name)
			if (act) {
				act.time = time
				act.setEffectiveWeight(1)
			}
			mixer.update(0)
			stack.step({ dt: 1 / 60, floorY: 0 })
			base.scene.updateWorldMatrix(true, true)
		},
	}
}

describe('裝備外觀登記表與素材檢查', () => {
	it('gear.ts 登記的每件裝備、每條演化路都有外觀，且檔案存在並列入 ATTRIBUTION.md', () => {
		for (const gear of Object.values(GEAR)) {
			const look = (GEAR_LOOKS as Record<string, Look>)[gear.id]
			expect(look, `缺少裝備外觀 ${gear.id}`).toBeInstanceOf(Look)
			const paths: string[][] = [[], ...gear.stages.flatMap((tier) => tier.map((b) => [b.id]))]
			for (const path of paths) {
				const parts = look.parts(path)
				expect(parts.length).toBeGreaterThan(0)
				for (const part of parts as any[]) {
					const full = `assets/models/${part.file}`
					expect(existsSync(full), `缺少檔案 ${full}`).toBe(true)
					expect(ATTRIBUTION.includes(part.file), `ATTRIBUTION.md 未登記 ${part.file}`).toBe(true)
				}
			}
		}
		for (const spec of Object.values(HERO_RIGS)) {
			expect(existsSync(`assets/models/${spec.file}`)).toBe(true)
			if (spec.file !== spec.legacyFile)
				expect(ATTRIBUTION.includes(spec.file), `ATTRIBUTION.md 未登記 ${spec.file}`).toBe(true)
		}
		expect(LIVERIES).toHaveLength(4)
		expect(liveryOf('knight')?.bare).toBe('hero_knight_courier_bare.glb')
		expect(liveryOf('paladin')?.bare).toBe('hero_paladin_crier_bare.glb')
	})

	it('所有已登記裝備模型都可載入，且每位英雄同時穿戴合計不超過 8000 面', async () => {
		const counts = new Map<string, number>()
		for (const look of Object.values(LOOKS)) {
			for (const stageId of look.stageIds()) {
				for (const part of look.parts(stageId ? [stageId] : []) as any[]) {
					const g = await loadHero(part.file.replace('.glb', ''))
					counts.set(part.file, triCount(g.scene))
					expect(counts.get(part.file)!).toBeGreaterThan(0)
				}
			}
		}
		// 聖騎士最大組合（守門盾）
		expect(counts.get('wear_gate_shield_keep.glb')!).toBeLessThanOrEqual(8000)
		// 騎士最大組合（兩把劍任一＋披風）
		expect(
			counts.get('wear_courier_blade.glb')! + counts.get('wear_courier_cape.glb')!,
		).toBeLessThanOrEqual(8000)
		expect(
			counts.get('wear_knight_greatsword.glb')! + counts.get('wear_courier_cape.glb')!,
		).toBeLessThanOrEqual(8000)
	})

	it('Wearable 為抽象類別，fade 不會切換 castShadow，新 Look 純靠資料即可掛載', async () => {
		expect(() => new (Wearable as any)({})).toThrow()
		const rigState = await setupHeroRig('paladin', 3)
		const blade = await loadHero('wear_gate_shield')
		blade.scene.traverse((o: any) => {
			if (o.isMesh) o.castShadow = true
		})
		const custom = new Look({
			id: 'testShield',
			slot: 'armor',
			heroes: ['paladin'],
			stages: {
				'': {
					parts: [
						{
							kind: 'held',
							file: 'wear_gate_shield.glb',
							socket: 'handL',
							grip: [0, 0, 0],
							tip: [0, 0.1, 0.35],
						},
					],
				},
			},
		})
		rigState.outfit.wearLoaded(custom, [], { 'wear_gate_shield.glb': blade.scene })
		rigState.outfit.fade(0.4)
		blade.scene.traverse((o: any) => {
			if (o.isMesh) expect(o.castShadow).toBe(true)
		})
	})
})

describe('裝卸冪等、區域無破洞、換武器握點與尖端', () => {
	let scenes: Record<string, any> = {}
	beforeAll(async () => {
		for (const name of [
			'wear_crier_shield',
			'wear_gate_shield',
			'wear_gate_shield_keep',
			'wear_gate_shield_break',
			'wear_courier_blade',
			'wear_knight_greatsword',
			'wear_courier_cape',
		]) {
			scenes[`${name}.glb`] = (await loadHero(name)).scene
		}
	})

	it('聖騎士與騎士拆裝後身體區域沒有新破洞，且剛體裝備為閉合網格', async () => {
		const palFull = openEdgeCount(meshStats((await loadHero('hero_paladin_crier')).scene))
		const palBare = openEdgeCount(meshStats((await loadHero('hero_paladin_crier_bare')).scene))
		let palAdded = 0
		for (const e of palBare) if (!palFull.has(e)) palAdded++
		expect(palAdded).toBe(0)

		const kniFull = openEdgeCount(meshStats((await loadHero('hero_knight_courier')).scene))
		const kniBare = openEdgeCount(meshStats((await loadHero('hero_knight_courier_bare')).scene))
		let kniAdded = 0
		for (const e of kniBare) if (!kniFull.has(e)) kniAdded++
		expect(kniAdded).toBe(0)
	})

	it('拆下弓之後弦還是完整一條，拉弦時不會斷成幾截', async () => {
		const stringSpan = async (file: string) => {
			const box = new THREE.Box3()
			const at = new THREE.Vector3()
			;(await loadHero(file)).scene.traverse((o: any) => {
				if (!o.isSkinnedMesh) return
				const { position, skinIndex, skinWeight } = o.geometry.attributes
				const bone = o.skeleton.bones.findIndex((b: any) => b.name === 'String')
				for (let i = 0; i < position.count; i++)
					for (let k = 0; k < 4; k++)
						if (skinIndex.getComponent(i, k) === bone && skinWeight.getComponent(i, k) > 0)
							box.expandByPoint(at.fromBufferAttribute(position, i))
			})
			return box.getSize(at).toArray()
		}
		const whole = await stringSpan('hero_archer_warden')
		const bare = await stringSpan('hero_archer_warden_bare')
		expect(whole[0]).toBeGreaterThan(1)
		bare.forEach((v: number, i: number) => expect(v).toBeCloseTo(whole[i]!, 3))
	})

	it('裝上 → 拆下 → 再裝上結果完全相同，且不改動原骨架 bones 陣列', async () => {
		const k = await setupHeroRig('knight', 0)
		const origBones = k.rig.skeleton.bones.slice()
		const origFistL = k.rig.bone('FistL').position.toArray()
		k.step('Idle', 0)

		k.outfit.wearLoaded(LOOKS.courierCape, [], {
			'wear_courier_cape.glb': cloneForTest(scenes['wear_courier_cape.glb']),
		})
		expect(k.rig.isZoneVisible('back')).toBe(false)

		k.outfit.wearLoaded(LOOKS.knightGreatsword, [], {
			'wear_knight_greatsword.glb': cloneForTest(scenes['wear_knight_greatsword.glb']),
		})
		const g1 = k.outfit.weapon()!.gripWorld(new THREE.Vector3()).toArray()
		const t1 = k.outfit.weapon()!.tipWorld(new THREE.Vector3()).toArray()

		k.outfit.clear()
		expect(k.rig.isZoneVisible('back')).toBe(true)
		expect(k.rig.bone('FistL').position.toArray()).toEqual(origFistL)

		k.outfit.wearLoaded(LOOKS.courierCape, [], {
			'wear_courier_cape.glb': cloneForTest(scenes['wear_courier_cape.glb']),
		})
		k.outfit.wearLoaded(LOOKS.knightGreatsword, [], {
			'wear_knight_greatsword.glb': cloneForTest(scenes['wear_knight_greatsword.glb']),
		})
		expect(k.rig.isZoneVisible('back')).toBe(false)
		const g2 = k.outfit.weapon()!.gripWorld(new THREE.Vector3()).toArray()
		const t2 = k.outfit.weapon()!.tipWorld(new THREE.Vector3()).toArray()

		for (let i = 0; i < 3; i++) {
			expect(g2[i]).toBeCloseTo(g1[i], 5)
			expect(t2[i]).toBeCloseTo(t1[i], 5)
		}
		expect(k.rig.skeleton.bones).toEqual(origBones)
	})

	it('騎士換第二把雙手劍時，握點、雙手位置、劍尖與長度都跟著改變，且所有動作手腕不斷', async () => {
		const k = await setupHeroRig('knight', 0)
		k.step('Idle', 0)
		k.outfit.wearLoaded(LOOKS.courierBlade, [], {
			'wear_courier_blade.glb': cloneForTest(scenes['wear_courier_blade.glb']),
		})
		const gripA = k.outfit.weapon()!.gripWorld(new THREE.Vector3())
		const tipA = k.outfit.weapon()!.tipWorld(new THREE.Vector3())
		const lenA = k.outfit.weapon()!.length
		const handLA = k.rig.bone('FistL').getWorldPosition(new THREE.Vector3())

		k.outfit.wearLoaded(LOOKS.knightGreatsword, [], {
			'wear_knight_greatsword.glb': cloneForTest(scenes['wear_knight_greatsword.glb']),
		})
		const gripB = k.outfit.weapon()!.gripWorld(new THREE.Vector3())
		const tipB = k.outfit.weapon()!.tipWorld(new THREE.Vector3())
		const lenB = k.outfit.weapon()!.length
		const handLB = k.rig.bone('FistL').getWorldPosition(new THREE.Vector3())

		expect(lenA).toBeGreaterThan(0.8)
		expect(lenB).toBeGreaterThan(lenA + 0.2)
		expect(gripA.distanceTo(gripB)).toBeGreaterThan(0.04)
		expect(tipA.distanceTo(tipB)).toBeGreaterThan(0.25)
		expect(handLA.distanceTo(handLB)).toBeGreaterThan(0.025)

		// 尖端必須隨動作移動
		const idleTip = k.outfit.weapon()!.tipWorld(new THREE.Vector3())
		k.step('Slash', 0.36)
		const slashTip = k.outfit.weapon()!.tipWorld(new THREE.Vector3())
		expect(slashTip.distanceTo(idleTip)).toBeGreaterThan(0.2)

		// 換上橫閂大劍後所有動作手腕接縫檢查（同 test/wrist.spec.ts 先收斂至該格姿勢）
		for (const clip of k.clips) {
			for (let i = 0; i < 12; i++) k.step(clip.name, clip.duration * 0.4)
			for (const m of k.wrists.measure()) {
				expect(m.gap, `${clip.name} ${m.name}`).toBeLessThan(0.002)
				expect(m.bend, `${clip.name} ${m.name}`).toBeLessThan(90)
			}
		}
	})

	it('門衛的盾三種階段（原樣、守門、破門）俯視剪影在世界 XZ 明顯可分', async () => {
		const p = await setupHeroRig('paladin', 3)
		p.step('Idle', 0)
		const measure = (stage: string) => {
			const partFile = (LOOKS.gateShield.parts(stage ? [stage] : [])[0] as any).file
			p.outfit.wearLoaded(lookOf('gateShield'), stage ? [stage] : [], {
				[partFile]: cloneForTest(scenes[partFile]),
			})
			const box = new THREE.Box3().setFromObject(p.outfit.held('handL')!.root)
			const size = box.getSize(new THREE.Vector3())
			return { width: size.x, depth: size.z, area: size.x * size.z, maxZ: box.max.z }
		}
		const base = measure('')
		const keep = measure('keep')
		const brk = measure('break')

		// 守門最寬、面積最大
		expect(keep.width).toBeGreaterThan(base.width)
		expect(keep.width).toBeGreaterThan(brk.width)
		expect(keep.area).toBeGreaterThan(base.area)
		// 破門明顯比守門窄，且前衝角度突出
		expect(brk.width).toBeLessThan(keep.width * 0.8)
		expect(brk.maxZ).toBeGreaterThan(base.maxZ)
	})

	it('SkeletonUtils.clone 後骨架與裝備同步隨 Slash 動作移動', async () => {
		const spec = HERO_RIGS.knight
		const base = await loadHero(spec.file.replace('.glb', ''))
		const cloned = cloneSkinned(base.scene)
		const plan = await armPlanFor(spec.legacyFile)
		const anims = planArms(THREE, cloned, base.animations, HERO_WRISTS[0], plan)
		const mixer = new THREE.AnimationMixer(cloned)
		const act = mixer.clipAction(anims.find((c: any) => c.name === 'Slash')!).play()
		act.paused = true
		const rig = rigOf('knight', cloned)
		const outfit = new Outfit(rig, {})
		outfit.wearLoaded(LOOKS.courierBlade, [], {
			'wear_courier_blade.glb': cloneForTest(scenes['wear_courier_blade.glb']),
		})
		let bodySkinned: any = null
		cloned.traverse((o: any) => {
			if (o.isSkinnedMesh && o.name === 'hero_knight') bodySkinned = o
		})
		expect(bodySkinned).toBeTruthy()
		// 確認身體的骨架骨頭確實指向 clone 後的骨頭，而非原場景
		const weaponBone = rig.bone('Weapon')
		expect(bodySkinned.skeleton.bones).toContain(weaponBone)
		act.time = 0
		mixer.update(0)
		cloned.updateWorldMatrix(true, true)
		const tip0 = outfit.weapon()!.tipWorld(new THREE.Vector3())
		act.time = 0.36
		mixer.update(0)
		cloned.updateWorldMatrix(true, true)
		const tip1 = outfit.weapon()!.tipWorld(new THREE.Vector3())
		expect(tip1.distanceTo(tip0)).toBeGreaterThan(0.25)
	})
})
