// 第 5 層，山門內側：門從裡面鎖著，門板上全是抓痕；兩側牆上釘著 4,112 支空的鐵鉤。
// 冷灰藍的天光從門楣上方與門縫進來，這一層沒有火。
import * as THREE from 'three/webgpu'
import { Fn, mix, positionGeometry, smoothstep, vec3 } from 'three/tsl'
import { inkModel } from '../gfx/ink.js'
import { fadeable, motes, World } from './world.js'

/** 場地根節點離世界原點的高度 */
const BASE = 0.45
/** 出去時掛回名牌的地方。數目是故事的一部分，見 docs/story.md */
export const HOOKS = 4112
const GATE = { x: 0, y: 0.3, z: -7.35 }
const WALL_X = 8.66

/** 朝門是灰藍的天光，頭頂與來路是暗的石室 */
const airColor = Fn(([dir]) => {
	const toGate = smoothstep(0.55, 1, dir.dot(vec3(0, 0.3, -1).normalize())).pow(1.5)
	const dark = mix(
		vec3(0.008, 0.011, 0.016),
		vec3(0.024, 0.034, 0.048),
		smoothstep(-0.4, 0.6, dir.y),
	)
	return dark.add(vec3(0.09, 0.125, 0.165).mul(toGate))
})

export class HallWorld extends World {
	rock = { ...this.rock, tint: 0x6f7c8a, sat: 0.2, gain: 0.8, rim: 0.6 }
	sky = [0xa9b6bf, 0x24272d, 1.15]
	key = { color: 0xd2dce2, power: 4.8, at: [-8, 17, -13] }
	fill = { color: 0xb4bcc2, power: 2.8, at: [5, 9, 14] }
	glow = { color: 0xa9cdec, power: 34, reach: 13, at: [0, 4.4, -5.4] }
	haze = [0.01, 0.013]
	aloft = 6.5
	constructor(env) {
		super(env)
		this.masonry = env.masonry
	}
	airColor(dir) {
		return airColor(dir)
	}
	build() {
		this.root.add(motes(170, [0.5, 0.62, 0.75], 1.5, 0.12))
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
			tint: 0x8794a4,
			tintBy: 0.35,
			gain: 0.95,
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
