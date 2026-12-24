import { beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { BossCine as Cine } from '../client/game/core.js'
import { AimLayer } from '../client/game/pose/aim.js'
import { BOW_AIM, BowLayer } from '../client/game/pose/bow.js'
import { Staging } from '../client/game/staging.js'
import { loadHero } from './helpers.js'

const HIT = Cine.T.COUNTER_IMPACT
const HOMES = [
	{ x: 0, z: 1.6 },
	{ x: -4.4, z: -1.8 },
	{ x: 4.4, z: -1.8 },
	{ x: 4.6, z: 7 },
]
let archer: any, mage: any
beforeAll(async () => {
	archer = await loadHero('hero_archer_warden')
	mage = await loadHero('hero_mage_timer')
})

describe('反擊站位', () => {
	it('基底是抽象的', () => {
		expect(() => new Staging(Cine.T, 0)).toThrow()
	})
	it('法師和弓手不離開自己的地方；弓手只往後讓一步', () => {
		for (const [kind, back] of [
			[1, 0],
			[2, 0.9],
		])
			for (const home of HOMES)
				for (let t = 0; t <= Cine.T.COUNTER_END; t += 20) {
					const { pos, dash } = Cine.counterHero(t, home, 0, kind)
					expect(pos.x).toBe(home.x)
					expect(pos.y).toBe(0)
					expect(pos.z).toBeGreaterThanOrEqual(home.z)
					expect(pos.z).toBeLessThanOrEqual(home.z + back + 1e-9)
					expect(dash).toBe(false)
				}
	})
	it('身後沒有空地就不退，鏡頭照樣拍得到人', () => {
		const home = HOMES[0]
		const free = Cine.counterHero(HIT, home, 0, 2).pos.z
		const tight = Cine.counterHero(HIT, home, 0, 2, 0.3).pos.z
		expect(free).toBeCloseTo(home.z + 0.9)
		expect(tight).toBeCloseTo(home.z + 0.3)
		expect(Cine.counterHero(HIT, home, 0, 2, 0).pos.z).toBe(home.z)
	})
	it('站定的射擊人不動；貼著霸王的窄台兩側，人和霸王都在畫面裡', () => {
		for (const card of ['steady', 'smash'])
			for (const home of HOMES)
				for (let t = 700; t <= 1500; t += 40) {
					const p = {
						id: 1,
						hero: 2,
						own: true,
						card,
						style: Cine.styleFor(2, card),
						t,
						impactT: t >= 780 ? 780 : null,
						loose: t >= 740 ? 740 : null,
					}
					const { pos } = Cine.heroPose(p, home)
					const tag = `${card} ${home.x},${home.z} ${t}`
					expect(Math.hypot(pos.x - home.x, pos.z - home.z), tag).toBeLessThan(1e-9)
					const c = Cine.attackCam(p, home, pos, false, null, 1.8)
					const chest = Cine.project(c, { x: home.x, y: 1.6, z: home.z }, 1.8)
					const flank = Math.max(-1.2, Math.min(1.2, home.x))
					const boss = Cine.project(c, { x: flank, y: 3, z: -5 }, 1.8)
					expect(chest.w, tag).toBeGreaterThan(1)
					expect(Math.abs(chest.x), tag).toBeLessThan(0.9)
					expect(Math.abs(boss.x), tag).toBeLessThan(1.1)
					expect(Math.sign(boss.x - chest.x), tag).toBe(home.x === 4.4 ? -1 : 1)
				}
	})
	it('騎士和聖騎士照樣衝到面前', () => {
		for (const kind of [0, 3])
			expect(Cine.counterHero(HIT, HOMES[0], 0, kind).pos.z).toBeLessThan(-2)
	})
	it('從陣位到第二拍，每個位置都把人和霸王放在同一個畫面', () => {
		for (const kind of [1, 2])
			for (const home of HOMES)
				for (let t = 800; t <= HIT + 300; t += 40) {
					const c = Cine.counterCam(t, home, false, 0, kind, 1.8)
					const h = Cine.counterHero(t, home, 0, kind).pos
					const chest = Cine.project(c, { x: h.x, y: h.y + 1.6, z: h.z }, 1.8)
					// 他很寬：窄台離他近，只要求靠自己這一側的身體在框內
					const flank = Math.max(-1.2, Math.min(1.2, home.x))
					const boss = Cine.project(c, { x: flank, y: 3, z: -5 }, 1.8)
					const tag = `${kind} ${home.x},${home.z} ${t}`
					expect(chest.w, tag).toBeGreaterThan(1)
					expect(Math.abs(chest.x), tag).toBeLessThan(0.85)
					expect(Math.abs(boss.x), tag).toBeLessThan(1)
					// 霸王在右邊窄台的左手邊，那裡整個鏡像
					expect(Math.sign(boss.x - chest.x), tag).toBe(home.x === 4.4 ? -1 : 1)
				}
	})
	/** 照遊戲的播法走一遍，記下兩隻腳在場上的位置 */
	function feet(gltf: any, kind: number) {
		const root = gltf.scene
		const mixer = new THREE.AnimationMixer(root)
		root.scale.setScalar(1.2)
		const m = Cine.moveOf(kind, 'counter')
		const action = mixer.clipAction(gltf.animations.find((a: any) => a.name === m.clip)).play()
		action.paused = true
		const out = []
		for (let t = 20; t <= HIT + 480; t += 10) {
			const { pos, clipT } = Cine.counterHero(t, { x: 0, z: 0 }, 0, kind)
			action.time = clipT
			mixer.update(0)
			root.updateWorldMatrix(true, true)
			out.push(
				['LeftFoot', 'RightFoot'].map((n) => {
					const p = new THREE.Vector3().setFromMatrixPosition(root.getObjectByName(n).matrixWorld)
					// 模型朝 +z，場上的霸王在 -z
					return { y: p.y, x: -p.x, z: pos.z - p.z }
				}),
			)
		}
		mixer.stopAllAction()
		root.scale.setScalar(1)
		return out
	}
	it('踩在地上的腳不滑', () => {
		for (const [gltf, kind] of [
			[mage, 1],
			[archer, 2],
		] as const) {
			const track = feet(gltf, kind)
			for (const side of [0, 1]) {
				const floor = Math.min(...track.map((f) => f[side].y))
				for (let i = 1; i < track.length; i++) {
					const [a, b] = [track[i - 1][side], track[i][side]]
					if (a.y > floor + 0.02 || b.y > floor + 0.02) continue
					expect(Math.hypot(a.x - b.x, a.z - b.z), `${kind} ${side} ${i}`).toBeLessThan(0.02)
				}
			}
		}
	})
})

describe('瞄準', () => {
	const SHOTS = [
		['平視', 0, 1.6],
		['橋面仰射', 16, 6],
		['近處仰射', 33, 4],
		['偏一邊', 5, 6, 20],
		['高處往下', -12, 8],
	] as const
	for (const [name, pitch, far, yaw = 0] of SHOTS)
		it(`${name}：滿弦時箭指著目標，放箭後才慢慢回來`, () => {
			const root = archer.scene
			root.scale.setScalar(1.2)
			const mixer = new THREE.AnimationMixer(root)
			const bow = BowLayer.create(THREE, root)!
			const layer = AimLayer.create(THREE, root, BOW_AIM, bow)!
			const action = mixer.clipAction(archer.animations.find((a: any) => a.name === 'Shoot')).play()
			action.paused = true
			const rad = Math.PI / 180
			const aim = {
				x: Math.sin(yaw * rad) * far,
				y: 1.9 + Math.tan(pitch * rad) * far,
				z: Math.cos(yaw * rad) * far,
			}
			const off = (t: number, dt = 1 / 60) => {
				layer.restore()
				action.time = t
				mixer.update(0)
				layer.step({ dt, floorY: 0, aim })
				const at = (n: string) =>
					new THREE.Vector3().setFromMatrixPosition(root.getObjectByName(n).matrixWorld)
				const tail = at('String')
				const line = at('HandL').sub(tail)
				return (line.angleTo(new THREE.Vector3(aim.x, aim.y, aim.z).sub(tail)) * 180) / Math.PI
			}
			expect(off(18 / 30)).toBeLessThan(2)
			// 頓幀時不動
			const held = root.getObjectByName('Chest').quaternion.clone()
			off(18 / 30, 0)
			expect(root.getObjectByName('Chest').quaternion.angleTo(held)).toBeLessThan(1e-6)
			let last = root.getObjectByName('Chest').quaternion.clone()
			for (let i = 0; i < 70; i++) {
				off(19 / 30 + i / 60)
				const now = root.getObjectByName('Chest').quaternion
				if (i) expect(now.angleTo(last) / rad, `第 ${i} 格`).toBeLessThan(6)
				last = now.clone()
			}
			layer.restore()
			const plain = root.getObjectByName('Chest').quaternion.clone()
			layer.step({ dt: 1 / 60, floorY: 0, aim: null })
			expect(root.getObjectByName('Chest').quaternion.angleTo(plain)).toBeLessThan(1e-6)
			layer.restore()
			mixer.stopAllAction()
			root.scale.setScalar(1)
		})
	it('沒有弓的角色不建立', () => {
		expect(AimLayer.create(THREE, mage.scene, BOW_AIM, { weight: () => 1 })).toBeNull()
	})
})
