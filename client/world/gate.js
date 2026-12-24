// 赫蘭的門前：被封住的山門、兩側岩壁、垂下的鐵鍊、門縫與深淵的火
import * as THREE from 'three/webgpu'
import {
	Fn,
	luminance,
	mix,
	mx_noise_float,
	positionGeometry,
	smoothstep,
	texture,
	uv,
	vec3,
	vec4,
} from 'three/tsl'
import { fxTime } from '../gfx/fx.js'
import { blaze } from '../gfx/fx.tsl.js'
import { inkModel } from '../gfx/ink.js'
import { GATE as ARENA } from '../../src/rules/bosses/herlan.ts'
import { fadeable, additive, flames, motes, World } from './world.js'

const GATE = { x: 0, y: -10, z: -21, scale: 23 }

/** 某個方向看出去的空氣顏色：朝門是火，朝來路是冷的豎井，往下是深淵的餘光 */
const airColor = Fn(([dir]) => {
	const toGate = dir.dot(vec3(0, 0.06, -1).normalize())
	const heat = smoothstep(0.8, 1, toGate).pow(1.6)
	const cold = mix(vec3(0.006, 0.01, 0.022), vec3(0.024, 0.05, 0.11), smoothstep(-0.15, 0.7, dir.y))
	const warm = vec3(0.3, 0.062, 0.012).mul(heat)
	const below = vec3(0.26, 0.05, 0.01).mul(smoothstep(-0.7, -0.08, dir.y).oneMinus())
	return cold.add(warm).add(below)
})

/** 山門：門板的紋路裡透出火光，中縫與四邊最亮 */
function lightDoor(root) {
	root.traverse((o) => {
		if (!o.isMesh) return
		const m = o.material
		const p = positionGeometry
		const x = p.x.sub(0.01).abs()
		const door = x
			.smoothstep(0.285, 0.305)
			.oneMinus()
			.mul(p.y.smoothstep(-0.8, -0.76))
			.mul(p.y.smoothstep(0.25, 0.27).oneMinus())
		const dark = luminance(texture(m.map, uv()).bias(3).rgb).smoothstep(0.012, 0.06).oneMinus()
		const boil = mx_noise_float(vec3(p.x.mul(9), p.y.mul(6).sub(fxTime.mul(0.35)), fxTime.mul(0.2)))
			.mul(0.5)
			.add(0.5)
		const wob = mx_noise_float(vec3(0, p.y.mul(26), 2)).mul(0.006)
		const seam = p.x.sub(0.01).add(wob).abs().smoothstep(0.004, 0.022).oneMinus()
		const frame = x
			.smoothstep(0.255, 0.29)
			.max(p.y.smoothstep(0.2, 0.25))
			.max(p.y.smoothstep(-0.77, -0.68).oneMinus())
		const heat = dark.mul(boil).mul(0.55).add(seam.mul(1.5)).add(frame.mul(boil).mul(0.9)).mul(door)
		m.emissiveNode = mix(vec3(0.9, 0.1, 0.012), vec3(1, 0.5, 0.13), heat.smoothstep(0.3, 1.7))
			.mul(heat)
			.mul(4.2)
		m.name = 'gate'
	})
}

export class GateWorld extends World {
	airColor(dir) {
		return airColor(dir)
	}
	build() {
		const { root } = this
		const sea = new THREE.Mesh(new THREE.PlaneGeometry(70, 80), additive(new THREE.NodeMaterial()))
		const glare = blaze(uv(), fxTime)
		sea.material.fragmentNode = vec4(glare.rgb.pow(2.2).mul(3.2), glare.a)
		sea.material.name = 'blaze'
		sea.rotation.x = -Math.PI / 2
		sea.position.set(0, -8.5, -4)
		sea.renderOrder = 1
		root.add(sea)

		const fires = []
		for (const [x, z, w, h, y = -5.5, gain] of [
			[-6.6, -13, 4.6, 10.5],
			[6.4, -13.6, 4.8, 9.6],
			[-9.4, -12, 4.6, 8],
			[9.6, -12.4, 4.6, 8.6],
			[-4.2, -15, 3.6, 8.4],
			[4.4, -15, 3.4, 9],
			[-7.4, -8.4, 3, 7],
			[7.6, -7.6, 3, 6.6],
			// 這四叢弓手沾得到，位置跟著規則走
			...[
				[2.4, 5.8],
				[2.4, 6],
				[1.9, 4.8],
				[1.9, 4.6],
			].map(([w, h], i) => [ARENA.flames[i].x, ARENA.flames[i].z, w, h]),
		])
			fires.push({ x, y, z, w, h, gain })
		root.add(flames(fires), motes(260))

		const gate = this.load('gate.glb').then((res) => {
			if (!res) return
			inkModel(res.scene, {
				flat: 0.45,
				sat: 0.7,
				tint: 0x7f8dab,
				tintBy: 0.5,
				gain: 0.85,
				brush: 9,
				bump: false,
				metal: 0,
				rim: 0.4,
			})
			lightDoor(res.scene)
			res.scene.position.set(GATE.x, GATE.y + 0.884 * GATE.scale, GATE.z)
			res.scene.scale.setScalar(GATE.scale)
			// 門本身不投影：火光要能從門縫穿出來
			res.scene.traverse((o) => (o.castShadow = false))
			root.add(res.scene)
		})

		const cliffs = this.rocks([
			[-10.8, 4.5, 17, 0.4],
			[11, 5.5, 18, 2.3],
			[-12.6, -3.5, 21, 1.7],
			[12.8, -3, 20, 4.1],
			[-17, -12, 30, 3.0],
			[17.4, -11.5, 31, 0.2],
			[-10.8, 13, 22, 5.0],
			[11, 14, 23, 3.6],
			[-9.6, 22, 26, 2.2],
			[9.8, 23, 25, 1.1],
			[-16.5, 17, 34, 0.8],
			[16.6, 18, 35, 4.6],
			[-5.5, 32, 30, 1.9],
			[6.5, 33, 27, 5.4],
		])
		// 門前拉緊的封鍊：從門框兩側斜拉到岩壁
		const chains = this.chains([
			[[-8.4, 15, -18.4], [-15, 21, -5], 1.6, 1.3],
			[[8.6, 14.5, -18.4], [15, 22, -4.5], 1.8, 1.3],
			[[-7.8, 7.6, -18.6], [-13, 11, -5], 1.4, 1.15],
			[[8, 8, -18.6], [13.4, 12, -5], 1.5, 1.15],
		]).then((it) => {
			if (!it) return
			// 赫蘭甩出去的那一條：平常藏著，由舞台擺位
			const { drag } = this
			drag.link = it.link
			drag.mesh = new THREE.InstancedMesh(it.geo, it.material, Math.ceil(16 / it.link))
			drag.mesh.frustumCulled = false
			drag.mesh.castShadow = true
			drag.mesh.visible = false
			drag.size = 1.3
			root.add(drag.mesh)
		})
		// 橫過橋面上空的那一條
		const across = this.chains([[[-10.5, 13.4, 3], [10.6, 14.8, 4], 2.6, 1.1]]).then((it) => {
			if (it) this.above.push({ object: it.mesh, mats: fadeable(it.mesh) })
		})
		return [gate, cliffs, chains, across]
	}
}
