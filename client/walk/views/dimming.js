// 漸暗：風井底下往裡走，燈一盞比一盞少。排隊的矮廳之後就沒有燈了，只剩自己帶著的光。
// 主色是青灰的板岩；橘紅只留在快熄的燈旁邊，盡頭的門裡有一點不屬於自己的暖光。
import * as THREE from 'three/webgpu'
import { attribute, Fn, mix, smoothstep, vec3, vec4 } from 'three/tsl'
import { QUEUE_AT } from '../../../src/rules/arenas/queue.ts'
import { DIMMING_ROOMS as R } from '../../../src/rules/walk/areas/dimming.ts'
import { DimmingRig, matterOf } from '../../gfx/matter/index.js'
import { Bounce } from '../../gfx/matter/bounce.js'
import { HALL_GOODS } from '../../set/queueGoods.js'
import { Dust, Mist } from '../../world/air.js'
import { lampShape } from '../lamps.js'
import { Backs, LanternLeaves, SmallHand, Snuffed } from './dimming/beats.js'
import { ALL_LAMPS, HUNG, LAMPS, OWN, THEIRS } from './dimming/lamps.js'
import { Waiting } from './dimming/waiting.js'
import { bank, lampBounces, TunnelView } from './tunnel.js'

const POWER = 8.5
/** 照不到的地方主光剩多少 */
const LEAK = 0.045
/** 頂板離地多高（樑底），鏡頭不能超過 */
const LIDS = { mouth: 4.3, drift: 2.65, hall: 3.45, gap: 2.45, slope: 2.4, niche: 2.15, door: 3 }
/** 主光從哪個方向來：[x, z, 方向] */
const SUNS = [
	[0, 0, [1.4, 9, 9]],
	[0, -10, [-3.5, 10, -5]],
	[0, -17, [3, 10, -4]],
	[0, -27, [4, 10, -6]],
	[-9.5, -27, [2, 10, -5]],
	[-14.6, -31, [3, 10, 4]],
	[-14.6, -40, [2.5, 10, 4]],
	[-14.6, -50, [1.5, 7, -10]],
]
/** 替主人排隊的東西：從橫坑一路排進矮廳。[名字, x, z, 轉角, 大小] */
const IN_LINE = [
	['boot', -1.62, -9.7, 3.1],
	['boot', -1.4, -9.66, 3.3],
	['bucket', -1.5, -10.6, 0.4],
	['stool', -1.48, -11.6, 0.2],
	['boot', -1.6, -12.5, 3],
	['boot', -1.38, -12.55, 3.2],
	['crate', -1.45, -13.5, 0.1, [0.7, 0.62, 0.7]],
	['cauldron', -1.45, -14.5, 0.7, [0.7, 0.7, 0.7]],
	['stool', -1.44, -15.5, 1.1],
	['boot', -1.58, -16.4, 3.2],
	['boot', -1.36, -16.45, 3],
	['bucket', -1.42, -17.3, 1.6],
	['boot', -1.5, -18.2, 3.3],
	['boot', -1.28, -18.16, 3.05],
	['crate', -1.32, -19.1, -0.1, [0.65, 0.6, 0.65]],
	['stool', -1.1, -20.1, 0.5],
]
const airColor = Fn(([dir]) =>
	mix(vec3(0.0048, 0.0056, 0.0072), vec3(0.015, 0.0185, 0.0245), smoothstep(-0.5, 0.5, dir.y)),
)
const BEAMS = ALL_LAMPS.map((l) => l.beam)
const warm = HUNG.filter((l) => l !== LAMPS.well)

export class DimmingView extends TunnelView {
	static light = new DimmingRig()
	static beats = {
		snuff: new Snuffed(),
		backs: new Backs(),
		small: new SmallHand(),
		lantern: new LanternLeaves(),
	}

	sky = [0x949da8, 0x20242c, 1.55]
	key = {
		color: 0xffffff,
		power: 1,
		at: [3, 11, -5],
		shape: lampShape({ lamps: ALL_LAMPS, power: POWER, leak: LEAK, dark: [0.58, 0.7, 0.92] }),
	}
	fill = { color: 0x949fb0, power: 1.4, at: [5, 10, 13] }
	glow = { color: 0xff9a52, power: 6, reach: 6.2, at: [0, 2, -9] }
	spot = 0xffd9ae
	carry = 4
	haze = [0, 0.024]
	glows = [
		...lampBounces(warm),
		new Bounce({ at: [0, 0.3, 0.2], r: 3.6, tint: [0.62, 0.9, 1.35] }),
		new Bounce({ at: [-13.4, 3.45, -54.6], r: 2.6, tint: [1.2, 0.78, 0.4] }),
	]
	lamps = ALL_LAMPS
	rooms = R
	lids = LIDS
	suns = SUNS
	airs = [
		new Mist({
			banks: [
				...warm.map((l) => bank(l)),
				[0, 0.1, -1.4, 3, 0.8],
				[0, 0.25, -5.6, 2.2, 0.55],
				[0.2, 0.7, -17.8, 2.2, 0.5],
				[0, 0.95, -27, 4.6, 0.5],
				[-11, 0.95, -27, 2.4, 0.45],
				[-14.6, 1.3, -31, 2.4, 0.5],
				[-14.6, 2.25, -37, 2.4, 0.5],
				[-14.6, 2.8, -43, 2.4, 0.5],
				[-14.6, 3.25, -49.5, 3.2, 0.7],
				[-14.6, 3.25, -56, 3, 0.8],
			],
			color: [0.02, 0.0245, 0.033],
			glow: [0.2, 0.135, 0.085],
			beams: BEAMS,
			thick: 0.5,
		}),
		...[
			{ box: [-3, 0, -6, 3, 4.6, 3], count: 260, color: [0.7, 0.86, 1] },
			{ box: [-2.1, 0.2, -20.6, 2.1, 3.6, -5], count: 380 },
			{ box: [-6.4, 0.9, -33.4, 6.4, 4.6, -20.6], count: 520 },
			{ box: [-16.6, 0.9, -39, -6.4, 4.6, -25.1], count: 420 },
			{ box: [-18, 2.4, -60, -11.2, 6.4, -39], count: 460 },
		].map(
			(d) =>
				new Dust({ color: [1, 0.74, 0.46], beams: BEAMS, gain: 2.5, faint: 0.05, size: 0.6, ...d }),
		),
	]

	airColor(dir) {
		return airColor(dir)
	}
	build() {
		this.waiting = new Waiting(this.root, this.party)
		return [this.rocks_(), this.furnish(), this.waiting.load(this.load), this.finds()]
	}
	async rocks_() {
		const seen = attribute('color'),
			seal = matterOf('limeWall').ground(seen)
		// 封牆的縫裡是白的石灰，不是黑的
		seal.colorNode = mix(vec4(0.3, 0.29, 0.26, 1), seal.colorNode, seen.g.smoothstep(0.06, 0.24))
		const roof = matterOf('slateWall').ground(seen)
		await this.hewn('dimming.glb', { floor: 'slateStone', rock: 'slateWall' }, { seal, roof })
	}
	async furnish() {
		const [put, rack] = await Promise.all([this.placer('mess.glb'), this.load('rack.glb')])
		if (!put) return
		for (const [name, x, z, turn, size] of IN_LINE)
			put(name, x, this.area.height({ x, z }), z, turn, { size })
		for (const [name, x, y, z, turn, size] of HALL_GOODS)
			put(name, x + QUEUE_AT.x, y + QUEUE_AT.y, z + QUEUE_AT.z, turn, { size })
		// 風井口：從上面吊下來、還沒有人來搬的
		put('crate', 2.55, 0, -2.75, 0.2)
		put('crate', 2.4, 0, -3.35, -0.3, { size: [0.8, 0.8, 0.8] })
		put('rope', 2.5, 0.5, -2.8, 0.6)
		put('bucket', -2.5, 0, -2.2, 1)
		// 壁龕：有人在這裡陪著坐過
		put('crate', -9, 2.2, -36.85, 0.1, { size: [0.9, 1.1, 0.9] })
		put('stool', -9.25, 2.2, -37.9, 0.7)
		put('stool', -10.4, 2.2, -36.1, 0.2, { size: [0.7, 0.6, 0.7] })
		put('chalkbox', -10.35, 2.52, -36.1, 0.8)
		put('bowl', -9.05, 2.75, -37.1, 0.4)
		// 門口整整齊齊擺著小鞋：大小只有路上那些的一半多一點
		for (let i = 0; i < 9; i++)
			put(
				'boot',
				-12.55 + (i % 2) * 0.13,
				3.2,
				-46.7 - i * 0.24 - (i % 2) * 0.03,
				-1.6 + (i % 3) * 0.12,
				{
					size: [0.6, 0.52, 0.6],
				},
			)
		this.hangLamps(put)
		if (!rack) return
		matterOf('timber').paint(rack.scene)
		const size = new THREE.Box3().setFromObject(rack.scene).getSize(new THREE.Vector3())
		rack.scene.scale.multiplyScalar(1.35 / size.y)
		rack.scene.position.set(3.2, QUEUE_AT.y, -31.6)
		rack.scene.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))
		this.root.add(rack.scene)
	}
	async finds() {
		const { put, charms, mess, flasks } = await this.pickups()
		put('quill', charms, 'blackQuill', [-2.3, 0.06, -3.4], { size: 1.6, turn: [0, 0.6, 0] })
		put('dubbin', mess, 'tankard', [1.5, 0.23, -9], { size: 1.1 })
		put('pitch', flasks, 'oil', [5, 0.92, -31], { size: 0.95 })
		put('spore', mess, 'bowl', [-13.3, 1.24, -30.6], { size: 1.1 })
	}
	/** 門裡那盞燈提到哪裡：貼著右牆，從外面只看得到光 */
	lead(z, bob = 0) {
		THEIRS.move({ x: -12.2, y: 4 + bob, z })
	}
	follow(p, dt) {
		super.follow(p, dt)
		this.gloom(p)
		// 走到燈照不到的地方，自己帶的光才顯出來
		const lit = Math.min(
			1,
			HUNG.reduce((sum, l) => {
				const d = Math.hypot(l.at[0] - p.x, l.at[2] - p.z)
				return sum + (l.lit ?? 1) * l.gain * Math.max(0, 1 - d / l.r)
			}, 0) * 1.7,
		)
		OWN.lit += (1 - 0.75 * lit - OWN.lit) * Math.min(1, dt * 1.6)
		OWN.move({ x: p.x, y: p.y + 0.9, z: p.z })
	}
	/** 走到燈都沒有的地方，連石頭之間反來反去的那一點光也沒有了 */
	gloom(p) {
		const deep = Math.max(0, Math.min(1, (-7 - p.x) / 6)),
			k = 1 - 0.62 * deep,
			{ dome, cold } = this.lights
		dome.intensity = this.sky[2] * k
		cold.intensity = this.fill.power * k
	}
	step(dt, t) {
		super.step(dt, t)
		this.waiting.step(t, dt)
	}
}
