// 第 1～4 層舊地城的布景。模型在 tools/world/build_oldtown.py，座標就是場上的位置。
// 有沒有弩線、水道蓋不蓋木板都讀規則目前的地面（kit.def），這裡不認得是哪一場。
import * as THREE from 'three/webgpu'
import { attribute, mx_noise_float, positionWorld, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { trapOf } from '../../src/rules/traps.ts'
import { fxTime } from '../gfx/fx.js'
import { fadeable } from '../world/world.js'
import { host } from './kit.js'
import { Overhead } from './overhead.js'
import { DeckSkin, Piece } from './piece.js'

const MODEL = 'oldtown.glb'
/** 地面在舞台裡的高度 */
const TOP = 0.35

function pick(res, name, material, shade = true) {
	const m = res.scene.getObjectByName(name)
	if (!m) throw new Error(`${MODEL} 裡沒有「${name}」`)
	m.material = material
	m.castShadow = shade
	m.receiveShadow = true
	return m
}

/** 街面、石橋、水道的底與兩岸石緣 */
export class TownFloor extends DeckSkin {
	id = 'townfloor'
	later = true
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			for (const name of ['west', 'east', 'landing', 'square', 'south', 'bridge', 'bed'])
				kit.stageRig.add(pick(res, name, kit.stone, false))
			kit.stageRig.add(pick(res, 'kerbs', kit.stone), pick(res, 'steps', kit.stone))
		})
	}
}

/** 店裡與樓上的燈：顏色就是亮度 */
function lamplight() {
	const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
	const c = attribute('color')
	const sway = fxTime.mul(1.7).add(positionWorld.z).sin().mul(0.06).add(1)
	m.colorNode = c.rgb.mul(c.r.mul(1.9).add(0.4)).mul(sway)
	return m
}

/** 兩側的店面、棚布與石階口。側牆擋到視線時整面淡出，店裡的東西跟著 */
export class TownWalls extends Piece {
	id = 'townwalls'
	later = true
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			const { cloth, masonry, plank, stageRig } = kit
			for (const tag of ['L', 'R']) {
				const side = new THREE.Group()
				side.add(
					pick(res, 'pier' + tag, masonry),
					pick(res, 'above' + tag, masonry, false),
					pick(res, 'shutters' + tag, plank, false),
					pick(res, 'panes' + tag, lamplight(), false),
				)
				// 棚布伸到街上，自己一組：擋到人才收，牆還在
				const awnings = pick(res, 'cloths' + tag, cloth)
				stageRig.add(side, awnings)
				kit.near.push(
					{ object: side, mats: fadeable(side) },
					{ object: awnings, mats: fadeable(awnings), people: true },
				)
			}
			stageRig.add(
				pick(res, 'backs', masonry, false),
				pick(res, 'north', masonry, false),
				pick(res, 'stairwalls', masonry, false),
			)
		})
	}
}

/** 洗衣房：屋頂走得上去，擋到人時整間讓開 */
export class WashHouse extends Piece {
	id = 'washhouse'
	later = true
	build(kit) {
		const owner = host(kit, kit.def.zones.find((q) => q.id === 'washhouse').at)
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			const house = new THREE.Group()
			house.add(
				pick(res, 'wash', kit.masonry),
				pick(res, 'washroof', kit.stone),
				pick(res, 'stone_wash', kit.masonry),
				pick(res, 'cloth_wash', kit.cloth),
			)
			owner.mats.push(...fadeable(house))
			owner.object.add(house)
			owner.solid = house
			const wood = pick(res, 'wood_wash', kit.plank)
			owner.mats.push(...fadeable(wood))
			owner.object.add(wood)
			kit.stageRig.add(owner.object)
			kit.near.push(owner)
		})
	}
}

/** 店裡的貨、窗板、火把架、弩座、拉發的鏈子 */
export class TownGoods extends Piece {
	id = 'towngoods'
	later = true
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			for (const name of ['wares', 'sconces', 'bows', 'winches', 'barricade'])
				kit.stageRig.add((this[name] = pick(res, name, kit.plank)))
			this.settle(kit)
		})
	}
	/** 趕集的日子還沒有哥布林：弩用布蓋著收起來，石階口也沒有路障 */
	settle(kit) {
		const held = !!kit.def.traps?.length
		for (const name of ['bows', 'winches', 'barricade']) if (this[name]) this[name].visible = held
	}
	on(event) {
		if (event.type === 'reshape') this.settle(event.kit)
	}
}

/** 頭上：撐著上面那座城的大拱、樓板與曬衣繩 */
export class TownRoof extends Overhead {
	id = 'townroof'
	get parts() {
		const of = (name, matter) => ({ file: MODEL, name, matter })
		return [
			of('spans', 'masonry'),
			of('joists', 'plank'),
			of('lines_wood', 'plank'),
			of('lines_cloth', 'cloth'),
		]
	}
}

/** 水道的水，或趕集日蓋在上面的木板 */
export class CanalWater extends Piece {
	id = 'canal'
	later = true
	build(kit) {
		const geo = new THREE.PlaneGeometry(3.7, 9.6)
		geo.rotateX(-Math.PI / 2)
		this.water = new THREE.Mesh(geo, this.skin())
		this.water.position.set(0, TOP - 0.12, 0.1)
		this.water.renderOrder = 1
		kit.stageRig.add(this.water)
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			kit.stageRig.add((this.boards = pick(res, 'market', kit.plank)))
			this.settle(kit)
		})
	}
	settle(kit) {
		this.boards.visible = !kit.def.springs?.length
	}
	on(event) {
		if (event.type === 'reshape' && this.boards) this.settle(event.kit)
	}
	/** 淺淺的流水：看得到底，水紋順著流，火光映在上面 */
	skin() {
		const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false })
		const p = positionWorld.xz
		const flow = vec2(0, fxTime.mul(0.32))
		const wave = mx_noise_float(p.mul(vec2(3.4, 0.9)).add(flow))
			.add(mx_noise_float(p.mul(vec2(9, 2.2)).add(flow.mul(1.7))).mul(0.5))
			.mul(0.5)
		const glint = wave.smoothstep(0.02, 0.5)
		const edge = uv().x.sub(0.5).abs().mul(2).smoothstep(0.86, 0.98)
		m.colorNode = vec4(
			vec3(0.03, 0.046, 0.05)
				.add(vec3(0.2, 0.125, 0.065).mul(glint).mul(0.7))
				.add(vec3(0.16, 0.17, 0.16).mul(edge).mul(wave.mul(0.6).add(0.4))),
			glint.mul(0.2).add(0.56).add(edge.mul(0.14)),
		)
		return m
	}
}

const LIME = [0.92, 0.88, 0.76]
/** 還有幾回合 → 多亮 */
const GLOW = [1, 0.3, 0.05]
/** 射完之後箭影留多久（毫秒） */
const FLASH = 520

/** 弩線：地上的刻痕一直都在，輪到的那一條石灰亮起來、一截一截往箭飛的方向走 */
export class LaneMarks extends Piece {
	id = 'lanes'
	later = true
	lanes = []
	build(kit) {
		const seen = new Map()
		for (const layout of kit.def.layouts || [kit.def])
			for (const spec of layout.traps || []) seen.set(spec.id, spec)
		this.lanes = [...seen.values()].map((spec) => this.lane(kit, spec))
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			const paint = new THREE.MeshStandardMaterial({
				vertexColors: true,
				roughness: 0.95,
				polygonOffset: true,
				polygonOffsetFactor: -2,
				side: THREE.DoubleSide,
			})
			this.cuts = pick(res, 'grooves', paint, false)
			this.cuts.visible = this.lanes.length > 0
			kit.stageRig.add(this.cuts)
		})
	}
	lane(kit, spec) {
		const { from, to, half } = spec
		const long = Math.hypot(to.x - from.x, to.z - from.z)
		const geo = new THREE.PlaneGeometry(half * 2, long)
		const lit = uniform(0),
			shot = uniform(0)
		const mesh = new THREE.Mesh(geo, this.skin(long, lit, shot))
		const { x, z } = trapOf(spec).shape()
		mesh.position.set(x, TOP + 0.035, z)
		// v 從箭孔往前
		mesh.quaternion.setFromRotationMatrix(
			new THREE.Matrix4().makeBasis(
				new THREE.Vector3(-(to.z - from.z) / long, 0, (to.x - from.x) / long),
				new THREE.Vector3((to.x - from.x) / long, 0, (to.z - from.z) / long),
				new THREE.Vector3(0, 1, 0),
			),
		)
		mesh.renderOrder = 2
		mesh.frustumCulled = false
		mesh.visible = false
		kit.stageRig.add(mesh)
		return { id: spec.id, mesh, lit, shot, to: 0, left: 0 }
	}
	skin(long, lit, shot) {
		const m = new THREE.MeshBasicNodeMaterial({
			transparent: true,
			depthWrite: false,
			side: THREE.DoubleSide,
			polygonOffset: true,
			polygonOffsetFactor: -3,
		})
		const u = uv().x.sub(0.5).abs().mul(2),
			run = uv().y.mul(long)
		const worn = mx_noise_float(vec2(uv().x.mul(9), run.mul(4)))
			.mul(0.5)
			.add(0.62)
		const rim = u.smoothstep(0.88, 0.95).mul(u.smoothstep(0.985, 1).oneMinus())
		// 三道箭路，一截一截往前走
		const track = uv().x.mul(3).fract().sub(0.5).abs().smoothstep(0.03, 0.075).oneMinus()
		const dash = run.sub(fxTime.mul(2.6)).div(1.5).fract()
		const bolt = dash.smoothstep(0.32, 0.4).mul(dash.smoothstep(0.88, 0.96).oneMinus())
		const calm = rim.add(track.mul(bolt).mul(0.85)).mul(worn).mul(lit)
		const front = shot.mul(1.25)
		const streak = track
			.max(rim.mul(0.4))
			.mul(uv().y.smoothstep(front.sub(0.3), front.sub(0.02)))
			.mul(uv().y.smoothstep(front.sub(0.02), front).oneMinus())
		const fired = streak.mul(shot.smoothstep(0, 0.04)).mul(3)
		m.colorNode = vec4(vec3(...LIME).mul(calm.mul(1.15).add(fired)), calm.add(fired).min(1))
		return m
	}
	on(event) {
		if (event.type === 'traps')
			for (const lane of this.lanes) {
				const at = event.waits[lane.id]
				lane.to = at === undefined ? 0 : (GLOW[at] ?? 0)
			}
		if (event.type === 'loose')
			for (const lane of this.lanes) if (event.traps.includes(lane.id)) lane.left = FLASH
	}
	step(dv) {
		for (const lane of this.lanes) {
			lane.lit.value += (lane.to - lane.lit.value) * (1 - Math.exp(-dv * 0.006))
			lane.left = Math.max(0, lane.left - dv)
			lane.shot.value = lane.left ? 1 - lane.left / FLASH : 0
			lane.mesh.visible = lane.lit.value > 0.01 || lane.left > 0
		}
	}
}
