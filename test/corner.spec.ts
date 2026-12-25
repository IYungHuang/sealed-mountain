// 左前角做到完成品質。灰盒不當成品；直橋布景不能跟著變。
import { describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { YARD } from '../src/rules/arenas/yard.js'
import { groundOf, layoutOf } from '../src/rules/layout.js'
import { BRIDGE_SET, PIECES, YARD_SET, pieceOf } from '../client/set/index.js'
import { Blend } from '../client/gfx/matter/blend.js'
import { MATTERS, matterOf } from '../client/gfx/matter/index.js'
import { DeckEdge, DeckSkin } from '../client/set/piece.js'

const LEFT = { x0: -8, x1: -2, z0: 0, z1: 7 }

function kitOf(def = YARD) {
	const stageRig = new THREE.Group()
	return {
		THREE,
		stageRig,
		def,
		stone: new THREE.MeshStandardMaterial(),
		load: async (_name?: string): Promise<{ scene: THREE.Group } | null> => null,
		ink: () => {},
		relief: { stamp() {} },
		wall: new THREE.Group(),
	}
}

function meshes(root: THREE.Object3D) {
	const out: THREE.Mesh[] = []
	root.traverse((o: THREE.Object3D) => {
		if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh)
	})
	return out
}

function inLeft(m: THREE.Mesh) {
	const box = new THREE.Box3().setFromObject(m)
	return (
		box.max.x >= LEFT.x0 - 0.6 &&
		box.min.x <= LEFT.x1 + 0.6 &&
		box.max.z >= LEFT.z0 - 0.6 &&
		box.min.z <= LEFT.z1 + 0.6
	)
}

describe('左前角布景', () => {
	it('卸貨場左前角用完成零件，不用灰盒；直橋布景不變', () => {
		const types = YARD_SET.pieces.map((p) => p.type)
		expect(types).toEqual(
			expect.arrayContaining([
				'flagstone',
				'earth',
				'walk',
				'ladders',
				'crack',
				'luggage',
				'blend',
			]),
		)
		expect(types).not.toContain('grey')
		expect(types).not.toContain('rungs')
		expect(BRIDGE_SET.pieces.map((p) => p.type)).toEqual([
			'causeway',
			'shoulder',
			'high',
			'wall',
			'cliff',
			'ladders',
		])
		for (const item of YARD_SET.pieces) {
			expect(item.type in PIECES, item.type).toBe(true)
			expect(pieceOf(item.type).id).toBe(item.type)
		}
	})

	it('面與邊分開：石板、泥土、木棧道是 DeckSkin，裂口是 DeckEdge', () => {
		expect(pieceOf('flagstone')).toBeInstanceOf(DeckSkin)
		expect(pieceOf('earth')).toBeInstanceOf(DeckSkin)
		expect(pieceOf('walk')).toBeInstanceOf(DeckSkin)
		expect(pieceOf('crack')).toBeInstanceOf(DeckEdge)
		expect(pieceOf('blend')).toBeInstanceOf(DeckEdge)
	})

	it('泥土與布料登記成材料；石板與泥土、石板與木板各有一種 Blend', () => {
		expect(matterOf('earth').id).toBe('earth')
		expect(matterOf('cloth').id).toBe('cloth')
		expect(MATTERS.earth).toBeTruthy()
		const stoneEarth = new Blend('flagstone', 'earth')
		const stoneTimber = new Blend('flagstone', 'timber')
		expect(stoneEarth.a).toBe('flagstone')
		expect(stoneEarth.b).toBe('earth')
		expect(stoneTimber.b).toBe('timber')
	})
})

describe('左前角鋪出來的東西', () => {
	it('石板有頂點色，不是灰盒子；左前角鋪得到', () => {
		const kit = kitOf()
		pieceOf('flagstone').build(kit)
		const laid = meshes(kit.stageRig).filter(inLeft)
		expect(laid.length).toBeGreaterThan(0)
		for (const m of laid) {
			expect(m.userData.grey).toBeFalsy()
			expect(m.geometry.getAttribute('color')).toBeTruthy()
		}
	})

	it('棧道是木板，兩把梯子對準梯口', async () => {
		const kit = kitOf()
		pieceOf('walk').build(kit)
		const planks = meshes(kit.stageRig).filter((m) => m.userData.kind === 'plank')
		expect(planks.length).toBeGreaterThan(6)
		for (const m of planks) expect(m.userData.grey).toBeFalsy()

		const ladders = pieceOf('ladders')
		expect(ladders.later).toBe(true)
		kit.load = async (name?: string) => {
			expect(name).toBe('ladder.glb')
			const scene = new THREE.Group()
			scene.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 1.5, 0.1)))
			return { scene }
		}
		await ladders.build(kit)
		const placed = kit.stageRig.children.filter((o: THREE.Object3D) => o.userData.kind === 'ladder')
		expect(placed).toHaveLength(2)
		const spots = (YARD.floor.find((r) => r.ladders)?.ladders || []).map((g) => `${g.x},${g.z}`)
		expect(
			placed.map((o: THREE.Object3D) => `${o.userData.at.x},${o.userData.at.z}`).sort(),
		).toEqual(spots.sort())
	})

	it('第一階段裂口上有木板，第二階段換成破口左緣', () => {
		const kit = kitOf()
		const crack = pieceOf('crack')
		crack.build(kit)
		expect(meshes(kit.stageRig).some((m) => m.userData.kind === 'board')).toBe(true)
		expect(meshes(kit.stageRig).some((m) => m.userData.kind === 'lip')).toBe(false)

		const crackLayout = layoutOf(YARD, 'crack')
		kit.def = { ...YARD, ...groundOf(crackLayout!) }
		crack.on({ type: 'reshape', kit })
		expect(meshes(kit.stageRig).some((m) => m.userData.kind === 'board')).toBe(false)
		const lips = meshes(kit.stageRig).filter((m) => m.userData.kind === 'lip')
		expect(lips.length).toBeGreaterThan(0)
		expect(lips.some(inLeft)).toBe(true)
	})

	it('行李堆在場外，場內雜物不高過半公尺', () => {
		const kit = kitOf()
		pieceOf('luggage').build(kit)
		const bags = meshes(kit.stageRig)
		expect(bags.length).toBeGreaterThan(2)
		for (const m of bags) {
			const box = new THREE.Box3().setFromObject(m)
			const inside = box.max.x > -7 && box.min.x < 7 && box.max.z > -2 && box.min.z < 12
			if (inside) expect(box.max.y - Math.min(0, box.min.y)).toBeLessThanOrEqual(0.5)
			else expect(box.min.x).toBeLessThan(-7.8)
		}
	})

	it('行李是布袋與木箱，坐在場外台上，不用球和方塊', () => {
		const kit = kitOf()
		pieceOf('luggage').build(kit)
		const laid = meshes(kit.stageRig)
		expect(laid.some((m) => m.userData.kind === 'ledge')).toBe(true)
		expect(laid.some((m) => m.userData.kind === 'bag')).toBe(true)
		expect(laid.some((m) => m.userData.kind === 'crate')).toBe(true)
		for (const m of laid) {
			expect(m.geometry.type).not.toBe('SphereGeometry')
			expect(m.geometry.type).not.toBe('BoxGeometry')
		}
		const ledge = laid.find((m) => m.userData.kind === 'ledge')!
		const top = new THREE.Box3().setFromObject(ledge).max.y
		for (const m of laid.filter((o) => o.userData.kind === 'bag' || o.userData.kind === 'crate')) {
			const box = new THREE.Box3().setFromObject(m)
			expect(box.min.y).toBeGreaterThanOrEqual(top - 0.04)
			expect(box.min.x).toBeLessThan(-8)
		}
	})

	it('兩種地面交界都鋪在左前角', () => {
		const kit = kitOf()
		pieceOf('blend').build(kit)
		const kinds = new Set(meshes(kit.stageRig).map((m) => m.userData.blend))
		expect(kinds.has('flagstone-earth')).toBe(true)
		expect(kinds.has('flagstone-timber')).toBe(true)
		expect(meshes(kit.stageRig).some(inLeft)).toBe(true)
	})
})
