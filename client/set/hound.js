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
import { cloud } from '../gfx/cloud.js'
import { fxTime } from '../gfx/fx.js'
import { additive } from '../world/world.js'
import { Lurker } from './lurker.js'
import { DRAIN } from './millrace.js'

const MODEL = 'hound_head.glb'
/** 牠有多大：模型一單位是幾公尺。頭連耳朵八公尺，比水車高；身長五十公尺，暗渠口裝不下 */
const SIZE = 16
/** 兩隻眼睛在模型裡的位置，與半徑（模型單位） */
const EYES = [
	[-0.085, 0.242, 0.037],
	[0.085, 0.242, 0.037],
]
const IRIS = 0.021

export class DrainHound extends Lurker {
	id = 'drainhound'
	voice = 'hound'
	pan = 0.55
	lungs = 11
	every = [38, 80]
	crossing = 13
	approach = 7
	retreat = 9
	stride = 2.1
	weight = 0.34
	from = () => ({ x: DRAIN.x - 2, z: DRAIN.z })
	/** 瞳孔往哪邊看（模型單位） */
	gaze = uniform(new THREE.Vector2())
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
			// 這麼大的臉，毛孔與短毛都看得到：法線跟著細紋起伏
			grain = vec3(
				cloud(positionLocal.zy.mul(260)),
				cloud(positionLocal.xz.mul(vec2(260, 90))),
				cloud(positionLocal.xy.mul(260)),
			),
			n = normalWorld.add(grain.mul(0.3)).normalize(),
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
		// 眼睛不自己發光，是把水面的冷光映回來。眼皮從上下闔起來；瞳孔跟著人走
		const wide = this.open.max(0.001)
		let ball = float(0),
			slit = float(0),
			rim = float(0)
		for (const at of EYES) {
			const d = positionLocal.sub(vec3(...at)),
				lid = vec2(d.x, d.y.mul(1.7).div(wide)).length(),
				pupil = d.xy.sub(this.gaze)
			ball = ball.max(lid.smoothstep(IRIS, IRIS * 0.82).mul(d.z.abs().lessThan(0.05).select(1, 0)))
			rim = rim.max(lid.smoothstep(IRIS * 1.7, IRIS))
			slit = slit.max(
				pupil
					.mul(vec2(1, 0.42))
					.length()
					.smoothstep(IRIS * 0.3, IRIS * 0.2),
			)
		}
		const veins = cloud(positionLocal.xy.mul(420)).mul(0.5).add(0.5),
			gleam = cloud(positionLocal.xy.mul(90).add(fxTime.mul(0.15))).smoothstep(0.35, 0.8),
			eye = mix(
				vec3(0.44, 0.39, 0.29).mul(veins.mul(0.5).add(0.55)),
				vec3(0.006, 0.006, 0.008),
				slit,
			).add(gleam.mul(0.22))
		const seen = this.open.smoothstep(0.02, 0.2)
		m.colorNode = mix(
			skin.mul(rim.mul(seen).mul(0.75).oneMinus()),
			eye.mul(this.lit),
			ball.mul(seen),
		)
		return m
	}
	/** 暗渠深處：一整片黑，只有正中間一點冷光，走過去的東西才有輪廓。沒有牆角，看不出多深 */
	gloom() {
		const m = new THREE.MeshBasicNodeMaterial({ side: THREE.DoubleSide }),
			d = positionLocal.xy.sub(vec2(0, -0.6)).mul(vec2(0.07, 0.13)).length()
		m.colorNode = mix(vec3(0.085, 0.13, 0.15), vec3(0.001, 0.0015, 0.002), d.smoothstep(0, 1))
		const back = new THREE.Mesh(new THREE.PlaneGeometry(110, 24), m)
		back.rotation.y = -Math.PI / 2
		back.position.set(DRAIN.x + 26, DRAIN.floor + 1, DRAIN.z)
		// 裡頭一樣有水、有頂，看進去才是一條很深的渠
		const slab = (y, color) => {
			const it = new THREE.Mesh(
				new THREE.PlaneGeometry(27, 90),
				new THREE.MeshBasicNodeMaterial({ color, side: THREE.DoubleSide }),
			)
			it.rotation.x = -Math.PI / 2
			it.position.set(DRAIN.x + 13.6, y, DRAIN.z)
			return it
		}
		const cave = new THREE.Group()
		cave.add(back, slab(DRAIN.floor - 0.02, 0x101a1e), slab(DRAIN.floor + 9.5, 0x010202))
		return cave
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
		const mesh = new THREE.Mesh(new THREE.PlaneGeometry(6.4, 2.6), m)
		mesh.position.set(DRAIN.x - 0.9, DRAIN.floor + 1.1, DRAIN.z)
		mesh.rotation.y = -Math.PI / 2 + 0.5
		mesh.renderOrder = 4
		return mesh
	}
	/** 鼻息吹在水面上，一圈圈推出來；走過去的時候水跟著晃 */
	say(act, gain) {
		super.say(act, gain)
		const push = { breath: 1.1, stir: 1.6 }[act]
		if (push) this.kit.tell({ type: 'ripple', at: { x: DRAIN.x - 0.7, z: DRAIN.z }, r: 1.5, push })
	}
	/** 水車停了，水聲沒了，牠就過來看 */
	lures(event) {
		if (event.type !== 'power' || event.id !== 'wheel') return null
		return { key: 'hush', on: !event.on }
	}
	/** 偶爾慢慢眨一次 */
	blink() {
		const t = (this.air * this.lungs) % this.lungs
		return t < 0.7 ? Math.abs(t / 0.35 - 1) : 1
	}
	step(dv, scene) {
		const me = scene?.heroes?.[scene.me]
		if (me) {
			// 眼睛在鐵柵後面三公尺；人往哪走，瞳孔慢慢跟過去
			const to = Math.atan2(me.z - DRAIN.z, DRAIN.x + 3 - me.x),
				k = 1 - Math.exp(-dv * 0.002)
			this.gaze.value.x += (Math.max(-0.9, Math.min(0.9, to)) * 0.008 - this.gaze.value.x) * k
			this.gaze.value.y += (((me.y ?? 0) > 1 ? 0.004 : 0) - this.gaze.value.y) * k
		}
		super.step(dv, scene)
	}
	pose(near, walk, breath) {
		const { head, shape } = this
		if (!head) return
		head.visible = near > 0
		// 下巴沉在水裡，鼻子貼著水面，眼睛正好在街面的高度；從很深的地方慢慢過來
		head.position.set(
			DRAIN.x + 3.9 + (1 - near) * 16,
			DRAIN.floor - 2.3 + breath * 0.14 - (1 - near) * 1.4,
			DRAIN.z + 0.3,
		)
		head.rotation.set(0, -Math.PI / 2 + 0.1, 0)
		this.lit.value = near ** 2
		this.open.value = Math.max(0, near * 6 - 5) * this.blink()
		// 吐氣的後半段才有白氣
		this.puff.value = near > 0.6 ? Math.sin(Math.PI * Math.min(1, breath)) ** 2 * near : 0
		shape.visible = walk !== null
		if (walk !== null) {
			// 整隻從南走到北，頭先過，身體把洞口的光整個擋掉
			const sway = Math.abs(Math.sin(walk * Math.PI * 6)) * 0.35
			shape.position.set(DRAIN.x + 13, DRAIN.floor - 1.5 + sway, DRAIN.z + 12 - walk * 78)
			shape.rotation.set(0, Math.PI, 0)
		}
	}
}
