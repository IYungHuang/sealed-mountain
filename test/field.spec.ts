// 第二個場地只靠資料拼出來。拼不出來就是零件切錯。直橋與卸貨場不能跟著變。
import { describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { findPath, onFloor } from '../src/rules/arena.js'
import { ENCOUNTERS } from '../src/rules/battle.js'
import { GATE } from '../src/rules/arenas/gate.js'
import { YARD } from '../src/rules/arenas/yard.js'
import { ArenaSpace, YardSpace } from '../client/game/camera/space.js'
import { viewOf } from '../client/game/views.js'
import { BRIDGE_SET, PIECES, YARD_SET, pieceOf } from '../client/set/index.js'

const PIECE_IDS = [
	'blend',
	'causeway',
	'cliff',
	'crack',
	'cradlefloor',
	'cradletimber',
	'dock',
	'earth',
	'fallen',
	'flagstone',
	'freightfire',
	'freightfloor',
	'freightgoods',
	'freightworks',
	'grey',
	'hallfloor',
	'hallroof',
	'high',
	'hoist',
	'housing',
	'ladders',
	'lamps',
	'luggage',
	'queuefloor',
	'queuegoods',
	'queuelamps',
	'queuetimber',
	'rungs',
	'sealedfloor',
	'sealedrelics',
	'sealedtraces',
	'sealedwalls',
	'shaftbreak',
	'shaftflock',
	'shaftgear',
	'shaftmoult',
	'shaftwalk',
	'shaftwind',
	'shoulder',
	'street',
	'trinkets',
	'vents',
	'vigil',
	'walk',
	'wall',
	'wellfloor',
	'wellladder',
	'wellstrings',
	'wellworks',
	'townfloor',
	'townwalls',
	'washhouse',
	'townlanding',
	'mill',
	'dragonface',
	'dragonwing',
	'eastdoor',
	'drainhound',
	'highwalks',
	'scaffold',
	'basket',
	'bundle',
	'towngoods',
	'townruin',
	'townbeyond',
	'omens',
	'townroof',
	'canal',
	'lanes',
]

function boxOf(floor: readonly { x0: number; x1: number; z0: number; z1: number }[]) {
	return {
		x0: Math.min(...floor.map((r) => r.x0)),
		x1: Math.max(...floor.map((r) => r.x1)),
		z0: Math.min(...floor.map((r) => r.z0)),
		z1: Math.max(...floor.map((r) => r.z1)),
	}
}

function kitOf(def: (typeof ENCOUNTERS)[string]) {
	const stageRig = new THREE.Group()
	return {
		THREE,
		stageRig,
		def,
		stone: new THREE.MeshStandardMaterial(),
		load: async () => null,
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

describe('12×12 資料場', () => {
	it('直橋與卸貨場還在，新場是另一份', () => {
		expect(ENCOUNTERS.herlan.floor).toEqual(GATE.floor)
		expect(ENCOUNTERS.yard.floor).toEqual(YARD.floor)
		expect(ENCOUNTERS.field).toBeTruthy()
		expect(ENCOUNTERS.field.floor).not.toEqual(GATE.floor)
		expect(ENCOUNTERS.field.floor).not.toEqual(YARD.floor)
	})

	it('能走的範圍是 12×12，一處岔路，一塊高台，兩個石衛', () => {
		const def = ENCOUNTERS.field
		const box = boxOf(def.floor)
		expect(box.x1 - box.x0).toBeCloseTo(12)
		expect(box.z1 - box.z0).toBeCloseTo(12)

		const start = def.start[0]
		const north = { x: 0, z: box.z0 + 1.2 }
		expect(onFloor(def.floor, start)).toBe(true)
		expect(findPath(def.floor, [], start, { x: box.x0 + 1.5, z: 0 })).not.toBeNull()
		expect(findPath(def.floor, [], start, { x: box.x1 - 1.5, z: 0 })).not.toBeNull()
		expect(onFloor(def.floor, { x: 0, z: 0 })).toBe(false)
		expect(findPath(def.floor, [], start, north)).not.toBeNull()

		const high = def.zones.filter((z) => (z.y || 0) >= 1.5)
		expect(high).toHaveLength(1)
		const deck = def.floor.find(
			(r) =>
				r.x0 === high[0].at.x0 &&
				r.x1 === high[0].at.x1 &&
				r.z0 === high[0].at.z0 &&
				r.z1 === high[0].at.z1,
		)
		expect(deck?.ladders?.length).toBeGreaterThan(0)
		expect(
			findPath(def.floor, [], start, {
				x: (high[0].at.x0 + high[0].at.x1) / 2,
				z: (high[0].at.z0 + high[0].at.z1) / 2,
			}),
		).not.toBeNull()

		expect(def.foes).toHaveLength(2)
		expect(def.foes.every((f) => f.foe.id === 'guard')).toBe(true)
		for (const f of def.foes) expect(onFloor(def.floor, f.at)).toBe(true)
	})

	it('不新增零件類別，布景只用已登記的同一批', async () => {
		expect(Object.keys(PIECES).sort()).toEqual([...PIECE_IDS].sort())
		const view = viewOf('field')
		expect(view.set).not.toBe(BRIDGE_SET)
		expect(view.set).not.toBe(YARD_SET)
		expect(view.space === YardSpace || view.space === ArenaSpace).toBe(true)
		for (const item of view.set.pieces) {
			expect(item.type in PIECES, item.type).toBe(true)
			expect(pieceOf(item.type).id).toBe(item.type)
		}

		const kit = kitOf(ENCOUNTERS.field)
		for (const item of view.set.pieces) await pieceOf(item.type).build(kit)
		const laid = meshes(kit.stageRig)
		expect(laid.some((m) => m.userData.kind === 'stone')).toBe(true)
		expect(laid.some((m) => m.userData.kind === 'plank')).toBe(true)
		expect(laid.some((m) => m.userData.kind === 'board')).toBe(false)
		expect(laid.some((m) => m.userData.kind === 'bag')).toBe(false)
		const box = boxOf(ENCOUNTERS.field.floor)
		for (const m of laid) {
			const b = new THREE.Box3().setFromObject(m)
			expect(b.min.x).toBeGreaterThan(box.x0 - 1.2)
			expect(b.max.x).toBeLessThan(box.x1 + 1.2)
			expect(b.min.z).toBeGreaterThan(box.z0 - 1.2)
			expect(b.max.z).toBeLessThan(box.z1 + 1.2)
		}
	})

	it('鏡頭空間蓋得住 12×12，直橋數字不變', () => {
		const view = viewOf('field')
		const space = new view.space({ zones: ENCOUNTERS.field.zones })
		expect(space.free({ x: 0, y: 2, z: 0 })).toBe(true)
		expect(space.free({ x: 5.5, y: 2, z: 5.5 })).toBe(true)
		expect(viewOf('herlan').set).toBe(BRIDGE_SET)
		expect(viewOf('yard').set).toBe(YARD_SET)
	})
})
