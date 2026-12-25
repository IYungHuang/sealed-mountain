// 第 11 層風井：布景跟著規則換、風向從畫面讀得到、鏡頭裝得下飛在空中的獸
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { SHAFT, SHAFT_LAYOUTS } from '../src/rules/arenas/shaft.js'
import { groundOf, layoutOf } from '../src/rules/layout.js'
import { viewOf } from '../client/game/views.js'
import { ShaftSpace, YardSpace } from '../client/game/camera/space.js'
import { matterOf } from '../client/gfx/matter/index.js'
import { PIECES, SHAFT_SET, pieceOf } from '../client/set/index.js'
import { ShaftBreak, ShaftWalk, ShaftWind } from '../client/set/shaft.js'
import { ClothStrip, nextGust, RopeSway } from '../client/set/wind.js'
import { openWorld } from '../client/world/index.js'
import { ShaftWorld } from '../client/world/shaft.js'

const glb = (file: string) => {
	const raw = readFileSync(`assets/models/${file}`)
	return JSON.parse(raw.subarray(20, 20 + raw.readUInt32LE(12)).toString('utf8'))
}
const layout = (id: string) => ({ ...SHAFT, ...groundOf(layoutOf(SHAFT, id)!) })
const box = (name: string, x: number, z: number, high: number) => {
	const m = new THREE.Mesh(new THREE.BoxGeometry(2, high, 2))
	m.name = name
	m.position.set(x, high / 2, z)
	return m
}

describe('風井', () => {
	it('布景、鏡頭、氣氛都登記過，零件都對得到類別', () => {
		const view = viewOf('shaft')
		expect(view.set).toBe(SHAFT_SET)
		expect(view.space).toBe(ShaftSpace)
		expect(view.set.live).toBe(true)
		for (const item of SHAFT_SET.pieces) {
			expect(item.type in PIECES, item.type).toBe(true)
			expect(pieceOf(item.type).id).toBe(item.type)
		}
		expect(view.light).toBeTruthy()
		if (view.stone)
			for (const id of Object.values(view.stone as Record<string, string>))
				expect(matterOf(id).id).toBe(id)
		expect(Object.keys(view.cues)).toEqual(SHAFT_LAYOUTS.slice(1).map((l) => l.id))
	})
	it('模型裡有規則要的每一塊地與井壁', () => {
		const names = glb('shaft.glb').nodes.map((n: { name: string }) => n.name)
		for (const name of [
			'northW',
			'northE',
			'south',
			'eastN',
			'eastS',
			'stage',
			'west',
			'bridge',
			'westN',
			'plank',
			'westS',
			'stubN',
			'posts',
			'winchE',
			'winchW',
			'wallN',
			'wallS',
			'wallE',
			'wallW',
			'mouth',
		])
			expect(names, name).toContain(name)
	})
	it('吊橋斷、西側塌：完好的板收起來，窄板與斷橋出現；重打回去', async () => {
		const names = [
			'northW',
			'northE',
			'south',
			'eastN',
			'eastS',
			'stage',
			'west',
			'bridge',
			'westN',
			'plank',
			'westS',
			'stubN',
			'fallenWest',
			'fallenBridge',
			'frame',
		]
		const scene = new THREE.Group()
		for (const name of names) scene.add(box(name, 0, 0, 0.2))
		const kit = {
			THREE,
			stageRig: new THREE.Group(),
			plank: new THREE.MeshBasicMaterial(),
			relief: { stamp() {}, top: new Float32Array(4) },
			fetch: async () => ({ scene }),
			def: layout('whole'),
			above: [],
			fx: null,
		}
		const walk = new ShaftWalk()
		await walk.build(kit)
		const brk = new ShaftBreak()
		await brk.build(kit)
		expect(walk.whole!.find((m: THREE.Object3D) => m.name === 'bridge')!.visible).toBe(true)
		expect(walk.bits![0].visible).toBe(false)
		expect(brk.span.visible).toBe(false)
		kit.def = layout('broken')
		walk.on({ type: 'reshape', kit })
		brk.on({ type: 'reshape', kit })
		expect(walk.whole!.find((m: THREE.Object3D) => m.name === 'bridge')!.visible).toBe(false)
		expect(walk.bits!.find((m: THREE.Object3D) => m.name === 'plank')!.visible).toBe(true)
		expect(brk.span.visible).toBe(true)
		for (let i = 0; i < 80; i++) brk.step(16)
		expect(brk.span.position.y).toBeCloseTo(brk.homeS)
		kit.def = layout('whole')
		walk.on({ type: 'reshape', kit })
		brk.on({ type: 'reshape', kit })
		expect(walk.whole!.find((m: THREE.Object3D) => m.name === 'west')!.visible).toBe(true)
		expect(brk.span.visible).toBe(false)
	})
	it('循環的下一陣對得上規則；繩與布跟著風向偏', () => {
		const gale = SHAFT_LAYOUTS[0].gale!
		const first = gale.gusts.find((g) => g.force > 0)!
		const nxt = nextGust(gale, first)!
		expect(nxt.force).toBeGreaterThan(0)
		expect(nxt).not.toEqual(first)
		const rope = new THREE.Object3D()
		const sway = new RopeSway(rope)
		for (let i = 0; i < 30; i++) sway.blow({ angle: Math.PI / 2, force: 2.6 }, 0.05)
		expect(Math.abs(rope.rotation.z) + Math.abs(rope.rotation.x)).toBeGreaterThan(0.1)
		const cloth = new THREE.Object3D()
		const strip = new ClothStrip(cloth)
		for (let i = 0; i < 30; i++) strip.blow({ angle: Math.PI / 2, force: 2.6 }, 0.05)
		expect(Math.abs(cloth.rotation.y)).toBeGreaterThan(0.05)
		expect(cloth.rotation.x).toBeGreaterThan(0.6)
		const wind = new ShaftWind()
		wind.on({ type: 'wind', now: first, gale })
		expect(wind.now).toEqual(first)
		expect(wind.next).toEqual(nxt)
		wind.on({ type: 'wind', now: null, gale })
		expect(wind.now).toBeNull()
	})
	it('鏡頭空間比井寬，天花板夠飛獸與人一起入鏡', () => {
		const s = new ShaftSpace({ zones: SHAFT.zones })
		expect(s.bounds.box.x0).toBeLessThan(-8)
		expect(s.bounds.box.x1).toBeGreaterThan(8)
		expect(s.bounds.ceiling).toBeGreaterThanOrEqual(18)
		// 送別的鏡頭退到牆前就停
		expect(s.roomBehind({ x: 0, z: 3.2 }, 0)).toBeCloseTo(7.2)
		expect(s.roomBehind({ x: 0, z: 0 }, -Math.PI / 2)).toBeCloseTo(10.4)
		expect(new YardSpace().roomBehind({ x: 0, z: 0 }, 1)).toBe(Infinity)
		expect(s.aimGiant).toBe(true)
		expect(s.free({ x: 0, y: 8, z: 0 })).toBe(true)
	})
	it('openWorld 開得出風井', () => {
		const w = openWorld('shaft', { scene: new THREE.Scene(), load: async () => null })
		expect(w).toBeInstanceOf(ShaftWorld)
	})
})
