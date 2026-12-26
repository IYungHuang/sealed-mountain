// 看水口的三頭犬：這裡只露出一顆頭。平常是鐵柵後走過去的一團黑影；水車一停，牠湊到柵前睜眼看。
// 模型在 tools/world/hound_head.py，暗渠口的位置見 millrace.js 的 DRAIN。
import * as THREE from 'three/webgpu'
import {
	attribute,
	float,
	mix,
	mx_noise_float,
	normalWorld,
	positionLocal,
	texture,
	uniform,
	uv,
	vec2,
	vec3,
	vec4,
} from 'three/tsl'
import { fxTime } from '../gfx/fx.js'
import { additive } from '../world/world.js'
import { Lurker } from './lurker.js'
import { DRAIN } from './millrace.js'

const MODEL = 'hound_head.glb'
/** 牠有多大：模型一單位是幾公尺 */
const SIZE = 5.4
/** 兩隻眼睛在模型裡的位置 */
const EYES = [
	[-0.092, 0.225, 0.025],
	[0.071, 0.257, 0.052],
]

export class DrainHound extends Lurker {
	id = 'drainhound'
	voice = 'hound'
	pan = 0.55
	/** 眼睛睜開幾成 */
	open = uniform(0)
	/** 鼻息噴出來幾成 */
	puff = uniform(0)
	/** 水面反光照到臉上幾成 */
	lit = uniform(0)
	build(kit) {
		this.kit = kit
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			const head = res.scene.getObjectByName('houndhead'),
				shape = res.scene.getObjectByName('houndshape')
			head.material = this.hide(head.material.map)
			shape.material = new THREE.MeshBasicNodeMaterial({ color: 0x020304 })
			this.head = new THREE.Group().add(head)
			this.shape = new THREE.Group().add(shape)
			for (const g of [this.head, this.shape]) {
				g.scale.setScalar(SIZE)
				g.visible = false
				g.traverse((o) => (o.castShadow = o.receiveShadow = false))
			}
			kit.stageRig.add(this.head, this.shape, this.gloom(), this.breath())
			this.pose(0, null, 0)
		})
	}
	/** 濕的冷黑毛皮：只有水面往上反的光與頭頂那道冷光勾出輪廓 */
	hide(map) {
		const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }),
			mask = attribute('color'),
			n = normalWorld,
			fur = texture(map).rgb,
			ripple = mx_noise_float(vec2(uv().x.mul(14), uv().y.mul(14).add(fxTime.mul(0.5))))
				.mul(0.3)
				.add(0.8)
		const under = n.y
				.negate()
				.mul(0.5)
				.add(0.5)
				.pow(2)
				.mul(ripple)
				.mul(vec3(0.42, 0.62, 0.7)),
			top = n.y
				.mul(0.8)
				.sub(n.x.mul(0.6))
				.clamp(0, 1)
				.pow(2)
				.mul(vec3(1.5, 1.9, 2.1)),
			wet = n.y.sub(n.x).mul(0.7).clamp(0, 1).pow(14).mul(mask.g.mul(1.6).add(0.12))
		const skin = fur
			.mul(under.add(top).add(0.12))
			.add(vec3(0.7, 0.85, 0.9).mul(wet))
			.mul(mask.b.oneMinus())
			.mul(this.lit)
		// 眼睛不自己發光，是把水面的冷光映回來：窄窄一條，中間一道瞳孔
		const [iris, pupil] = EYES.reduce(
			([a, b], at) => {
				const d = positionLocal
					.sub(vec3(...at))
					.mul(vec3(1, 1.9, 1))
					.toVar()
				return [
					a.max(d.length().smoothstep(0.02, 0.013)),
					b.max(
						d
							.mul(vec3(1, 0.35, 1))
							.length()
							.smoothstep(0.0075, 0.004),
					),
				]
			},
			[float(0), float(0)],
		)
		const eye = mix(vec3(0.5, 0.46, 0.36).mul(1.15), vec3(0.01, 0.01, 0.012), pupil)
		m.colorNode = mix(skin, eye, iris.mul(this.open))
		return m
	}
	/** 暗渠深處：一整片黑，只有正中間一點冷光，走過去的東西才有輪廓。沒有牆角，看不出多深 */
	gloom() {
		const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }),
			d = positionLocal.xy.sub(vec2(0, -0.6)).mul(vec2(0.13, 0.26)).length()
		m.colorNode = mix(vec3(0.036, 0.055, 0.063), vec3(0.001, 0.0015, 0.002), d.smoothstep(0, 1))
		const back = new THREE.Mesh(new THREE.PlaneGeometry(30, 16), m)
		back.rotation.y = -Math.PI / 2
		back.position.set(DRAIN.x + 10, DRAIN.floor + 3, DRAIN.z)
		return back
	}
	/** 從柵縫噴出來的白氣 */
	breath() {
		const m = additive(new THREE.MeshBasicNodeMaterial()),
			at = uv(),
			body = at.sub(0.5).mul(2).length().oneMinus().clamp(0, 1).smoothstep(0, 0.8),
			curl = mx_noise_float(vec3(at.x.mul(3).add(fxTime.mul(0.5)), at.y.mul(3), fxTime.mul(0.3)))
				.mul(0.5)
				.add(0.5),
			a = body.mul(curl).mul(this.puff).mul(0.26)
		m.colorNode = vec4(vec3(0.42, 0.5, 0.53).mul(a), a.mul(0.5))
		const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.6), m)
		mesh.position.set(DRAIN.x - 0.75, DRAIN.floor + 0.75, DRAIN.z)
		mesh.rotation.y = -Math.PI / 2 + 0.5
		mesh.renderOrder = 4
		return mesh
	}
	/** 鼻息吹在水面上，一圈圈推出來；走過去的時候水跟著晃 */
	say(act, gain) {
		super.say(act, gain)
		const push = { breath: 0.5, pass: 0.9, stir: 1.4 }[act]
		if (push) this.kit.tell({ type: 'ripple', at: { x: DRAIN.x - 0.5, z: DRAIN.z }, r: 0.7, push })
	}
	/** 水車停了，水聲沒了，牠就過來看 */
	lures(event) {
		if (event.type !== 'power' || event.id !== 'wheel') return null
		return { key: 'hush', on: !event.on }
	}
	pose(near, walk, breath) {
		const { head, shape } = this
		if (!head) return
		head.visible = near > 0
		// 鼻尖停在柵的後面，臉略偏向街上；一呼一吸只有一點點起伏
		head.position.set(
			DRAIN.x + 1.42 + (1 - near) * 5,
			DRAIN.floor + 0.12 + breath * 0.05 - (1 - near) * 0.5,
			DRAIN.z + 0.05,
		)
		head.rotation.set(0, -Math.PI / 2 + 0.24, 0)
		this.lit.value = near ** 2
		this.open.value = Math.max(0, near * 5 - 4)
		// 吐氣的後半段才有白氣
		this.puff.value = near > 0.6 ? Math.sin(Math.PI * Math.min(1, breath)) ** 2 * near : 0
		shape.visible = walk !== null
		if (walk !== null) {
			// 整隻從南走到北，頭先過
			shape.position.set(
				DRAIN.x + 6,
				DRAIN.floor + 0.7 + Math.sin(walk * 25) * 0.1,
				DRAIN.z + 6 - walk * 28,
			)
			shape.rotation.set(0, Math.PI, 0)
		}
	}
}
