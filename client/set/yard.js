// 卸貨場灰盒：用方塊排出每一塊地。只供內部檢查，不當成品。
import { DeckEdge, DeckSkin, Piece } from './piece.js'

const paint = (THREE, color) =>
	new THREE.MeshStandardMaterial({ color, roughness: 0.92, metalness: 0.04 })

const topOf = (kit, r) => {
	const x = (r.x0 + r.x1) / 2,
		z = (r.z0 + r.z1) / 2
	const q = kit.def.zones.find((o) => x >= o.at.x0 && x <= o.at.x1 && z >= o.at.z0 && z <= o.at.z1)
	return (q && q.y) || 0
}

const slab = (kit, r, color, thick = 0.4) => {
	const { THREE, stageRig } = kit
	const y = topOf(kit, r)
	const m = new THREE.Mesh(
		new THREE.BoxGeometry(r.x1 - r.x0, thick, r.z1 - r.z0),
		paint(THREE, color),
	)
	m.position.set((r.x0 + r.x1) / 2, y - thick / 2, (r.z0 + r.z1) / 2)
	m.castShadow = m.receiveShadow = true
	m.userData.grey = true
	stageRig.add(m)
	return m
}

/** 每一塊能走的地一塊灰板，高度讀 zones */
export class GreyFloor extends DeckSkin {
	id = 'grey'
	build(kit) {
		for (const r of kit.def.floor) slab(kit, r, 0x5c5e63)
	}
}

/** 棧道：同一塊地再鋪一層舊木色，看得出高低 */
export class GreyWalk extends DeckSkin {
	id = 'walk'
	build(kit) {
		const walk = kit.def.floor.find((r) => r.ladders)
		if (walk) slab(kit, walk, 0x4a3f35, 0.18)
	}
}

/** 卸貨台朝赫蘭的矮牆，低於 1.2 公尺 */
export class GreyDock extends DeckEdge {
	id = 'dock'
	fade = 'close'
	later = true
	build(kit) {
		const dock = kit.def.zones.find((q) => q.id === 'dock')
		if (!dock) return
		const { THREE, wall } = kit
		const { at, y = 0 } = dock
		const h = 1.1
		const m = new THREE.Mesh(new THREE.BoxGeometry(at.x1 - at.x0, h, 0.18), paint(THREE, 0x3c3f45))
		m.position.set((at.x0 + at.x1) / 2, y + h / 2, at.z0)
		m.castShadow = m.receiveShadow = true
		wall.add(m)
	}
}

/** 絞盤：灰盒用一根鐵柱標出操作點 */
export class GreyHoist extends Piece {
	id = 'hoist'
	build(kit) {
		const hoist = (kit.def.devices || [])[0]
		if (!hoist) return
		const { THREE, stageRig } = kit
		const m = new THREE.Mesh(new THREE.BoxGeometry(0.45, 1.4, 0.45), paint(THREE, 0x3c3f45))
		m.position.set(hoist.at.x, 0.7, hoist.at.z)
		m.castShadow = m.receiveShadow = true
		stageRig.add(m)
	}
}

/** 換 Layout 之後重鋪灰盒地面。絞盤與卸貨台矮牆留著 */
export function rebuildGrey(kit) {
	for (const o of [...kit.stageRig.children]) if (o.userData.grey) kit.stageRig.remove(o)
	new GreyFloor().build(kit)
	new GreyWalk().build(kit)
	new GreyLadder().build(kit)
}

/** 兩把梯子：灰盒用細柱標出上下口 */
export class GreyLadder extends Piece {
	id = 'rungs'
	build(kit) {
		const { THREE, stageRig, def } = kit
		const mat = paint(THREE, 0x6b6256)
		for (const r of def.floor)
			for (const g of r.ladders || []) {
				const m = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.5, 0.12), mat)
				m.position.set(g.x, 0.75, g.z)
				m.castShadow = m.receiveShadow = true
				m.userData.grey = true
				stageRig.add(m)
			}
	}
}
