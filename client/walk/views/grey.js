// 灰盒：照規則的地面與擋路的東西擺方塊，只給自己驗證走起來對不對，不是成品
import * as THREE from 'three/webgpu'
import { vec3 } from 'three/tsl'
import { GATE_LIGHT } from '../../gfx/matter/light.js'
import { WalkWorld } from '../walkWorld.js'

export class GreyView extends WalkWorld {
	static light = GATE_LIGHT
	static beats = {}
	sky = [0xcfd6e0, 0x555049, 1.6]
	key = { color: 0xffffff, power: 3, at: [5, 14, 6] }
	fill = { color: 0xffffff, power: 0.8, at: [-6, 9, -8] }
	haze = [0, 0.012]
	airColor() {
		return vec3(0.1, 0.11, 0.13)
	}
	build() {
		const floor = new THREE.MeshStandardMaterial({ color: 0x777b82 }),
			thing = new THREE.MeshStandardMaterial({ color: 0x9a8468 }),
			{ grounds, solids, triggers } = this.area.def
		const put = (geo, mat, at) => {
			const m = new THREE.Mesh(geo, mat)
			m.castShadow = m.receiveShadow = true
			m.position.set(...at)
			this.root.add(m)
		}
		for (const g of grounds) {
			const { x0, x1, z0, z1 } = g.box,
				geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, 8, 8).rotateX(-Math.PI / 2),
				p = geo.attributes.position,
				mid = { x: (x0 + x1) / 2, z: (z0 + z1) / 2 }
			for (let i = 0; i < p.count; i++)
				p.setY(i, g.height({ x: p.getX(i) + mid.x, z: p.getZ(i) + mid.z }))
			geo.computeVertexNormals()
			put(geo, floor, [mid.x, 0, mid.z])
		}
		for (const b of solids) {
			const mid = { x: (b.x0 + b.x1) / 2, z: (b.z0 + b.z1) / 2 }
			put(new THREE.BoxGeometry(b.x1 - b.x0, 0.9, b.z1 - b.z0), thing, [
				mid.x,
				this.area.height(mid) + 0.45,
				mid.z,
			])
		}
		for (const t of triggers)
			if (t.by === 'touch')
				put(new THREE.BoxGeometry(0.2, 0.2, 0.2), thing, [
					t.at.x,
					this.area.height(t.at) + 0.6,
					t.at.z,
				])
		return []
	}
}
