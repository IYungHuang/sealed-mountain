// 走路場景用的灰塵與碎屑：一團會散開的灰、一把往下掉的沙。
import * as THREE from 'three/webgpu'
import { fxMesh, fxTime, sparkMesh } from '../gfx/fx.js'

const COUNT = 260

export class Puffs {
	next = 0
	constructor(scene) {
		const geo = new THREE.PlaneGeometry(2, 2)
		this.clouds = Array.from({ length: 22 }, () => {
			const m = fxMesh(geo, 'smoke', 19)
			scene.add(m)
			return m
		})
		const g = new THREE.InstancedBufferGeometry()
		g.setAttribute(
			'position',
			new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
		)
		g.setIndex([0, 1, 2, 0, 2, 3])
		this.grit = {}
		for (const [name, size] of [
			['aPos', 3],
			['aVel', 3],
			['aMeta', 4],
			['aCol', 3],
		]) {
			const at = new THREE.InstancedBufferAttribute(new Float32Array(COUNT * size), size)
			at.setUsage(THREE.DynamicDrawUsage)
			g.setAttribute(name, at)
			this.grit[name] = at
		}
		for (let i = 0; i < COUNT; i++) this.grit.aMeta.setXYZW(i, -100, 0.01, 0, 0)
		g.instanceCount = COUNT
		const sand = sparkMesh(g, 18)
		sand.visible = true
		scene.add(sand)
		this.color = new THREE.Color()
	}
	smoke({ x, y, z, size = 0.5, color = 0x77706a, vx = 0, vy = 0.3, vz = 0, life = 1400 }) {
		const m = this.clouds.find((c) => !c.visible)
		if (!m) return
		m.userData = { age: 0, life: life / 1000, size, v: [vx, vy, vz] }
		m.position.set(x, y, z)
		m.fx.uSeed.value = Math.random() * 40
		m.fx.uRot.value = Math.random() * 6.28
		m.fx.uCol.value.set(color).convertLinearToSRGB()
		m.fx.uK.value = 0
		m.fx.uSize.value = size * 0.45
		m.visible = true
	}
	/** 往下掉的沙：spread 是一條多寬的縫 */
	sparks({
		x,
		y,
		z,
		count = 12,
		speed = 0.5,
		dx = 0,
		dy = -0.4,
		dz = 0,
		color = 0x5a544c,
		life = 0.9,
		size = 0.014,
		spread = 0.3,
	}) {
		const { aPos, aVel, aMeta, aCol } = this.grit,
			r = () => Math.random() - 0.5
		this.color.set(color).convertLinearToSRGB()
		for (let i = 0; i < count; i++) {
			const k = this.next
			this.next = (k + 1) % COUNT
			aPos.setXYZ(k, x + r() * spread, y + r() * spread * 0.2, z + r() * spread)
			aVel.setXYZ(k, dx + r() * speed, dy + r() * speed * 0.4, dz + r() * speed)
			aMeta.setXYZW(
				k,
				fxTime.value,
				life * (0.6 + Math.random() * 0.7),
				size * (0.6 + Math.random()),
				2.4,
			)
			aCol.setXYZ(k, this.color.r, this.color.g, this.color.b)
		}
		for (const at of Object.values(this.grit)) at.needsUpdate = true
	}
	step(dt) {
		for (const m of this.clouds) {
			if (!m.visible) continue
			const d = m.userData
			d.age += dt
			const k = d.age / d.life
			if (k >= 1) {
				m.visible = false
				continue
			}
			const s = dt * Math.exp(-k * 2.5)
			m.position.x += d.v[0] * s
			m.position.y += d.v[1] * s
			m.position.z += d.v[2] * s
			m.fx.uK.value = k
			m.fx.uSize.value = d.size * (0.45 + 0.75 * (1 - (1 - k) ** 3))
		}
	}
}
