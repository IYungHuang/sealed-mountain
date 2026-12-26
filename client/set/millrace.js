// 大水車與它的水道：輪子、渡槽落下來的水、對岸的人家。模型在 tools/world/millrace.py，尺寸要一致。
// 轉不轉只聽 power 事件，這裡不知道是誰關的水。
import * as THREE from 'three/webgpu'
import { attribute, mx_noise_float, positionWorld, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { fxTime } from '../gfx/fx.js'
import { matterOf } from '../gfx/matter/index.js'
import { gloom } from '../gfx/matter/shy.js'
import { additive } from '../world/world.js'
import { arc, sheet, splash } from '../water/falls.js'
import { Shallows } from '../water/shallows.js'
import { WaterSheet } from '../water/skin.js'
import { Piece } from './piece.js'
import { TOP } from './townkit.js'

const HUB = { x: 9.7, y: TOP + 2.6, z: -0.5 }
const RADIUS = 3.5
const WATER = TOP - 1.9
const LIP = { y: TOP + 6.36, z: HUB.z - 0.35 }

/** 對岸牆腳的暗渠口：水車打下來的水都往這裡流出山。與 tools/world/millrace.py 的 DRAIN 一致 */
export const DRAIN = { x: 13.6, z: 0.9, floor: WATER, half: 1.25 }
/** 水道的範圍；水打在哪裡 */
const RACE = [8.9, -9.3, 13.72, 7.5]
const PIT = { x: HUB.x, z: HUB.z + 3.35 }
/** 往暗渠口收的水流，越近越快（公尺／秒） */
const toDrain = (x, z) => {
	const dx = DRAIN.x + 0.4 - x,
		dz = DRAIN.z - z,
		d = Math.hypot(dx, dz),
		v = Math.min(0.95, 2.1 / (d + 0.6))
	return [(dx / d) * v, (dz / d) * v]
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
	/** 映在水面上的燈火與頭上的光，由各場地的子類別寫 */
	glints = []
	glow = [0.05, 0.07, 0.08]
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
				take('millgrate', matterOf('wrought').ground(attribute('color'))),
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
			floor = WATER,
			x = HUB.x
		// 斗裡裝不下的，沿著南側的輪緣灑下來
		const rim = Array.from({ length: 15 }, (_, i) => {
			const a = 0.05 + (1.85 * i) / 14,
				r = RADIUS + 0.03
			return { y: HUB.y + r * Math.cos(a), z: HUB.z + r * Math.sin(a), t: (i / 14) * 0.9 }
		})
		this.pool = new WaterSheet(
			new Shallows({ box: RACE, cell: 0.17, depth: 0.45, calm: 1.5, fizz: 2.6, flow: toDrain }),
			{ y: WATER, glints: this.glints, glow: this.glow, drift: [0.32, -0.12] },
		)
		return [
			sheet(arc({ ...LIP, out: 1.7, floor: HUB.y + RADIUS - 0.2, n: 8 }), {
				x,
				wide: 0.62,
				flow,
				thick: 0.95,
			}),
			sheet(rim, { x, wide: 0.98, flow, thick: 0.6 }),
			sheet(arc({ y: HUB.y - 1.2, z: PIT.z - 0.1, out: 0.45, floor }), {
				x,
				wide: 1.05,
				flow,
				thick: 0.9,
			}),
			sheet(arc({ y: HUB.y - 2.2, z: PIT.z - 0.6, out: 0.35, floor }), {
				x,
				wide: 0.95,
				flow,
				thick: 0.75,
			}),
			splash({
				box: [x - 0.6, PIT.z - 0.5, x + 0.6, PIT.z + 0.5, WATER],
				up: 3.2,
				out: 1.1,
				count: 220,
				flow,
			}),
			splash({
				box: [x - 0.45, HUB.z - 0.2, x + 0.45, HUB.z + 0.9, HUB.y + RADIUS],
				up: 1.4,
				out: 0.9,
				count: 90,
				flow,
				size: 0.015,
			}),
			this.pool.mesh,
			this.spray(),
		]
	}
	/** 落水一直打在輪坑裡：每一幀挑幾個地方往下壓 */
	pour(s) {
		const { sim } = this.pool,
			k = this.flow.value
		sim.pull = k
		if (k > 0.05)
			for (let i = 0; i < 3; i++)
				sim.strike(
					{ x: PIT.x + (Math.random() - 0.5) * 1.1, z: PIT.z + (Math.random() - 0.5) * 0.8 },
					{ r: 0.34, push: k * 26 * s * Math.random(), foam: k * 5 * s },
				)
		// 輪子的底泡在水裡，轉的時候把水往前撥
		if (this.speed > 0.05)
			sim.strike(
				{ x: HUB.x + (Math.random() - 0.5) * 0.9, z: HUB.z + (Math.random() - 0.3) },
				{ r: 0.4, push: this.speed * 9 * s, foam: this.speed * 0.8 * s },
			)
		this.pool.step(s)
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
		if (event.type === 'ripple') return this.pool.sim.strike(event.at, event)
		// 重的一下，連水面都震出一圈
		if (event.type === 'shock' && event.at.x > 5)
			this.pool.sim.strike({ x: HUB.x + 0.6, z: event.at.z }, { r: 0.9, push: event.power * 0.7 })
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
		this.pour(Math.min(s, 0.05))
	}
}
