// 門後：山門在背後合上，沿著坑木往上走到礦工的飯廳，再上石階到第 6 層。
// 主色是油燈的赭黃；門口還留著外面的冷藍，石階盡頭已經透進礦工住處的灰綠。
import * as THREE from 'three/webgpu'
import {
	attribute,
	cameraPosition,
	Fn,
	mix,
	positionWorld,
	smoothstep,
	uv,
	vec3,
	vec4,
} from 'three/tsl'
import { PASSAGE_ROOMS as R } from '../../../src/rules/walk/areas/passage.ts'
import { cloud } from '../../gfx/cloud.js'
import { inkModel } from '../../gfx/ink.js'
import { skyShade } from '../../gfx/matter/skyShade.js'
import { DragonWing } from '../../set/dragon.js'
import { Bounce } from '../../gfx/matter/bounce.js'
import { matterOf, PassageRig } from '../../gfx/matter/index.js'
import { Dust, Mist } from '../../world/air.js'
import { bank, lampBounces, TunnelView } from './tunnel.js'
import { lampShape } from '../lamps.js'
import { GateShuts, Knocks, LampsPass } from './passage/beats.js'
import { GateGap, LIT_LAMPS } from './passage/lamps.js'
import { PassersBy } from './passage/walkers.js'

const POWER = 8.5
/** 照不到的地方主光剩多少 */
const LEAK = 0.05
/** 山門：在 z=3，門板往外開 */
const GATE = { z: 3.15, half: 2.5, open: 1.12 }
/** 頂板離地多高（樑底），鏡頭不能超過；沒列的是挑高的石室 */
const LIDS = {
	drift: 2.75,
	fork: 2.85,
	spur: 2.35,
	pocket: 2.6,
	bend: 2.7,
	mess: 4,
	stairs: 2.95,
	landing: 3.5,
}
/** 主光從哪個方向來，走到哪一段附近就偏向哪一個：[x, z, 方向] */
const SUNS = [
	[0, -2, [1.2, 6, 11]],
	[0, -14, [-3.5, 10, -5]],
	[0, -22, [3.5, 10, -4]],
	[9, -27, [4, 7, -4]],
	[-5, -26.7, [2, 10, -5]],
	[-13.8, -27, [3, 11, -5]],
	[-14.8, -37, [4, 10, -5]],
	[-14.8, -45, [1.5, 7, -10]],
]
/** 掛名牌的鉤子：一排排全是空的 */
const HOOKS = { ys: [0.95, 1.45, 1.95], z0: -4.55, step: 0.31, count: 13 }

const airColor = Fn(([dir]) =>
	mix(vec3(0.007, 0.0065, 0.006), vec3(0.024, 0.02, 0.016), smoothstep(-0.5, 0.5, dir.y)),
)
const gate = new GateGap({ z: GATE.z, half: 2.3, reach: 13 })
/** 門還開著的時候，外頭有東西低低飛過去，照進門的光整個斷掉一下；門關上就只剩隔著石頭的聲音 */
class PastGate extends DragonWing {
	due = 3.5
	every = [16, 30]
	crossing = 6.5
	path = [
		[36, 2],
		[-36, -6],
	]
	sun = [0, 1, 0]
	stroll() {
		if (gate.gap.value > 0.3) super.stroll()
		else this.say('call', 0.5)
	}
}
const BEAMS = LIT_LAMPS.map((l) => l.beam)

export class PassageView extends TunnelView {
	static light = new PassageRig()
	static beats = { shut: new GateShuts(), knock: new Knocks(), above: new LampsPass() }

	sky = [0xa09a92, 0x3a2f24, 1.75]
	key = {
		color: 0xffffff,
		power: 1,
		at: [3, 11, -5],
		shape: lampShape({ lamps: LIT_LAMPS, gaps: [gate], power: POWER, leak: LEAK }),
	}
	fill = { color: 0x9fa6b8, power: 1.5, at: [5, 10, 13] }
	glow = { color: 0xffb878, power: 6.5, reach: 6.5, at: [0, 2, -9] }
	spot = 0xffd9ae
	carry = 3.2
	haze = [0, 0.02]
	glows = [
		...lampBounces(LIT_LAMPS),
		new Bounce({ at: [0, 0.2, -1.5], r: 3, tint: [0.7, 0.95, 1.35] }),
		// 坑道裡的燈反到門板上：看得出上面的抓痕
		new Bounce({ at: [0, 0.9, -1.2], r: 3.4, tint: [2.6, 2.1, 1.5], face: [0, 0.25, 1] }),
	]
	lamps = LIT_LAMPS
	rooms = R
	lids = LIDS
	suns = SUNS
	airs = [
		new Mist({
			banks: [
				...LIT_LAMPS.map((l) => bank(l)),
				[0, 0.6, -16.5, 2.2, 0.45],
				[1, 1.5, -26.7, 2.2, 0.5],
				[6, 1, -26.7, 2.4, 0.5],
				[10.5, 0.85, -27.5, 2, 0.45],
				[-16, 2.15, -30.5, 2.8, 0.55],
				[-11, 2.15, -24.5, 2.8, 0.55],
				[-14.8, 5.05, -44, 2.6, 0.7],
				[-14.8, 5.05, -48.5, 3.2, 1.3],
				[-14.8, 5.05, -53, 4.4, 2],
			],
			color: [0.034, 0.029, 0.023],
			glow: [0.2, 0.145, 0.085],
			beams: BEAMS,
			thick: 0.5,
		}),
		// 門口的霧只被門縫照亮
		new Mist({
			banks: [
				[-1.6, 0.05, 0.4, 3, 0.8],
				[1.4, 0.05, -2.6, 3, 0.7],
				[0, 0.1, -5.6, 2.8, 0.8],
				[0, 0.2, -8.6, 2.2, 0.7],
			],
			color: [0.018, 0.022, 0.028],
			glow: [0.13, 0.19, 0.28],
			beams: [gate],
			thick: 0.5,
		}),
		...[
			{ box: [-4, 0, -9, 4, 5, 3], count: 320, beams: [gate], color: [0.7, 0.85, 1] },
			{ box: [-2.2, 0.2, -28.8, 2.2, 4.2, -8], count: 380 },
			{ box: [-19, 2.1, -33, -2.2, 6, -21.6], count: 620 },
			{ box: [2.2, 0.8, -30.4, 12.4, 3.4, -24.6], count: 160 },
			{ box: [-17.6, 3, -50, -12, 8.6, -33], count: 320, color: [0.86, 0.86, 0.62] },
		].map(
			(d) =>
				new Dust({
					color: [1, 0.76, 0.46],
					beams: BEAMS,
					gain: 2.6,
					faint: 0.05,
					size: 0.62,
					...d,
				}),
		),
	]
	gapNow = 1
	lurkers = [new PastGate()]

	airColor(dir) {
		return airColor(dir)
	}
	build() {
		gate.gap.value = 1
		this.walkers = new PassersBy(this.root, 5)
		this.outside()
		return [
			this.rocks_(),
			this.door(),
			this.hooks(),
			this.furnish(),
			this.walkers.load(this.load),
			this.finds(),
		]
	}
	async rocks_() {
		const seen = attribute('color')
		// 封門的石塊：縫裡是白的石灰，不是黑的
		const seal = matterOf('limeWall').ground(seen)
		seal.colorNode = mix(vec4(0.36, 0.33, 0.27, 1), seal.colorNode, seen.g.smoothstep(0.06, 0.24))
		await this.hewn('passage.glb', { floor: 'ochreStone', rock: 'ochreWall' }, { seal })
	}
	/** 門外：一片被雪雲蓋住的天光，只從門縫看得到 */
	outside() {
		const m = new THREE.MeshBasicNodeMaterial({ fog: false })
		const p = uv()
		m.colorNode = mix(vec3(0.16, 0.22, 0.32), vec3(0.62, 0.78, 1), p.y.smoothstep(0, 0.7)).mul(
			cloud(p.mul(5)).mul(0.5).add(0.75).mul(skyShade.over(positionWorld)),
		)
		const sky = new THREE.Mesh(new THREE.PlaneGeometry(16, 12), m)
		sky.position.set(0, 4.4, 11)
		sky.rotation.y = Math.PI
		this.root.add(sky)
	}
	async door() {
		const res = await this.load('gate_leaves.glb')
		if (!res) return
		inkModel(res.scene, {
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
		const turn = new THREE.Group()
		turn.position.z = GATE.z
		turn.rotation.y = Math.PI
		turn.add(res.scene)
		res.scene.traverse((o) => o.isMesh && (o.receiveShadow = true))
		const marks = new THREE.MeshStandardNodeMaterial({
			roughness: 0.95,
			polygonOffset: true,
			polygonOffsetFactor: -2,
			side: THREE.DoubleSide,
		})
		// 刮開的木頭比門板新：暗處也看得到一道道淺色
		const bared = attribute('color').rgb
		marks.colorNode = bared.mul(2)
		marks.emissiveNode = bared.mul(0.42)
		this.leaves = ['L', 'R'].map((s) => {
			const leaf = res.scene.getObjectByName('leaf' + s),
				scratch = res.scene.getObjectByName('scratch' + s)
			scratch.material = marks
			// 抓痕刻在門板上，跟著門一起轉
			leaf.attach(scratch)
			return leaf
		})
		this.root.add(turn)
		this.setGate(this.gapNow)
	}
	/** 門開多大：1 全開、0 關上 */
	setGate(k) {
		this.gapNow = k
		gate.gap.value = k
		this.leaves?.forEach((leaf, i) => (leaf.rotation.y = (i ? -1 : 1) * k * GATE.open))
	}
	async hooks() {
		const res = await this.load('hook.glb')
		if (!res) return
		matterOf('chain').paint(res.scene)
		let src = null
		res.scene.traverse((o) => o.isMesh && (src = o))
		const { ys, z0, step, count } = HOOKS,
			all = new THREE.InstancedMesh(src.geometry, src.material, ys.length * count * 2),
			o = new THREE.Object3D()
		let i = 0
		for (const s of [-1, 1])
			for (const y of ys)
				for (let k = 0; k < count; k++) {
					o.position.set(s * 3.58, y + 0.03, z0 + k * step + ((k * 7) % 3) * 0.015)
					o.rotation.set(0, -s * (Math.PI / 2) + ((k * 5) % 7) * 0.05 - 0.15, 0)
					o.updateMatrix()
					all.setMatrixAt(i++, o.matrix)
				}
		all.frustumCulled = false
		this.root.add(all)
	}
	/** 飯廳：吃到一半就起身走了；工作檯上擺著等人修的燈 */
	async furnish() {
		const put = await this.placer('mess.glb')
		if (!put) return
		const mess = 2.1,
			top = mess + 0.92
		for (const x of [-14.38, -12.02]) {
			put('table', x, mess, -27.6, x > -13 ? Math.PI : 0, { size: [1, 0.95, 1] })
			put('bench', x, mess, -28.42, 0, { size: [1, 0.68, 0.55] })
		}
		put('bench', -14.38, mess, -26.78, 0, { size: [1, 0.68, 0.55] })
		// 這一張被推開、翻倒了
		put('bench', -11.8, mess + 0.2, -26.3, 0.5, { size: [1, 0.68, 0.55], roll: 0 }).rotation.x =
			Math.PI / 2
		const seats = [
			[-15.1, -27.95, 0.2],
			[-14.1, -27.25, 1.1],
			[-13.5, -28, 2.3],
			[-12.4, -27.3, 0.7],
			[-11.6, -27.9, 1.9],
		]
		seats.forEach(([x, z, a], i) => {
			this.jitters.push(put('bowl', x, top, z, a))
			const tipped = i === 3,
				mug = put('tankard', x + 0.27, top + (tipped ? 0.06 : 0), z + 0.06, a * 2, {
					roll: tipped ? Math.PI / 2 : 0,
				})
			this.jitters.push(mug)
			if (i % 2) put('bread', x - 0.3, top, z + 0.1, a)
		})
		// 給門後面的人留的
		this.jitters.push(put('bowl', -18.2, mess + 0.02, -27.75, 0.4))
		put('kettle', -13, top, -27.65, 0.6)
		put('cauldron', -18.05, mess + 0.5, -23.6, 0.3)
		put('bucket', -16.8, mess, -22.4, 1)
		put('bucket', -9.3, mess, -30.9, 0.2)
		put('crate', -9.35, mess, -23.0, 0.2)
		put('crate', -9.3, mess + 0.5, -23.02, -0.3, { size: [0.8, 0.8, 0.8] })
		put('crate', -17.9, mess, -32.3, 0.5)
		put('rope', -17.9, mess + 0.5, -32.3, 0)
		put('stool', -10.9, mess, -31.55, 0.4)
		put('workbench', -10.5, mess, -32.5, 0, { size: [1, 0.52, 0.8] })
		for (let i = 0; i < 7; i++)
			put('boot', -16.7 + i * 0.7 + (i % 2) * 0.12, mess, -22.05, Math.PI + (i % 3) * 0.2)
		// 小洞：有人在這裡坐過，畫到一半
		put('crate', 11.75, 0.8, -27.6, 0.35, { size: [0.9, 1.1, 0.9] })
		put('chalkbox', 11.55, 1.36, -27.4, 0.8)
		put('stool', 10.8, 0.8, -28.9, 1)
		put('rope', 9.3, 0.8, -25.4, 0.7)
		put('bucket', -1.75, 0.98, -18.6, 0.6)
		put('crate', 1.72, 0.75, -15.7, 0.1, { size: [0.85, 0.7, 0.8] })
		this.hangLamps(put)
		// 還沒修好的三盞，沒有火
		put('lamp', -10.35, mess + 1.01, -32.6, 1)
		put('lamp', -10.75, mess + 1.01, -32.45, 2.2)
		put('lamp', -11.1, mess + 1.01, -32.62, 0.3)
	}
	/** 撿得到的東西 */
	async finds() {
		const { put, charms, mess, flasks } = await this.pickups()
		put('salve', flasks, 'wood', [1.62, 1.3, -15.6], { size: 0.9 })
		put('chalk', charms, 'chalkStub', [11.62, 1.4, -27.62], {
			size: 1.7,
			turn: [Math.PI / 2, 0, 0.9],
		})
		put('lime', mess, 'bowl', [10.2, 0.8, -29.5], { size: 1.3 })
		put('tea', mess, 'kettle', [-16.95, 2.1, -24.9], { size: 1 })
		put('crust', mess, 'bread', [-9.35, 3, -23], { size: 1 })
	}
	/** 牆後敲了一下：燈盪、碗跳 */
	knock(k) {
		for (const s of this.swings) s.kick({ x: -19, z: -28.2 }, 0.9 * k)
		this.hop = k
	}
}
