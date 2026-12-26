// 靜默修女 伊芙：模型、面數、16 段動作銜接、BossLook 分身 shades 與步幅介面複用
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { BossLook, dressShade, lookOf } from '../client/game/bosses.js'
import { Dangle, Train, Worn } from '../client/game/trappings.js'
import { bonesByName } from '../client/game/pose/layer.js'
import { loadHero } from './helpers.js'

const look = lookOf('eve') as any
let model: any
beforeAll(async () => {
	model = await loadHero('boss_eve')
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

describe('BossLook 分身 shades 與步幅介面', () => {
	it('基底支援 shades、shadeOf 與 stride，純資料子類別可直接複用', () => {
		const plain = new BossLook()
		expect(plain.walk).toBeNull()
		expect(plain.shades).toBeNull()
		expect(plain.shadeOf('real')).toBeNull()

		class Phantom extends BossLook {
			shades = {
				real: { castShadow: true, hide: [], rim: 1.0 },
				decoy: { castShadow: false, hide: ['crest'], rim: 0.7 },
			}
		}
		const p = new Phantom()
		expect(p.shadeOf('real')?.castShadow).toBe(true)
		expect(p.shadeOf('decoy')?.castShadow).toBe(false)
		expect(p.shadeOf('decoy')?.hide).toEqual(['crest'])
		expect(p.shadeOf('unknown')?.castShadow).toBe(true)
	})
})

describe('分身的外觀', () => {
	it('照資料改造模型：分身沒有影子也沒有手印，本尊原樣', () => {
		const root = () => {
			const g = new THREE.Group()
			for (const name of ['body', 'handprints']) {
				const m = new THREE.Mesh()
				m.name = name
				m.castShadow = true
				g.add(m)
			}
			return g
		}
		const real = root(),
			decoy = root()
		dressShade(real, look.shadeOf('real'))
		dressShade(decoy, look.shadeOf('decoy'))
		expect(real.children.map((m: any) => [m.castShadow, m.visible])).toEqual([
			[true, true],
			[true, true],
		])
		expect(decoy.children.map((m: any) => [m.castShadow, m.visible])).toEqual([
			[false, true],
			[false, false],
		])
	})
})

describe('伊芙的外觀與資料', () => {
	it('登記在 LOOKS，具備 4 公尺高、步幅、分身外觀差異與階段站姿', () => {
		expect(look.model).toBe('boss_eve.glb')
		expect(look.height).toBeCloseTo(4.0, 2)
		expect(look.walk.stride).toBeGreaterThan(0)
		expect(look.shades.real.castShadow).toBe(true)
		expect(look.shades.decoy.castShadow).toBe(false)
		expect(look.shades.real.hide).toEqual([])
		expect(look.shades.decoy.hide).toEqual(['handprints'])
		expect(look.stanceAt(0)).toBeNull()
		expect(look.stanceAt(1)?.clip).toBe('IdleRage')
		expect(look.stanceAt(2)?.clip).toBe('IdleBroken')
		for (const [move, suffix] of [
			['knock', 'Knock'],
			['lantern', 'Lantern'],
			['gather', 'Gather'],
			['hush', 'Hush'],
		])
			expect(look.arm(move)).toBe(suffix)
		expect(look.transitions.down.clip).toBe('Down')
	})

	it('有獨立提燈網格與人形骨架，面數不離譜（減面的規矩見 fineness.spec.ts）', () => {
		let tris = 0
		const meshes: string[] = []
		model.scene.traverse((o: any) => {
			if (o.isMesh && o.geometry.index) {
				// 兩頂頭巾同一時間只戴一頂
				if (o.name !== 'hood_down') tris += o.geometry.index.count / 3
				meshes.push(o.name)
			}
		})
		expect(tris).toBeGreaterThanOrEqual(18000)
		expect(tris).toBeLessThanOrEqual(110_000)
		expect(meshes.some((n) => n.toLowerCase().includes('lantern'))).toBe(true)
		// 分身 hide 宣告的每一個子網格名稱都必須真的存在於模型中
		for (const name of look.shades.decoy.hide) expect(meshes, name).toContain(name)
		const bones = bonesByName(model.scene)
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
	})
})

const ARMS = ['', 'Knock', 'Lantern', 'LanternWide', 'Gather', 'GatherWide', 'Hush']

describe('伊芙的動作', () => {
	it('每段動作都存在且長度符合規範', () => {
		expect(clip('Idle').duration).toBeCloseTo(2.8, 2)
		expect(clip('IdleRage').duration).toBeCloseTo(2.4, 2)
		expect(clip('Walk').duration).toBeCloseTo(1.2, 2)
		expect(clip('IdleBroken').duration).toBeCloseTo(3.0, 2)
		for (const name of ARMS) {
			expect(clip('Windup' + name).duration).toBeCloseTo(0.733, 2)
			expect(clip('Strike' + name).duration).toBeCloseTo(0.667, 2)
		}
		expect(clip('Hit').duration).toBeCloseTo(0.6, 2)
		expect(clip('Fall').duration).toBeCloseTo(1.5, 2)
		expect(clip('Down').duration).toBeCloseTo(1.0, 2)
	})

	it('每招舉到頂接進揮擊，待機／走路／跪放燈首尾相接', () => {
		const idle = posed('Idle', 0)
		for (const name of ARMS) {
			expect(apart(posed('Windup' + name, 0.033), idle), 'start ' + name).toBeLessThan(0.05)
			expect(
				apart(posed('Windup' + name, 0.45), posed('Strike' + name, 0.033)),
				'join ' + name,
			).toBeLessThan(0.05)
			expect(apart(posed('Strike' + name, 0.666), idle), 'end ' + name).toBeLessThan(0.05)
		}
		expect(apart(idle, posed('Idle', 2.799))).toBeLessThan(0.05)
		expect(apart(posed('IdleRage', 0), posed('IdleRage', 2.399))).toBeLessThan(0.05)
		expect(apart(posed('IdleBroken', 0), posed('IdleBroken', 2.999))).toBeLessThan(0.05)
		expect(apart(posed('Walk', 0), posed('Walk', 1.199))).toBeLessThan(0.05)
		expect(apart(posed('Fall', 1.499), posed('Down', 0))).toBeLessThan(0.05)
	})

	it('Walk 雙腳前後移動幅度與 BossLook.stride 相符（避免實機滑步）', () => {
		const mixer = new THREE.AnimationMixer(model.scene)
		const action = mixer.clipAction(clip('Walk')).play()
		const bones = bonesByName(model.scene)
		let zMin = Infinity
		let zMax = -Infinity
		const v = new THREE.Vector3()
		for (let t = 0; t <= 1.2; t += 1 / 30) {
			mixer.setTime(t)
			model.scene.updateMatrixWorld(true)
			for (const name of ['LeftFoot', 'RightFoot']) {
				;(bones[name] as any).getWorldPosition(v)
				zMin = Math.min(zMin, v.z)
				zMax = Math.max(zMax, v.z)
			}
		}
		action.stop()
		// 正規化高 2.0 -> 縮放為 height / 2.0；一週期左右各一步共 2 * (zMax - zMin)
		const measured = 2 * (zMax - zMin) * (look.height / 2)
		expect(Math.abs(measured - look.walk.stride)).toBeLessThan(0.25)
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

/** 這一刻某塊網格每個頂點的世界座標（模型高 2） */
function cloud(name: string, t: number, mesh: (o: any) => boolean) {
	const mixer = new THREE.AnimationMixer(model.scene)
	mixer.clipAction(clip(name)).play()
	mixer.setTime(t)
	model.scene.updateMatrixWorld(true)
	const out: any[] = []
	model.scene.traverse((o: any) => {
		if (!o.isSkinnedMesh || !mesh(o)) return
		for (let i = 0; i < o.geometry.attributes.position.count; i += 3)
			out.push(o.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(o.matrixWorld))
	})
	mixer.stopAllAction()
	return out
}

describe('布與地面', () => {
	it('每支動作裡，裙襬與燈都不會插進地板，裙襬也不離地', () => {
		for (const a of model.animations)
			for (const k of [0, 0.35, 0.65, 0.999]) {
				const low = Math.min(...cloud(a.name, a.duration * k, () => true).map((p) => p.y))
				expect(low, `${a.name} ${k}`).toBeGreaterThan(-0.03)
				expect(low, `${a.name} ${k}`).toBeLessThan(0.03)
			}
	})

	it('噓：只豎食指，指尖在嘴前，不貼到臉', () => {
		for (const [name, t] of [
			['Idle', 0],
			['StrikeHush', 0.267],
		] as const) {
			const head = cloud(name, t, (o) => o.name === 'head')
			const hand = cloud(name, t, (o) => o.name === 'hand_r')
			const gap = Math.min(...hand.map((h) => Math.min(...head.map((p) => p.distanceTo(h)))))
			expect(gap, name).toBeGreaterThan(0.01)
			expect(gap, name).toBeLessThan(0.08)
			// 比食指矮一截的地方才有別的手指
			const top = hand.reduce((a, b) => (b.y > a.y ? b : a))
			for (const p of hand.filter((h) => h.y > top.y - 0.05))
				expect(Math.hypot(p.x - top.x, p.z - top.z), name).toBeLessThan(0.05)
		}
	})

	it('敲壁：指節真的碰到地', () => {
		const low = Math.min(...cloud('StrikeKnock', 0.2, (o) => o.name === 'hand_r').map((p) => p.y))
		expect(low).toBeGreaterThan(-0.02)
		expect(low).toBeLessThan(0.05)
	})
})

describe('身上會動的配件', () => {
	const actor = () => ({ env: {}, group: new THREE.Group() }) as any

	it('Worn：頭巾照階段換，再戰時換回來；兩個分身各換各的', () => {
		const shared = new THREE.BoxGeometry()
		const wear = [0, 1].map(() => {
			const root = new THREE.Group()
			const mesh = new THREE.Mesh(shared)
			mesh.name = 'hood_up'
			root.add(mesh)
			const worn = new Worn(actor(), { mesh: 'hood_up', to: 1 })
			worn.dress(root)
			return { mesh, worn }
		})
		wear[0].worn.step({ phase: 1 })
		wear[1].worn.step({ phase: 0 })
		expect(wear.map((w) => w.mesh.geometry.drawRange.count >= 3)).toEqual([false, true])
		wear[0].worn.step({ phase: 0 })
		expect(wear[0].mesh.geometry.drawRange.count).toBeGreaterThan(3)
		for (const w of look.trappings.map((make: any) => make(actor())))
			if (w instanceof Worn) expect(model.scene.getObjectByName((w as any).name)).toBeDefined()
	})

	it('Train：走動時裙襬落在後面，停下來會回到原位', () => {
		const a = actor()
		const root = new THREE.Group()
		const hem = new THREE.Bone()
		hem.name = 'Hem'
		root.add(hem)
		const train = new Train(a, { bones: [{ bone: 'Hem', sway: 1 }] })
		train.dress(root)
		train.step({ dv: 16 })
		for (let i = 0; i < 30; i++) {
			a.group.position.z += 0.03
			train.step({ dv: 16 })
		}
		expect(hem.position.z).toBeLessThan(-0.1)
		for (let i = 0; i < 200; i++) train.step({ dv: 16 })
		expect(hem.position.length()).toBeLessThan(0.001)
	})

	it('Dangle：手腕怎麼歪，燈都垂著', () => {
		const root = new THREE.Group()
		const hand = new THREE.Bone()
		const lamp = new THREE.Bone()
		lamp.name = 'Lantern'
		root.add(hand)
		hand.add(lamp)
		const dangle = new Dangle(actor(), { bone: 'Lantern' })
		dangle.dress(root)
		hand.rotation.set(0.7, 0.3, -0.9)
		for (let i = 0; i < 400; i++) dangle.step({ dv: 16 })
		const up = new THREE.Vector3(0, 1, 0).applyQuaternion(
			lamp.getWorldQuaternion(new THREE.Quaternion()),
		)
		expect(up.y).toBeGreaterThan(0.995)
	})
})
