// 第 5 層，山門內側：門從裡面鎖著，門板上全是抓痕；兩側牆上釘著 4,112 支空的鐵鉤。
// 冷灰藍的天光從拱頂的破洞與門縫進來，這一層沒有火。
import * as THREE from 'three/webgpu'
import { Fn, mix, positionGeometry, positionWorld, smoothstep, uniform, vec3 } from 'three/tsl'
import { cloud } from '../gfx/cloud.js'
import { inkModel } from '../gfx/ink.js'
import { Bounce, useBounces } from '../gfx/matter/bounce.js'
import { Beam, Dust, leaking, Mist, Shaft } from './air.js'
import { fadeable, World } from './world.js'

/** 場地根節點離世界原點的高度 */
const BASE = 0.45
/** 出去時掛回名牌的地方。數目是故事的一部分，見 docs/story.md */
export const HOOKS = 4112
const GATE = { x: 0, y: 0.3, z: -7.35 }
const WALL_X = 8.66

/** 天光斜斜地從西邊上方進來：不從北邊，光柱才不會糊在布倫身上：(x, 高, z)，指向光源 */
const SUN = [-5.2, 9.2, -1.1]
/** 光從拱頂的破洞落到地上的位置：[x, z, 半徑, 多亮]。洞在 tools/world/build_hall.py 的 HOLES */
const POOLS = [
	[1.9, 2.9, 1.8, 1],
	// 打在他身後的門前，人才從背景裡浮出來
	[0.2, -4.9, 1.5, 0.8],
	[0.7, 7.6, 1.6, 0.8],
]
const beam = ([x, z, r, gain]) =>
	new Beam({
		from: [x + SUN[0], BASE + 0.35 + SUN[1], z + SUN[2]],
		to: [x, BASE + 0.35, z],
		r,
		gain,
	})
const BEAMS = POOLS.map(beam)
/** 東側垮掉之後，破口照在石堆上的那一片 */
const BREACH = [6.3, -1, 2.4, 1.2]
const GAP = beam(BREACH)
/** 破口開了多少 0～1。布景在石頭落地後推；只改數值，不重編著色器 */
const breach = uniform(0)

const [KEY, POWER, DARK] = [0xece6d6, 14, 0.12]
/** 主光：完好時只有三個洞，破口打開後多一片 */
function daylight() {
	const p = positionWorld
	const ragged = cloud(p.xz.add(p.y.mul(0.6)).mul(1.3)).mul(0.6)
	const c = new THREE.Color(KEY).multiplyScalar(POWER)
	return leaking(KEY, POWER, BEAMS, DARK).add(
		vec3(c.r, c.g, c.b).mul(
			GAP.at(p.add(ragged))
				.mul(breach)
				.mul(1 - DARK),
		),
	)
}

const cool = (k) => [1.9 * k, 2 * k, 2.05 * k]
const BOUNCES = POOLS.map(
	([x, z, r, k]) => new Bounce({ at: [x, 0.8, z], r: r * 1.6, tint: cool(k) }),
)
/** 門縫的光貼著門檻漫出來 */
const SILL = new Bounce({ at: [0, 0.9, -6.6], r: 1.6, tint: cool(1.1), face: [0, 0.3, 1] })
/** 破口開到 k（0～1） */
export function openBreach(k) {
	breach.value = k
	const [x, z, r] = BREACH
	useBounces([
		...BOUNCES,
		SILL,
		new Bounce({ at: [x, 1.7, z], r: r * 1.5, tint: cool(k * 1.2), face: [-0.5, 0.8, 0.2] }),
	])
}

/** 頭頂破洞外面是陰天；往兩頭看是暗的石室 */
const airColor = Fn(([dir]) => {
	const dark = mix(
		vec3(0.008, 0.011, 0.016),
		vec3(0.02, 0.028, 0.039),
		smoothstep(-0.4, 0.6, dir.y),
	)
	// 南邊是伸進山裡的坑道，再高也沒有天
	const open = smoothstep(0.2, 0.7, dir.y).mul(smoothstep(0.25, 0.6, dir.z).oneMinus())
	return dark.add(vec3(0.34, 0.45, 0.56).mul(open))
})

/** 破口的光柱：亮度跟著破口走 */
class BreachShaft extends Shaft {
	make() {
		const { geo, material } = super.make()
		material.fragmentNode = material.fragmentNode.mul(breach)
		return { geo, material }
	}
}

export class HallWorld extends World {
	rock = { ...this.rock, tint: 0x6f7c8a, sat: 0.2, gain: 0.55, rim: 0.4 }
	sky = [0x9db2c6, 0x1d232c, 0.72]
	key = { color: KEY, power: POWER, at: SUN.map((v) => v * 1.9), shape: daylight() }
	fill = { color: 0xa9b6c2, power: 1.15, at: [5, 9, 14] }
	glow = { color: 0xa9cdec, power: 13, reach: 9, at: [0, 3.2, -5.6] }
	spot = 0xd3e0ea
	haze = [0.012, 0.012]
	aloft = 6.5
	bounces = [...BOUNCES, SILL]
	airs = [
		new Mist({
			banks: [
				[-2.6, 0.4, -5.6, 3.6, 0.7],
				[2.4, 0.4, -5.4, 3.4, 0.65],
				[0.4, 0.4, 0.8, 3, 0.55],
				[-6.6, 0.4, -1.6, 2.4, 0.9],
				[6.6, 0.4, 0.4, 2.4, 0.9],
				[0.6, 0.4, 6.6, 3.4, 0.6],
				// 走道深處與拱底，把遠近分開
				[-6.6, 2.6, -5.4, 2.4, 1.4],
				[6.6, 2.6, -5.4, 2.4, 1.4],
				[0, 0.6, 13.6, 6, 1.8],
			],
			color: [0.05, 0.064, 0.08],
			glow: [0.13, 0.17, 0.21],
			beams: BEAMS,
			thick: 0.4,
			flow: 0.03,
		}),
		new Dust({
			count: 760,
			box: [-8, 0.5, -6.8, 8, 7.5, 11],
			color: [0.66, 0.8, 0.95],
			beams: BEAMS,
			gain: 3.4,
			faint: 0.1,
		}),
		new Shaft({ beams: BEAMS, color: [0.19, 0.208, 0.216], tall: 11.5 }),
		new BreachShaft({ beams: [GAP], color: [0.42, 0.45, 0.46], tall: 10.5 }),
	]
	constructor(env) {
		super(env)
		this.masonry = env.masonry
	}
	airColor(dir) {
		return airColor(dir)
	}
	build() {
		openBreach(0)
		// 來路：伊芙那條坑道的缺口，被落石收窄
		const cave = this.rocks(
			[
				[-9.6, 15.4, 13, 0.6, -2],
				[9.8, 15.8, 14, 2.4, -2],
				[-6.4, 19.5, 15, 4.2, -2],
				[6.6, 20, 15, 1.1, -2],
				[0.4, 24, 17, 3.3, -3],
			],
			1.12,
			false,
		)
		return [cave, this.walls(), this.gate()]
	}
	/** 三面石牆。側牆擋到視線時淡出，鐵鉤跟著牆一起淡 */
	async walls() {
		const [hall, hook] = await Promise.all([this.load('hall.glb'), this.load('hook.glb')])
		if (!hall) return
		const iron = new THREE.MeshStandardMaterial({
			color: 0x9aa7b4,
			metalness: 0.15,
			roughness: 0.45,
		})
		let left = HOOKS
		for (const [name, side] of [
			['wallL', -1],
			['wallR', 1],
			['back', 0],
		]) {
			const wall = hall.scene.getObjectByName(name)
			if (!wall) continue
			wall.material = this.masonry
			wall.position.y += BASE
			wall.receiveShadow = true
			this.root.add(wall)
			const mats = side ? fadeable(wall) : []
			if (!side) continue
			if (hook) {
				const share = side < 0 ? Math.ceil(left / 2) : left
				left -= share
				const rack = this.rack(hook, iron, share, side)
				this.root.add(rack)
				mats.push(...fadeable(rack))
			}
			this.near.push({ object: wall, mats })
		}
	}
	/** 一面牆的鉤子：一排排釘整齊，偶爾歪一點 */
	rack(hook, material, count, side) {
		let geo = null
		hook.scene.traverse((o) => o.isMesh && (geo = o.geometry))
		const mesh = new THREE.InstancedMesh(geo, material, count)
		const rows = 17,
			size = 1.55,
			cols = Math.ceil(count / rows),
			at = new THREE.Object3D()
		let seed = side < 0 ? 5 : 12
		const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5
		for (let i = 0; i < count; i++) {
			const row = Math.floor(i / cols),
				col = i % cols
			at.position.set(
				side * WALL_X,
				BASE + 1.3 + row * 0.31 + rand() * 0.012,
				-6.6 + (col + 0.5) * (18.6 / cols) + rand() * 0.02,
			)
			at.rotation.set(0, -side * (Math.PI / 2) + rand() * 0.25, rand() * 0.22)
			at.scale.setScalar(size)
			at.updateMatrix()
			mesh.setMatrixAt(i, at.matrix)
		}
		mesh.castShadow = false
		mesh.receiveShadow = true
		mesh.frustumCulled = false
		return mesh
	}
	async gate() {
		const res = await this.load('gate_back.glb')
		if (!res) return
		const scratches = res.scene.getObjectByName('scratches'),
			door = res.scene.getObjectByName('door')
		inkModel(door, {
			flat: 0.35,
			sat: 0.55,
			tint: 0x8b8f93,
			tintBy: 0.4,
			gain: 0.7,
			brush: 6,
			rim: 0.7,
			bump: false,
			metal: 0,
		})
		// 門縫透進來的光：中縫與門檻
		door.traverse((o) => {
			if (!o.isMesh) return
			const p = positionGeometry,
				low = p.y.smoothstep(5.0, 5.4).oneMinus(),
				seam = p.x.abs().smoothstep(0.004, 0.03).oneMinus().mul(low),
				sill = p.y.smoothstep(0.02, 0.07).oneMinus().mul(p.x.abs().smoothstep(2.4, 2.6).oneMinus())
			o.material.emissiveNode = vec3(0.55, 0.78, 1).mul(seam.max(sill)).mul(3.4)
			o.castShadow = false
			o.receiveShadow = true
		})
		if (scratches) {
			scratches.material = new THREE.MeshStandardMaterial({
				vertexColors: true,
				roughness: 0.95,
				polygonOffset: true,
				polygonOffsetFactor: -2,
				side: THREE.DoubleSide,
			})
			scratches.receiveShadow = true
		}
		res.scene.position.set(GATE.x, BASE + GATE.y, GATE.z)
		this.root.add(res.scene)
	}
	/** 沒有火：只有雲過時天光慢慢明暗，他越激動門縫越亮 */
	flicker(t, heat) {
		this.lights.ember.intensity = this.glow.power * (1 + heat * 0.4 + Math.sin(t * 0.35) * 0.14)
	}
}
