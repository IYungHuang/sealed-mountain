// 卸貨場灰盒的外圍：同一座山門與空氣，岩壁退到場外。只供內部檢查。
import * as THREE from 'three/webgpu'
import { uv, vec4 } from 'three/tsl'
import { fxTime } from '../gfx/fx.js'
import { blaze } from '../gfx/fx.tsl.js'
import { YARD } from '../../src/rules/arenas/yard.ts'
import { additive, flames, motes } from './world.js'
import { GateWorld } from './gate.js'

export class YardWorld extends GateWorld {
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

		const fires = (YARD.flames || []).map(({ x, z }) => ({ x, y: 0.2, z, w: 1.4, h: 2.2 }))
		root.add(flames(fires), motes(180))

		const gate = this.load('gate.glb').then((res) => {
			if (!res) return
			res.scene.position.set(0, -10 + 0.884 * 23, -21)
			res.scene.scale.setScalar(23)
			res.scene.traverse((o) => (o.castShadow = false))
			root.add(res.scene)
		})
		return [gate]
	}
}
