// 卸貨場左前角的完成零件。新場地沿用同一批 DeckSkin / DeckEdge，只換資料。
import { lean, topOf } from './kit.js'
import { laddersOf, RAIL } from '../game/ladder.js'
import { heightAt } from '../../src/rules/heights.js'
import { Blend } from '../gfx/matter/blend.js'
import { DeckEdge, DeckSkin, Piece } from './piece.js'
import { earthPatches, flagstones, markYard, plankMesh, sackMesh } from './pave.js'

/** 地面在世界裡的高度 */
const TOP = 0.35
const WALK_ID = 'walk'
const CRACK = { x0: -2.4, x1: 2.4, z0: 3.2, z1: 5 }

const walkOf = (kit) =>
	kit.def.zones.find((q) => q.id === WALK_ID) ||
	kit.def.zones.find(
		(q) =>
			(q.y || 0) > 0.4 &&
			kit.def.floor.some(
				(r) =>
					r.ladders && r.x0 === q.at.x0 && r.x1 === q.at.x1 && r.z0 === q.at.z0 && r.z1 === q.at.z1,
			),
	)

const isWalk = (kit, r) => {
	const walk = walkOf(kit)
	if (!walk) return false
	const a = walk.at
	return r.x0 === a.x0 && r.x1 === a.x1 && r.z0 === a.z0 && r.z1 === a.z1
}

const add = (kit, mesh) => {
	kit.stageRig.add(mesh)
	return mesh
}

const paintOf = (kit, key, fallback) => kit[key] || fallback

/** 石板地：能走的矩形鋪成石板，棧道除外 */
export class FlagstoneSkin extends DeckSkin {
	id = 'flagstone'
	build(kit) {
		const { THREE } = kit
		const mat = paintOf(kit, 'stone', new THREE.MeshStandardMaterial({ vertexColors: true }))
		let seed = 3
		for (const r of kit.def.floor) {
			if (r.ladders || isWalk(kit, r)) continue
			const y = topOf(kit, r)
			for (const mesh of flagstones(THREE, r, y + 0.002, seed++)) {
				mesh.material = mat
				add(kit, markYard(mesh, { kind: 'stone' }))
			}
		}
	}
}

/** 左前角的泥土碎石 */
export class EarthSkin extends DeckSkin {
	id = 'earth'
	build(kit) {
		const { THREE } = kit
		const mat = paintOf(kit, 'earth', new THREE.MeshStandardMaterial({ vertexColors: true }))
		const spots = [
			{ x: -6.6, z: 1.2, r: 0.85 },
			{ x: -4.4, z: 2.4, r: 0.7 },
			{ x: -3.1, z: 0.6, r: 0.55 },
			{ x: -7.4, z: 5.2, r: 0.6 },
		]
		for (const mesh of earthPatches(THREE, spots)) {
			mesh.material = mat
			add(kit, markYard(mesh, { kind: 'earth' }))
		}
	}
}

/** 木棧道：一塊塊舊木板、柱與欄 */
export class TimberWalk extends DeckSkin {
	id = 'walk'
	fade = 'close'
	build(kit) {
		const walk = walkOf(kit)
		if (!walk) return
		const r = walk.at || walk
		const y = walk.y || topOf(kit, r) || 0
		const { THREE } = kit
		const mat = paintOf(kit, 'plank', new THREE.MeshStandardMaterial({ vertexColors: true }))
		const thick = 0.08
		const span = r.x1 - r.x0
		const len = r.z1 - r.z0
		const n = Math.max(8, Math.round(len / 0.32))
		for (let i = 0; i < n; i++) {
			const z = r.z0 + ((i + 0.5) * len) / n
			const wobble = ((i * 17) % 5) * 0.004
			const mesh = new THREE.Mesh(plankMesh(THREE, span - 0.08, thick, 0.26, 0.52 + (i % 4) * 0.08))
			mesh.material = mat
			mesh.position.set((r.x0 + r.x1) / 2, y - thick / 2 + wobble, z)
			add(kit, markYard(mesh, { kind: 'plank' }))
		}
		if (y > 0.4) {
			const posts = [
				[r.x0 + 0.12, r.z0 + 0.12],
				[r.x1 - 0.12, r.z0 + 0.12],
				[r.x0 + 0.12, r.z1 - 0.12],
				[r.x1 - 0.12, r.z1 - 0.12],
				[r.x0 + 0.12, (r.z0 + r.z1) / 2],
			]
			for (const [x, z] of posts) {
				const post = new THREE.Mesh(plankMesh(THREE, 0.14, y, 0.14, 0.4))
				post.material = mat
				post.position.set(x, y / 2, z)
				add(kit, markYard(post, { kind: 'post' }))
			}
			const rail = new THREE.Mesh(plankMesh(THREE, 0.08, 0.08, len - 0.2, 0.5))
			rail.material = mat
			rail.position.set(r.x0 + 0.1, y + 0.55, (r.z0 + r.z1) / 2)
			add(kit, markYard(rail, { kind: 'rail' }))
		}
	}
}

/** 兩把梯子：同一份 ladder.glb，對準規則的梯口 */
export class YardLadders extends Piece {
	static FALL = 950
	id = 'ladders'
	later = true
	rows = []
	build(kit) {
		const { load, ink } = kit
		const spots = laddersOf(kit.def.floor, (x, z) => heightAt(kit.def, { x, z }))
		if (!spots.length) return
		return load('ladder.glb').then((res) => {
			if (!res) return
			ink(res.scene, true)
			res.scene.traverse((o) => {
				if (!o.isMesh) return
				const at = o.geometry.attributes.position
				for (let i = 0; i < at.count; i++)
					if (at.getY(i) > RAIL.neck)
						at.setY(i, RAIL.neck + (at.getY(i) - RAIL.neck) * RAIL.stretch)
			})
			for (const g of spots) {
				const l = res.scene.clone()
				const at = g.off(RAIL.out)
				l.position.set(at.x, TOP - 0.02 + g.base, at.z)
				l.rotation.y = g.yaw + Math.PI
				l.scale.set(RAIL.wide, g.tall, RAIL.wide)
				l.traverse((o) => {
					if (o.isMesh) o.castShadow = o.receiveShadow = true
				})
				l.userData.yard = true
				l.userData.kind = 'ladder'
				l.userData.at = { x: g.x, z: g.z }
				lean(kit, l, g)
				this.rows.push({ l, g, home: l.position.clone(), fell: 0, gone: false })
			}
		})
	}
	/** 靠著的平台垮了，梯子跟著倒；重來時擺回去 */
	on(event) {
		if (event.type !== 'reshape') return
		const { floor } = event.kit.def
		for (const row of this.rows) {
			const { g } = row
			row.gone = !floor.some((r) => r.ladders?.some((q) => q.x === g.x && q.z === g.z))
			if (!row.gone) this.pose(row, 0)
		}
	}
	step(dv) {
		for (const row of this.rows)
			if (row.gone && row.fell < 1) this.pose(row, Math.min(1, row.fell + dv / YardLadders.FALL))
	}
	pose(row, fell) {
		const { l, home } = row
		row.fell = fell
		l.position.copy(home)
		l.position.y -= 1.6 * Math.max(0, fell - 0.35) ** 2
		l.rotation.order = 'YXZ'
		l.rotation.x = 1.45 * fell * fell
		l.visible = fell < 1
	}
}

const cracked = (kit) =>
	!kit.def.floor.some((r) => r.x0 < 0 && r.x1 > 0 && r.z0 <= 4.1 && r.z1 >= 4.1)

/** 裂口：第一階段鋪木板，第二階段留下左緣破口 */
export class CrackEdge extends DeckEdge {
	id = 'crack'
	build(kit) {
		this.lay(kit)
	}
	on(event) {
		if (event && event.type === 'reshape') this.lay(event.kit)
	}
	lay(kit) {
		const { THREE, stageRig } = kit
		for (const o of [...stageRig.children]) if (o.userData.crack) stageRig.remove(o)
		const mat = paintOf(kit, 'plank', new THREE.MeshStandardMaterial({ vertexColors: true }))
		if (!cracked(kit)) {
			const n = 7
			for (let i = 0; i < n; i++) {
				const z = CRACK.z0 + ((i + 0.5) * (CRACK.z1 - CRACK.z0)) / n
				const mesh = new THREE.Mesh(plankMesh(THREE, CRACK.x1 - CRACK.x0 - 0.1, 0.07, 0.22, 0.46))
				mesh.material = mat
				mesh.position.set(0, 0.04, z)
				mesh.userData.crack = true
				add(kit, markYard(mesh, { kind: 'board' }))
			}
			return
		}
		const pit = new THREE.Mesh(
			new THREE.BoxGeometry(CRACK.x1 - CRACK.x0, 0.5, CRACK.z1 - CRACK.z0),
			new THREE.MeshStandardMaterial({ color: 0x1a1410, roughness: 1 }),
		)
		pit.position.set(0, -0.28, (CRACK.z0 + CRACK.z1) / 2)
		pit.userData.crack = true
		add(kit, markYard(pit, { kind: 'pit' }))
		for (let i = 0; i < 5; i++) {
			const z = CRACK.z0 + 0.15 + i * 0.38
			const lip = new THREE.Mesh(plankMesh(THREE, 0.55, 0.06, 0.2, 0.38))
			lip.material = mat
			lip.position.set(CRACK.x0 - 0.12, 0.03, z)
			lip.rotation.z = 0.18 + (i % 2) * 0.1
			lip.userData.crack = true
			add(kit, markYard(lip, { kind: 'lip' }))
		}
	}
}

/** 場外行李：布袋與矮箱，坐在棧道外側的台上，不進能走的範圍 */
export class LuggagePile extends Piece {
	id = 'luggage'
	build(kit) {
		const { THREE } = kit
		const cloth = paintOf(
			kit,
			'cloth',
			new THREE.MeshStandardMaterial({ color: 0x6a6258, roughness: 0.92 }),
		)
		const wood = paintOf(kit, 'plank', new THREE.MeshStandardMaterial({ vertexColors: true }))
		const x0 = -9.35,
			x1 = -8.08,
			z0 = 4.15,
			z1 = 6.55,
			top = 0.22
		const deck = (z, shade) => {
			const mesh = new THREE.Mesh(plankMesh(THREE, x1 - x0, 0.06, 0.28, shade), wood)
			mesh.position.set((x0 + x1) / 2, top - 0.03, z)
			add(kit, markYard(mesh, { kind: 'ledge' }))
		}
		for (let i = 0; i < 8; i++) deck(z0 + 0.16 + i * 0.3, 0.42 + (i % 3) * 0.06)
		for (const [x, z] of [
			[x0 + 0.08, z0 + 0.08],
			[x1 - 0.08, z0 + 0.08],
			[x0 + 0.08, z1 - 0.08],
			[x1 - 0.08, z1 - 0.08],
		]) {
			const post = new THREE.Mesh(plankMesh(THREE, 0.1, top, 0.1, 0.38), wood)
			post.position.set(x, top / 2, z)
			add(kit, markYard(post, { kind: 'post' }))
		}
		const bags = [
			{ x: -8.95, z: 4.55, r: 0.26 },
			{ x: -8.72, z: 5.12, r: 0.24 },
			{ x: -9.02, z: 5.62, r: 0.22 },
			{ x: -8.68, z: 5.88, r: 0.2 },
		]
		for (const b of bags) {
			const mesh = new THREE.Mesh(sackMesh(THREE, b.r), cloth)
			mesh.position.set(b.x, top, b.z)
			mesh.rotation.y = b.z
			add(kit, markYard(mesh, { kind: 'bag' }))
		}
		const crateAt = { x: -8.78, z: 6.28 }
		const boards = [
			{ w: 0.46, h: 0.04, d: 0.36, x: 0, y: 0.02, z: 0 },
			{ w: 0.46, h: 0.22, d: 0.04, x: 0, y: 0.13, z: 0.16 },
			{ w: 0.46, h: 0.22, d: 0.04, x: 0, y: 0.13, z: -0.16 },
			{ w: 0.04, h: 0.22, d: 0.28, x: 0.21, y: 0.13, z: 0 },
			{ w: 0.04, h: 0.22, d: 0.28, x: -0.21, y: 0.13, z: 0 },
			{ w: 0.44, h: 0.03, d: 0.34, x: 0.02, y: 0.26, z: 0.02 },
		]
		for (const p of boards) {
			const mesh = new THREE.Mesh(plankMesh(THREE, p.w, p.h, p.d, 0.46), wood)
			mesh.position.set(crateAt.x + p.x, top + p.y, crateAt.z + p.z)
			add(kit, markYard(mesh, { kind: 'crate' }))
		}
	}
}

/** 石板接泥土、石板接木板 */
export class GroundBlend extends DeckEdge {
	id = 'blend'
	build(kit) {
		const { THREE } = kit
		const stoneEarth = new Blend('flagstone', 'earth')
		const stoneTimber = new Blend('flagstone', 'timber')
		const earth = paintOf(kit, 'earth', new THREE.MeshStandardMaterial({ vertexColors: true }))
		const plank = paintOf(kit, 'plank', new THREE.MeshStandardMaterial({ vertexColors: true }))
		const dirt = earthPatches(THREE, [
			{ x: -5.5, z: 2.55, r: 0.42 },
			{ x: -4.8, z: 1.7, r: 0.36 },
			{ x: -6.2, z: 2.9, r: 0.34 },
		])
		for (const mesh of dirt) {
			mesh.material = earth
			add(kit, markYard(mesh, { kind: 'blend', blend: stoneEarth.id }))
		}
		const walk = walkOf(kit)
		if (!walk) return
		const r = walk.at || walk
		const y = walk.y || 0
		for (let i = 0; i < 6; i++) {
			const z = r.z0 + 0.3 + i * 0.6
			const chip = new THREE.Mesh(plankMesh(THREE, 0.28, 0.05, 0.18, 0.5))
			chip.material = plank
			chip.position.set(r.x1 + 0.08, Math.max(0.03, y * 0.08), z)
			chip.rotation.y = (i - 2) * 0.12
			add(kit, markYard(chip, { kind: 'blend', blend: stoneTimber.id }))
		}
	}
}

/** 換 Layout 之後重鋪會變的地面與裂口 */
export function rebuildYard(kit) {
	const drop = (root) => {
		for (const o of [...root.children]) {
			if (o.userData.yard || o.userData.crack) root.remove(o)
			else drop(o)
		}
	}
	drop(kit.stageRig)
	new FlagstoneSkin().build(kit)
	new EarthSkin().build(kit)
	new TimberWalk().build(kit)
	new CrackEdge().build(kit)
	new GroundBlend().build(kit)
	new LuggagePile().build(kit)
	new YardLadders().build(kit)
}
