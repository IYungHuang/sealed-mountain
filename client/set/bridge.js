// 直橋的鋪法：石板、岩台、高台、斷牆、岩壁、梯子。數字跟原本 terrain.js 同一份
import { laySet } from './lay.js'
import { DeckEdge, DeckSkin, Piece } from './piece.js'

const TOP = 0.35,
	DECK_L = 14.2,
	DECK_Z = 1.8,
	SEGS = 6

export class Causeway extends DeckSkin {
	id = 'causeway'
	build(kit) {
		const { causeway, stone, stageRig } = kit
		const segL = DECK_L / SEGS
		const block = (name) => {
			const m = causeway.getObjectByName(name)
			if (!m) return null
			m.material = stone
			m.castShadow = m.receiveShadow = true
			return m
		}
		const segZ = (s) => DECK_Z - DECK_L / 2 + segL * (s + 0.5)
		stageRig.add(block('approach'))
		const slabs = []
		const open = { 0: [1, 4, 5], 2: [1, 4, 5] }
		for (let lane = 0; lane < 3; lane++)
			for (let s = 0; s < SEGS; s++) {
				const m = block(`slab_${lane}_${s}`)
				m.position.set((lane - 1) * 2.4, -0.2, segZ(s))
				stageRig.add(m)
				slabs.push(m)
				const c = lane !== 1 && block(`curb_${lane}_${s}`)
				if (!c || open[lane].includes(s)) continue
				c.position.set(lane === 0 ? -3.75 : 3.75, 0.42, segZ(s))
				stageRig.add(c)
			}
		kit.slabs = slabs
		kit.pave = (i, x, y, z, sx, sz, turn) => {
			const m = slabs[i].clone()
			m.position.set(x, y - 0.2, z)
			m.scale.set(sx, 1, sz)
			m.rotation.y = turn ? Math.PI : 0
			stageRig.add(m)
		}
	}
}

export class Shoulder extends DeckSkin {
	id = 'shoulder'
	build(kit) {
		const zone = (id) => kit.def.zones.find((q) => q.id === id)
		kit.pave(1, -4.78, zone('left').y, -1.8, 1.04, 1.24, true)
		kit.pave(13, 4.78, zone('right').y, -1.8, 1.04, 1.24)
	}
}

export class HighDeck extends DeckSkin {
	id = 'high'
	build(kit) {
		const HIGH = kit.def.zones.find((q) => q.id === 'high')
		for (const [i, z] of [
			[3, 6.0],
			[8, 8.15],
		])
			kit.pave(i, -4.7, HIGH.y, z, 1.18, 0.95, i > 5)
	}
}

export class BrokenWall extends DeckEdge {
	id = 'wall'
	fade = 'close'
	build(kit) {
		for (const [i, z] of [
			[10, 6.0],
			[16, 8.15],
		])
			kit.pave(i, 4.8, 0, z, 1.04, 0.95, i > 12)
	}
}

export class BridgeCliff extends Piece {
	id = 'cliff'
	fade = 'overview'
	later = true
	build(kit) {
		const { load, ink, THREE, stageRig, relief, wall } = kit
		return load('cliff.glb').then((res) => {
			if (!res) return
			ink(res.scene)
			const rock = (parent, x, top, z, h, w, ry, squash = 1) => {
				const c = res.scene.clone(),
					s = h / 1.913
				c.scale.set(s * w, s, s * w * squash)
				c.position.set(x, top - 0.952 * s, z)
				c.rotation.y = ry
				c.traverse((o) => (o.castShadow = o.receiveShadow = true))
				parent.add(c)
				relief.stamp(THREE, stageRig, c)
			}
			rock(stageRig, -4.9, 0.42, -1.8, 9, 0.62, 0.7)
			rock(stageRig, 4.9, 0.42, -1.8, 9, 0.62, 2.6)
			rock(stageRig, -4.95, 1.5, 7, 11, 0.62, 3.4)
			rock(stageRig, 5, 0.02, 7.1, 10, 0.66, 1.2)
			rock(wall, 4.0, 2.35, 4.8, 6, 0.5, 1.1, 0.6)
			rock(wall, 5.35, 1.7, 4.7, 6, 0.52, 4.0, 0.6)
		})
	}
}

export class BridgeLadder extends Piece {
	id = 'ladder'
	later = true
	build(kit) {
		const { load, ink, def, stageRig } = kit
		return load('ladder.glb').then((res) => {
			if (!res) return
			const [g] = def.floor.flatMap((r) => r.ladders || [])
			ink(res.scene, true)
			const l = res.scene
			l.position.set(g.x + 0.14, TOP - 0.03, g.z)
			l.rotation.y = Math.PI / 2
			l.traverse((o) => (o.castShadow = o.receiveShadow = true))
			stageRig.add(l)
		})
	}
}

/** 依序鋪直橋。順序不能變：高度圖是照加入場景的順序蓋的 */
export function layBridge(kit, pieces) {
	return laySet(kit, pieces)
}
