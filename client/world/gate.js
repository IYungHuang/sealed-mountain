// 赫蘭的門前：被封住的山門、兩側岩壁、垂下的鐵鍊、門縫與深淵的火
import * as THREE from 'three/webgpu'
import { Fn, mix, smoothstep, uv, vec3, vec4 } from 'three/tsl'
import { fxTime } from '../gfx/fx.js'
import { blaze } from '../gfx/fx.tsl.js'
import { fireGate } from './fireGate.js'
import { GATE as ARENA } from '../../src/rules/arenas/gate.ts'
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

		const gate = fireGate(this.load, GATE).then((door) => door && root.add(door))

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
