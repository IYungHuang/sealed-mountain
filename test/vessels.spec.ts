import { beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { existsSync } from 'node:fs'
import { BossCine } from '../client/game/core.js'
import { DELIVERIES, Delivery, holdAt } from '../client/game/delivery.js'
import { Belt, BELTS, Dangle, hooksOn, Vessel, VESSELS } from '../client/game/vessels.js'
import { HEROES, sourcesOf } from '../src/rules/heroes.js'
import { loadHero } from './helpers.js'

const NAMES = ['hero_knight_courier', 'hero_mage_timer', 'hero_archer_warden', 'hero_paladin_crier']
const heroes: any[] = []
let flasks: any
beforeAll(async () => {
	for (const n of NAMES) heroes.push(await loadHero(n))
	flasks = await loadHero('flasks')
})
const clipOf = (kind: number, name: string) =>
	heroes[kind].animations.find((a: any) => a.name === name)

describe('瓶罐', () => {
	it('基底是抽象的', () => {
		expect(() => new Vessel('x')).toThrow()
		expect(() => new Delivery()).toThrow()
	})
	it('帶得出來的每一種都有模型、碎片與圖示', () => {
		const carried = new Set(HEROES.flatMap((h) => Object.keys(h.flasks)))
		for (const e of carried) {
			const v = (VESSELS as any)[e]
			expect(flasks.scene.getObjectByName(v.node)).toBeTruthy()
			// 跟 VesselKit.load 找碎片的方式一致
			expect(flasks.scene.getObjectByName(`${v.node}_0`)).toBeTruthy()
			expect(existsSync(`assets/ui/flask_${e}.png`)).toBe(true)
		}
	})
	it('每個角色腰上的掛點貼著身體，不在體內也不懸空', () => {
		heroes.forEach((h, kind) => {
			const skinned: any[] = []
			h.scene.traverse((o: any) => o.isSkinnedMesh && skinned.push(o))
			const hooks = hooksOn(skinned, BELTS[kind] as any)
			expect(hooks.length, NAMES[kind]).toBe(3)
			for (const p of hooks) {
				const r = Math.hypot(p.x, p.z)
				expect(r, NAMES[kind]).toBeGreaterThan(0.1)
				expect(r, NAMES[kind]).toBeLessThan(0.5)
			}
		})
	})
	it('丟到一半被打斷：瓶子收掉，再照規則的數量掛回腰上', () => {
		const kit = { make: () => new THREE.Group() }
		const belt = new Belt(kit as any, 0, heroes[0].scene)
		const on = () => belt.flasks.filter((f: any) => f.state === 'belt').length
		belt.set({ oil: 2, fire: 1 })
		expect(on()).toBe(3)
		for (const state of ['pick', 'hand', 'air']) {
			const f = belt.take('oil')!
			f.state = state
			Belt.drop(f)
			belt.step(0.016, true, new THREE.Group())
			expect(f.mesh.visible).toBe(false)
			belt.set({ oil: 2, fire: 1 })
			expect(on()).toBe(3)
			expect(belt.flasks.length).toBe(3)
		}
	})
	it('掛著的東西靜止時垂直向下，往前衝時拖在後面', () => {
		const d = new Dangle()
		for (let i = 0; i < 10; i++) d.step(new THREE.Vector3(0, 1, 0), 1 / 60)
		expect(d.dir.y).toBeCloseTo(-1)
		for (let i = 1; i < 20; i++) d.step(new THREE.Vector3(0, 1, i * 0.08), 1 / 60)
		expect(d.dir.z).toBeLessThan(-0.2)
	})
})

describe('送出去', () => {
	it('每個角色的每個來源都有專用動作，動作檔也在', () => {
		HEROES.forEach((h, kind) => {
			for (const s of sourcesOf({ hero: kind, flasks: h.flasks } as any)) {
				const way = (DELIVERIES as any)[s.delivery]
				const m = BossCine.moveOf(kind, way.move)
				expect(m, `${NAMES[kind]} ${s.delivery}`).toBeTruthy()
				const clip = clipOf(kind, m.clip)
				expect(clip, `${NAMES[kind]} ${m.clip}`).toBeTruthy()
				expect(m.release).toBeLessThan(m.end)
				expect(m.end).toBeLessThanOrEqual(clip.duration + 0.05)
				expect(heroes[kind].scene.getObjectByName(m.from[0])).toBeTruthy()
			}
		})
	})
	it('從腰上拿起時，手（或握柄）就在瓶子旁邊；之後每幀移動都連續', () => {
		HEROES.forEach((_, kind) => {
			const m = BossCine.moveOf(kind, 'throw'),
				root = heroes[kind].scene,
				skinned: any[] = [],
				mixer = new THREE.AnimationMixer(root)
			root.traverse((o: any) => o.isSkinnedMesh && skinned.push(o))
			const hooks = hooksOn(skinned, BELTS[kind] as any),
				hips = skinned[0].skeleton.bones.find((b: any) => b.name === 'Hips')
			mixer.clipAction(clipOf(kind, m.clip)).play()
			const hold = (t: number) => {
				mixer.setTime(t)
				root.updateWorldMatrix(true, true)
				const [bone, d] = holdAt(m, t)
				return new THREE.Vector3(0, d, 0).applyMatrix4(root.getObjectByName(bone).matrixWorld)
			}
			const p = hold(m.grab)
			const gap = Math.min(
				...hooks.map((h: any) => h.clone().applyMatrix4(hips.matrixWorld).distanceTo(p)),
			)
			expect(gap, NAMES[kind]).toBeLessThan(0.25)
			let last = p
			for (let t = m.grab + 1 / 60; t <= m.release; t += 1 / 60) {
				const q = hold(t)
				expect(q.distanceTo(last), `${NAMES[kind]} ${t}`).toBeLessThan(0.4)
				last = q
			}
			mixer.stopAllAction()
		})
	})
	it('離手時手（或武器尖）已經舉高，比拿瓶子時高', () => {
		HEROES.forEach((_, kind) => {
			const m = BossCine.moveOf(kind, 'throw'),
				root = heroes[kind].scene,
				mixer = new THREE.AnimationMixer(root)
			mixer.clipAction(clipOf(kind, m.clip)).play()
			const y = (t: number) => {
				mixer.setTime(t)
				root.updateWorldMatrix(true, true)
				return new THREE.Vector3(0, m.from[1], 0).applyMatrix4(
					root.getObjectByName(m.from[0]).matrixWorld,
				).y
			}
			const low = y(m.grab),
				high = y(m.release)
			mixer.stopAllAction()
			expect(high, NAMES[kind]).toBeGreaterThan(low)
			expect(high, NAMES[kind]).toBeGreaterThan(1.2)
		})
	})
	it('從手上出發、落在目標，途中不低於直線；越遠飛越久', () => {
		const from = { x: 1, y: 1.8, z: 4 },
			to = { x: -2, y: 0.5, z: -3 },
			p = new THREE.Vector3()
		for (const way of Object.values(DELIVERIES) as any[]) {
			way.place(p, from, to, 0)
			expect(p.distanceTo(from)).toBeCloseTo(0)
			way.place(p, from, to, 1)
			expect(p.distanceTo(to)).toBeCloseTo(0)
			way.place(p, from, to, 0.5)
			expect(p.y).toBeGreaterThan((from.y + to.y) / 2)
			expect(way.flight(7)).toBeGreaterThan(way.flight(2))
		}
	})
})
