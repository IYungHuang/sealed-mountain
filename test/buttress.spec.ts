// 支撐物：手掌釘在石頭上不滑、放手才滑出來、各階段按的地方都在模型裡
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { beforeAll, beforeEach, describe, expect, it } from 'vitest'
import { lookOf } from '../client/game/bosses.js'
import { Buttress } from '../client/game/buttress.js'
import { bonesByName } from '../client/game/pose/layer.js'
import { Limb } from '../client/game/pose/limb.js'
import { PressLayer } from '../client/game/pose/press.js'
import { newBossRoom, wearOf } from '../src/rules/battle.js'
import { HERLAN } from '../src/rules/bosses/herlan.js'
import { loadHero } from './helpers.js'

const boss = lookOf('herlan') as any
const look = boss.buttress
const last = HERLAN.phases.length - 1
let king: any
let guard: any
beforeAll(async () => {
	king = await loadHero('boss_herlan')
	guard = await loadHero('guard_fallen')
})

let stage: any, stone: any, caught: number, freed: number
beforeEach(() => {
	stage = new THREE.Group()
	caught = freed = 0
	stone = new Buttress(
		{
			THREE,
			parent: stage,
			onLoose: () => {},
			onCatch: () => caught++,
			onRelease: () => freed++,
			onCrumb: () => {},
		},
		look,
	)
	stone.dress(guard.scene)
})
const run = (s: number, f: any = {}) => {
	for (let t = 0; t < s; t += 1 / 60)
		stone.step({ dv: 1000 / 60, hold: true, wear: 0, sink: 0, ...f })
}

/** 石頭被按的那一點現在在哪 */
const face = (phase = 0) => {
	stage.updateMatrixWorld(true)
	return guard.scene.getObjectByName(look.gripAt(phase).bone).getWorldPosition(new THREE.Vector3())
}

describe('倒在門上的石衛', () => {
	it('每個階段都有按點，一段比一段壓得低', () => {
		const bones = bonesByName(guard.scene)
		for (const g of look.grips) {
			expect(bones[g.bone]).toBeTruthy()
			expect(g.phase).toBeLessThanOrEqual(last)
		}
		const low = [0, 1, last].map((phase) => {
			run(4, { wear: phase })
			return stone.wrist().y
		})
		expect(low[1]).toBeLessThan(low[0])
		expect(low[2]).toBeLessThan(low[1])
	})
	it('按點貼著手掌，換階段後也是', () => {
		for (const phase of [0, 1, last]) {
			run(4, { wear: phase })
			const palm = stone.wrist().add(new THREE.Vector3(...look.gap))
			expect(face(phase).distanceTo(palm)).toBeLessThan(0.05)
		}
	})
	it('放手才滑出來，推回去時接住一次', () => {
		run(1)
		const { z } = face()
		run(0.6, { hold: false })
		expect(face().z - z).toBeGreaterThan(look.slip[2] * 0.7)
		run(2)
		expect(face().z).toBeCloseTo(z, 2)
		expect(caught).toBe(1)
		expect(freed).toBe(1)
	})
	it('腰抵著火門：碰得到，也不穿過去', () => {
		// 門面在 z = -22，見 client/world/gate.js
		for (const phase of [0, 1, last]) {
			run(4, { wear: phase })
			stage.updateMatrixWorld(true)
			const v = new THREE.Vector3()
			let back = 0
			guard.scene.traverse((o: any) => {
				if (!o.isMesh) return
				for (let i = 0; i < o.geometry.attributes.position.count; i++) {
					o.localToWorld(o.getVertexPosition(i, v))
					if (v.x < 6.5 && v.y > -8) back = Math.min(back, v.z)
				}
			})
			expect(back).toBeLessThan(-21.7)
			expect(back).toBeGreaterThan(-23)
		}
	})
	it('推回去的時候手跟著石面走', () => {
		run(1, { hold: false })
		const out = stone.wrist().z
		run(0.12)
		expect(stone.wrist().z).toBeCloseTo(out, 1)
		run(2)
		expect(out - stone.wrist().z).toBeGreaterThan(look.slip[2] * 0.8)
	})
	it('照血量一塊塊崩：每打掉一段就少幾塊，不是只在換階段時掉', () => {
		const worn = [0, 0.7, 1.1, 1.5, 1.8, 2.1, 2.4, 2.6, 2.9].map((wear) => {
			run(5, { wear })
			return stone.shell.worn
		})
		for (let i = 1; i < worn.length; i++) expect(worn[i], `第 ${i} 段`).toBeLessThan(worn[i - 1])
	})
	it('頭越垂越歪，赫蘭托著的那一點不動', () => {
		run(1)
		const palm = () =>
			face()
				.sub(stone.wrist().add(new THREE.Vector3(...look.gap)))
				.length()
		const tilt = () => {
			stage.updateMatrixWorld(true)
			const q = guard.scene.getObjectByName('Skull').getWorldQuaternion(new THREE.Quaternion())
			return q.angleTo(
				guard.scene.getObjectByName('Hips').getWorldQuaternion(new THREE.Quaternion()),
			)
		}
		const seen = [0, 1, 2, 2.9].map((wear) => {
			run(6, { wear })
			expect(palm()).toBeLessThan(0.05)
			return tilt()
		})
		for (let i = 1; i < seen.length; i++) expect(seen[i]).toBeGreaterThan(seen[i - 1] + 0.05)
	})
	it('魔王倒下就跟著掉下去', () => {
		run(0.5)
		const y = stone.group.position.y
		run(0.1, { sink: 1 })
		expect(y - stone.group.position.y).toBeGreaterThan(10)
		expect(stone.group.visible).toBe(false)
	})
})

describe('撐住的手', () => {
	it('身體晃動、轉身時手腕留在原地，換階段也搆得到', () => {
		const scale = boss.height / 2.04
		const body = new THREE.Group()
		body.add(king.scene)
		body.scale.setScalar(scale)
		stage.add(body)
		const press = PressLayer.create(THREE, king.scene, look.limb, {
			target: () => stone.wrist(),
			weight: () => 1,
		})!
		const limb = new Limb(THREE, bonesByName(king.scene), look.limb)
		const mixer = new THREE.AnimationMixer(king.scene)
		for (const [phase, name] of [
			[0, 'Idle'],
			[1, boss.stanceAt(1).clip],
			[last, boss.stanceAt(last).clip],
		] as const) {
			mixer.stopAllAction()
			mixer.clipAction(king.animations.find((a: any) => a.name === name)).play()
			run(4, { wear: phase })
			for (let t = 0; t < 2; t += 0.1) {
				press.restore()
				mixer.setTime(t)
				body.position.set(Math.sin(t * 5) * 0.2, -5.2 + Math.sin(t * 7) * 0.25, -5.8)
				body.rotation.set(0.12, Math.sin(t * 3) * 0.08, 0, 'YXZ')
				stage.updateMatrixWorld(true)
				press.step({ dt: 0.1, floorY: 0 } as any)
				const off = limb.wrist(new THREE.Vector3()).distanceTo(stone.wrist())
				expect(off, `${name} ${t.toFixed(1)}`).toBeLessThan(0.1)
			}
			press.restore()
		}
	})
})

describe('損耗', () => {
	it('整數是階段，小數是這階段打掉幾成，一路只增不減', () => {
		const foe: any = { foe: 'herlan', maxHp: 1000 }
		const room = newBossRoom('herlan')
		const at = (hp: number) => {
			const stage = HERLAN.phases.filter((p) => hp <= 1000 * p.below).length - 1
			return wearOf(room, { ...foe, hp, stage })
		}
		expect(at(1000)).toBe(0)
		expect(at(650)).toBe(1)
		expect(at(300)).toBe(2)
		let was = -1
		for (let hp = 1000; hp >= 0; hp -= 10) {
			expect(at(hp)).toBeGreaterThanOrEqual(was)
			was = at(hp)
		}
		expect(was).toBeLessThan(3)
	})
})
