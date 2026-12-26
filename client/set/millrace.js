// 大水車與它的水道：輪子、渡槽落下來的水、對岸的人家。模型在 tools/world/millrace.py，尺寸要一致。
// 轉不轉只聽 power 事件，這裡不知道是誰關的水。
import * as THREE from 'three/webgpu'
import {
	attribute,
	mix,
	mx_noise_float,
	positionWorld,
	uniform,
	uv,
	vec2,
	vec3,
	vec4,
} from 'three/tsl'
import { fxTime } from '../gfx/fx.js'
import { gloom } from '../gfx/matter/shy.js'
import { additive } from '../world/world.js'
import { Piece } from './piece.js'
import { TOP } from './townkit.js'

const HUB = { x: 9.7, y: TOP + 2.6, z: -0.5 }
const RADIUS = 3.5
const WATER = TOP - 1.9
const LIP = { y: TOP + 6.36, z: HUB.z - 0.35 }

/** 沿著一條線往下流的水：v 從頭到尾，水紋順著流；flow 是還剩幾成水 */
function stream(points, wide, flow, { thick = 1, fall = 2.4 } = {}) {
	const pos = [],
		tex = [],
		idx = []
	points.forEach(([y, z], i) => {
		for (const s of [-1, 1]) {
			pos.push(HUB.x + (s * wide) / 2, y, z)
			tex.push(s * 0.5 + 0.5, i / (points.length - 1))
		}
		if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1)
	})
	const geo = new THREE.BufferGeometry()
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
	geo.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2))
	geo.setIndex(idx)
	const m = new THREE.MeshBasicNodeMaterial({
		transparent: true,
		depthWrite: false,
		side: THREE.DoubleSide,
	})
	const at = vec2(uv().x.mul(7), uv().y.mul(3).sub(fxTime.mul(fall)))
	const strand = mx_noise_float(at)
		.add(mx_noise_float(at.mul(vec2(2.7, 1.6))).mul(0.6))
		.mul(0.5)
		.add(0.5)
	const rim = uv().x.sub(0.5).abs().mul(2).oneMinus().smoothstep(0, 0.22)
	const body = strand.smoothstep(flow.oneMinus().mul(0.9).add(0.18), 1).mul(rim).mul(thick)
	m.colorNode = vec4(mix(vec3(0.16, 0.21, 0.23), vec3(1.15, 1.32, 1.38), strand.pow(2)), body)
	const mesh = new THREE.Mesh(geo, m)
	mesh.renderOrder = 2
	return mesh
}

export class MillRace extends Piece {
	/** 平常轉一圈幾秒；被扯壞閘門之後快幾倍 */
	static LAP = 9
	static WILD = 2.1
	/** 起步與停下要幾秒：這麼重的輪子不會說停就停 */
	static HEAVE = 1.4
	id = 'mill'
	/** 模型檔：由各場地的子類別寫 */
	file = ''
	/** 對岸的牆從多高開始沒入黑暗 */
	dusk = [2.5, 9]
	later = true
	turn = 0
	speed = 1
	goal = 1
	/** 還剩幾成水 */
	flow = uniform(1)
	build(kit) {
		this.spin = new THREE.Group()
		this.spin.position.set(HUB.x, HUB.y, HUB.z)
		kit.stageRig.add(this.spin, ...this.waters())
		return kit.fetch(this.file).then((res) => {
			if (!res) return
			const take = (name, material, shade = true) => {
				const m = res.scene.getObjectByName(name)
				m.material = material
				m.castShadow = shade
				m.receiveShadow = true
				return m
			}
			this.spin.add(take('wheel', kit.plank), take('shaft', kit.plank))
			kit.stageRig.add(
				take('millworks', kit.plank),
				take('millrope', kit.plank),
				take('race', gloom(kit.masonry, ...this.dusk), false),
				take('millpanes', this.lamps(), false),
			)
		})
	}
	lamps() {
		const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide })
		const c = attribute('color')
		m.colorNode = c.rgb
			.mul(c.r.mul(2.6).add(0.5))
			.mul(fxTime.mul(1.3).add(positionWorld.z).sin().mul(0.07).add(1))
		return m
	}
	waters() {
		const { flow } = this,
			rim = (from, to, r, n = 14) =>
				Array.from({ length: n + 1 }, (_, i) => {
					const a = from + ((to - from) * i) / n
					return [HUB.y + r * Math.cos(a), HUB.z + r * Math.sin(a)]
				})
		// 槽口落到輪頂；水斗裝不下的沿著南側的輪緣灑下來；最後從斗裡倒進輪坑
		const jet = Array.from({ length: 9 }, (_, i) => {
			const k = i / 8
			return [LIP.y - 0.45 * k * k - 0.03 * k, LIP.z + 0.75 * k]
		})
		const pour = (z, y) =>
			Array.from({ length: 11 }, (_, i) => [y + (WATER - y) * (i / 10) ** 1.6, z + 0.28 * (i / 10)])
		return [
			stream(jet, 0.62, flow, { thick: 0.95 }),
			stream(rim(0.05, 1.9, RADIUS + 0.03), 0.98, flow, { thick: 0.5, fall: 1.5 }),
			stream(pour(HUB.z + 3.25, HUB.y - 1.2), 1.05, flow, { thick: 0.8 }),
			stream(pour(HUB.z + 2.7, HUB.y - 2.2), 0.95, flow, { thick: 0.65 }),
			this.pool(),
			this.spray(),
		]
	}
	/** 輪坑裡的水：近輪子的地方全是白沫 */
	pool() {
		const geo = new THREE.PlaneGeometry(4.9, 17.5)
		geo.rotateX(-Math.PI / 2)
		const m = new THREE.MeshBasicNodeMaterial()
		const p = positionWorld.xz
		const wave = mx_noise_float(p.mul(vec2(2.2, 1.1)).sub(vec2(0, fxTime.mul(0.9))))
			.add(mx_noise_float(p.mul(5).sub(vec2(0, fxTime.mul(1.6)))).mul(0.5))
			.mul(0.5)
			.add(0.5)
		const churn = p
			.sub(vec2(HUB.x, HUB.z + 3))
			.length()
			.smoothstep(4.2, 0.6)
			.mul(this.flow)
		const foam = wave.smoothstep(churn.oneMinus().mul(0.75).add(0.2), 1)
		m.colorNode = mix(vec3(0.012, 0.02, 0.024), vec3(0.8, 0.95, 1), foam)
		const mesh = new THREE.Mesh(geo, m)
		mesh.position.set(11.3, WATER, -1)
		return mesh
	}
	/** 打上來的水霧：被對岸高處的冷光照著 */
	spray() {
		const geo = new THREE.PlaneGeometry(1, 1)
		const m = additive(new THREE.MeshBasicNodeMaterial())
		const c = uv().sub(0.5).mul(2)
		const drift = mx_noise_float(
			vec3(
				uv()
					.mul(vec2(2.4, 1.8))
					.sub(vec2(0, fxTime.mul(0.22))),
				fxTime.mul(0.12),
			),
		)
			.mul(0.5)
			.add(0.5)
		const a = c
			.length()
			.oneMinus()
			.clamp(0, 1)
			.smoothstep(0, 0.9)
			.mul(drift)
			.mul(this.flow)
			.mul(0.3)
		m.colorNode = vec4(vec3(0.42, 0.52, 0.56).mul(a), a.mul(0.55))
		const mesh = new THREE.Mesh(geo, m)
		mesh.scale.set(6.4, 5, 1)
		mesh.position.set(HUB.x + 0.7, WATER + 1.7, HUB.z + 3)
		mesh.rotation.y = -0.7
		mesh.renderOrder = 4
		return mesh
	}
	on(event) {
		if (event.type !== 'power' || event.id !== 'wheel') return
		this.goal = event.on ? (event.wild ? MillRace.WILD : 1) : 0
		if (event.snap) this.speed = this.goal
	}
	step(dv) {
		const s = dv / 1000
		this.speed += (this.goal - this.speed) * (1 - Math.exp(-s / MillRace.HEAVE))
		if (this.speed < 0.004 && !this.goal) this.speed = 0
		this.turn += (s * this.speed * Math.PI * 2) / MillRace.LAP
		this.spin.rotation.x = this.turn % (Math.PI * 2)
		// 水先停，輪子才慢下來
		this.flow.value += (Math.min(1, this.goal) - this.flow.value) * (1 - Math.exp(-s * 2.6))
	}
}
