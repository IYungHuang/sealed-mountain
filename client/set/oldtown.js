// 第 1～4 層舊地城的布景。模型在 tools/world/build_oldtown.py，座標就是場上的位置。
// 有沒有弩線、水道蓋不蓋木板都讀規則目前的地面（kit.def），這裡不認得是哪一場。
import * as THREE from 'three/webgpu'
import { attribute, mx_noise_float, positionWorld, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { STOREY } from '../../src/rules/heights.ts'
import { trapOf } from '../../src/rules/traps.ts'
import { fxTime } from '../gfx/fx.js'
import { gloom } from '../gfx/matter/shy.js'
import { Shallows } from '../water/shallows.js'
import { Glint, WaterSheet } from '../water/skin.js'
import { fadeable } from '../world/world.js'
import { Overhead } from './overhead.js'
import { DeckSkin, Piece } from './piece.js'
import { MODEL, pick, TOP } from './townkit.js'

/** 街面、石橋、水道的底與兩岸石緣 */
export class TownFloor extends DeckSkin {
	id = 'townfloor'
	later = true
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			for (const name of ['west', 'east', 'plaza', 'square', 'south', 'bridge', 'bed'])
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

/** 牆從多高開始沒入黑暗（世界高度） */
const DUSK = [4.6, 8.3]

/** 兩側的店面、棚布與石階口。側牆擋到視線時整面淡出，店裡的東西跟著 */
export class TownWalls extends Piece {
	id = 'townwalls'
	later = true
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			const { dyed, plank, stageRig } = kit,
				masonry = gloom(kit.masonry, ...DUSK)
			for (const tag of ['L', 'R']) {
				const side = new THREE.Group()
				side.add(
					pick(res, 'pier' + tag, masonry),
					pick(res, 'above' + tag, masonry, false),
					pick(res, 'shutters' + tag, plank, false),
					pick(res, 'panes' + tag, lamplight(), false),
				)
				// 棚布伸到街上，自己一組：擋到人才收，牆還在
				const awnings = pick(res, 'cloths' + tag, dyed)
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
			of('lines_cloth', 'dyed'),
		]
	}
}

/** 水道：流過街心的淺水，踩進去會推出一圈圈；趕集日蓋上木板就看不到 */
export class CanalWater extends Piece {
	id = 'canal'
	later = true
	build(kit) {
		this.water = new WaterSheet(
			new Shallows({
				box: CANAL,
				cell: 0.15,
				depth: 0.14,
				calm: 1,
				fizz: 1.2,
				flow: () => [0, 0.32],
			}),
			{
				y: TOP - 0.12,
				bed: true,
				depth: 0.26,
				murk: [3.4, 2.4, 2.2],
				deep: [0.02, 0.028, 0.028],
				glow: [0.075, 0.062, 0.05],
				froth: [0.36, 0.34, 0.3],
				drift: [0, 0.32],
				chop: 1.3,
				glints: [
					new Glint({ at: [0, 3.8, -5.4], color: [0.5, 0.24, 0.08], wide: 3 }),
					new Glint({ at: [-3.4, 16, -0.4], color: [0.4, 0.38, 0.32], wide: 4 }),
				],
			},
		)
		kit.stageRig.add(this.water.mesh)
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
		if (event.type === 'shock')
			this.water.sim.strike(event.at, { r: 0.8, push: event.power * 0.5, foam: event.power * 0.2 })
	}
	step(dv, scene) {
		const s = Math.min(0.05, dv / 1000)
		if (this.boards?.visible) return
		// 涉水的人：走多快就推開多少水
		for (const [id, at] of Object.entries(scene?.heroes ?? {})) {
			const was = this.trod.get(id)
			this.trod.set(id, { x: at.x, z: at.z })
			if (!was || !s) continue
			const pace = Math.min(3, Math.hypot(at.x - was.x, at.z - was.z) / s)
			if (pace > 0.2)
				this.water.sim.strike(at, { r: 0.45, push: pace * 8 * s, foam: pace * 0.8 * s })
		}
		this.water.step(s)
	}
	trod = new Map()
}
/** 水道的範圍 [x0, z0, x1, z1] */
const CANAL = [-1.85, -4.7, 1.85, 4.9]

const LIME = [0.92, 0.88, 0.76]
/** 還有幾回合 → 多亮 */
const GLOW = [1, 0.14, 0]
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
			// 平常只是磨淡的刻痕，輪到的那一條才亮
			const paint = new THREE.MeshStandardMaterial({
				color: 0x7d786c,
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
		mesh.position.set(x, TOP + 0.035 + (spec.level ?? 0) * STOREY, z)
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
