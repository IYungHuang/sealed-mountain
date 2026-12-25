// 吊料道：封牆後面的斜坑、卸貨場、掛滿鉛牌的長坡、火門前的岩台。
// 沒有人點燈，熱從前面來：越往上，石縫越紅。主色是鐵鏽與乾掉的血。
import * as THREE from 'three/webgpu'
import { attribute, Fn, mix, smoothstep, uniform, vec3 } from 'three/tsl'
import { FREIGHT, FREIGHT_AT } from '../../../src/rules/arenas/freight.ts'
import { HAULWAY_ROOMS as R } from '../../../src/rules/walk/areas/haulway.ts'
import { Bounce } from '../../gfx/matter/bounce.js'
import { HeatRig, hotSeams, matterOf } from '../../gfx/matter/index.js'
import { fireOf } from '../../set/freight.js'
import { FREIGHT_GOODS } from '../../set/freightGoods.js'
import { Dust, Mist } from '../../world/air.js'
import { heatAt, warmth } from '../../world/heat.js'
import { fireGate } from '../../world/fireGate.js'
import { flames } from '../../world/world.js'
import { Extras } from '../extras.js'
import { lampShape } from '../lamps.js'
import { FireGate, StillHauling, Tags, Thud } from './haulway/beats.js'
import { Haulers } from './haulway/haulers.js'
import { ALL_LAMPS, GATE, LAMPS, OWN } from './haulway/lamps.js'
import { bank, lampBounces, TunnelView } from './tunnel.js'

const POWER = 9.5
/** 頂板離地多高（樑底），鏡頭不能超過 */
const LIDS = { ramp: 2.6, hall: 3.6, road: 2.6, nook: 3, brink: 4.6 }
const SUNS = [
	[-3.2, 0, [1.6, 9, 7]],
	[-3.2, -8, [2.5, 10, -5]],
	[0, -18.4, [-3.5, 10, -6]],
	[-3.2, -28, [2, 10, -6]],
	[-3.2, -34, [2.4, 10, -5]],
	[2, -33, [3, 10, 3]],
	[-3.2, -48, [1.5, 7, -10]],
]
const RELIC_INK = { flat: 0.34, sat: 0.62, gain: 0.66, brush: 5.5, rim: 0.8 }
/** [節點, x, z, 轉角] */
const RELICS = [
	['council_stele', -4.85, -3.6, Math.PI / 2 - 0.12],
	['lamp_niche', -1.5, -9.9, -Math.PI / 2],
	['lamp_niche', -7.8, -44.5, Math.PI / 2],
]
const DOOR = { x: -3.2, y: -6.4, z: -82, scale: 23 }
/** 直橋：站在門前的人在這裡 */
const POST = [-3.1, 3.6, -62.4]
const BEAMS = ALL_LAMPS.map((l) => l.beam)
const airColor = Fn(([dir]) =>
	mix(vec3(0.0085, 0.005, 0.0044), vec3(0.025, 0.0155, 0.0135), smoothstep(-0.5, 0.5, dir.y)),
)
/** 門縫裡的光多亮；門一沉就漲一下 */
const blaze = uniform(1)

export class HaulwayView extends TunnelView {
	static light = new HeatRig()
	static beats = {
		haulers: new StillHauling(),
		tags: new Tags(),
		thud: new Thud(),
		gate: new FireGate(),
	}

	sky = [0xa0928c, 0x3a2018, 1.6]
	key = {
		color: 0xffffff,
		power: 1,
		at: [3, 11, -5],
		shape: lampShape({ lamps: ALL_LAMPS, power: POWER, leak: 0.055, dark: [0.86, 0.68, 0.62] }),
	}
	fill = { color: 0xa39c9c, power: 1.6, at: [5, 10, 13] }
	glow = { color: 0xff8a40, power: 9, reach: 7, at: [-5.3, 3.2, -14.5] }
	spot = 0xffd8b0
	carry = 2.8
	haze = [0, 0.02]
	glows = [
		...lampBounces([LAMPS.south, LAMPS.north, LAMPS.stub]),
		new Bounce({ at: [-3.2, 0.3, 1.6], r: 3, tint: [0.75, 0.8, 0.9] }),
		new Bounce({ at: [-3.2, 3.3, -40], r: 3.2, tint: [0.9, 0.24, 0.1], face: [0, 0.5, 1] }),
		new Bounce({ at: [-3.2, 3.9, -50], r: 4.4, tint: [1.6, 0.4, 0.15], face: [0, 0.5, 1] }),
		new Bounce({ at: [-3.2, 3.9, -58], r: 4.4, tint: [2.2, 0.6, 0.2], face: [0, 0.5, 1] }),
	]
	lamps = ALL_LAMPS
	rooms = R
	lids = LIDS
	suns = SUNS
	airs = [
		new Mist({
			banks: [
				bank(LAMPS.south),
				bank(LAMPS.north),
				bank(LAMPS.stub),
				[-3.2, 0.25, 1, 2.4, 0.7],
				[-3.2, 1.1, -7, 2.2, 0.5],
				[0, 2.5, -18.4, 4.6, 0.5],
				[-3.2, 3, -28, 2.4, 0.5],
				[-3.2, 3.6, -38, 2.4, 0.6],
				[-3.2, 4.2, -47, 4.2, 0.7],
				[-3.2, 4.3, -55, 3.2, 0.9],
				[-3.2, 4.6, -61, 3.2, 1.3],
			],
			color: [0.032, 0.0205, 0.018],
			glow: [0.28, 0.11, 0.05],
			beams: BEAMS,
			thick: 0.5,
		}),
		...[
			{ box: [-5.2, 0, -12, -1.2, 4.6, 3], count: 260, color: [0.86, 0.8, 0.74] },
			{ box: [-6.8, 2.1, -24.6, 6.8, 5.8, -12.2], count: 620 },
			{ box: [-5.2, 2.2, -42, 4, 6.4, -25], count: 560 },
			// 岩台上飄的已經是火星了
			{ box: [-8, 3.7, -64, 1.6, 8, -42], count: 640, color: [1, 0.42, 0.16], gain: 5 },
		].map(
			(d) =>
				new Dust({ color: [1, 0.62, 0.36], beams: BEAMS, gain: 2.8, faint: 0.05, size: 0.6, ...d }),
		),
	]

	airColor(dir) {
		return airColor(dir)
	}
	build() {
		this.haulers = new Haulers(this.root, this.party)
		// 站在門前的人：背著光，只看得到一個輪廓
		this.keeper = new Extras(
			this.root,
			[
				{
					file: 'boss_herlan.glb',
					tall: 2.6,
					at: POST,
					turn: 0,
					clip: 'Idle',
				},
			],
			{ flat: 0.5, sat: 0.5, gain: 0.5, brush: 5, rim: 1.6 },
		)
		return [
			this.stones(),
			this.furnish(),
			this.relics(),
			this.gate(),
			this.haulers.load(this.load),
			this.keeper.load(this.load),
			this.finds(),
		]
	}
	async stones() {
		const seen = attribute('color'),
			hot = (id, gain) => hotSeams(matterOf(id).ground(seen), seen, heatAt(), gain),
			wood = matterOf('timber').ground(seen),
			ashlar = matterOf('limeWall').ground(seen),
			lead = new THREE.MeshStandardNodeMaterial({
				vertexColors: true,
				roughness: 0.42,
				metalness: 0.55,
			})
		await this.hewn(
			'haulway.glb',
			{ floor: 'rustStone', rock: 'rustWall' },
			{
				floor: hot('rustStone', 1),
				rock: hot('rustWall', 1),
				roof: hot('rustWall', 0.8),
				felled: matterOf('rustWall').ground(seen),
				seal: ashlar,
				dock: matterOf('rustWall').ground(seen),
				track: wood,
				iron: wood,
				tags: lead,
			},
		)
		this.rubble = this.root.getObjectByName('felled')
		if (this.rubble) this.rubble.visible = !!this.won
		for (const n of ['dock', 'track_hall']) {
			const m = this.root.getObjectByName(n)
			if (m) m.castShadow = true
		}
	}
	/** 打過了：石衛散成石塊，不再站在那裡 */
	cleared() {
		this.won = true
		this.haulers.hide()
		if (this.rubble) this.rubble.visible = true
	}
	async furnish() {
		const [put, cart] = await Promise.all([this.placer('mess.glb'), this.load('cart.glb')])
		if (!put) return
		const { x: X, y: Y, z: Z } = FREIGHT_AT
		for (const [name, x, y, z, turn, size] of FREIGHT_GOODS)
			put(name, x + X, y + Y, z + Z, turn, { size })
		// 斜坑口：拆牆的人留下的
		put('bucket', -4.75, 0.02, -0.5, 0.6)
		put('rope', -4.8, 0.25, -2.1, 1.2)
		// 吊料道：一家一堆，繩子綁好了，牆上是那一家孩子的身高
		const Q = 2.8
		put('crate', 0.55, Q, -35.15, 0.06, { size: [0.95, 1, 0.95] })
		put('crate', 0.62, Q + 0.5, -35.17, -0.2, { size: [0.7, 0.7, 0.7] })
		put('boot', 0.5, Q + 0.86, -35.1, 0.4, { size: [0.6, 0.52, 0.6] })
		put('boot', 0.64, Q + 0.86, -35.12, 0.2, { size: [0.6, 0.52, 0.6] })
		put('crate', 1.75, Q, -35.15, -0.05, { size: [1, 1.06, 0.95] })
		put('candle', 1.75, Q + 0.53, -34.95, 0.3)
		put('kettle', 1.5, Q + 0.53, -35.2, 1.1)
		put('rope', 1.2, Q, -34.95, 0.5, { size: [0.8, 1, 0.8] })
		put('cauldron', 2.55, Q, -35.15, 0.3, { size: [0.8, 0.8, 0.8] })
		put('crate', 3.7, Q, -31.1, 0.3)
		put('bucket', 3.05, Q, -30.9, 1.4)
		put('chalkbox', 0.95, Q + 0.47, -33.35, 0.2)
		// 死掉的燈：掛得好好的，沒有油
		for (const [x, z] of [
			[-4.9, -6.6],
			[-1.5, -11.2],
			[-1.45, -27.4],
			[-1.45, -38],
		])
			put('lamp', x, this.area.height({ x: -3.2, z }) + 2.1, z, x)
		this.hangLamps(put)
		this.root.add(flames(fireOf(FREIGHT.flames, FREIGHT_AT)))
		if (!cart) return
		matterOf('timber').paint(cart.scene)
		const park = (x, y, z, turn = 0) => {
			const m = cart.scene.clone()
			m.position.set(x, y, z)
			m.rotation.y = turn
			m.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))
			this.root.add(m)
		}
		park(-3.2, Y, 2.6 + Z)
		park(1.8, Y, -2.8 + Z)
		// 推到門前，就沒有人再推了
		park(-3.2, 3.6, -47.5)
	}
	/** 議會留下的：封牆背面的石碑、一路上沒有人再點的石燈龕。與砌死坑道同一批模型 */
	async relics() {
		const put = await this.placer('sealed_relics.glb', RELIC_INK)
		if (!put) return
		for (const [node, x, z, turn] of RELICS)
			put('prop_' + node, x, this.area.height({ x, z }) - 0.03, z, turn, {
				size: [0.95, 0.95, 0.95],
			})
	}
	/** 火門：坑道盡頭外面，隔著一段空的 */
	async gate() {
		const door = await fireGate(this.load, { ...DOOR, blaze })
		if (door) this.root.add(door)
	}
	async finds() {
		const { put, items } = await this.pickups()
		put('mortar', items, 'mortar', [-1.9, this.area.height({ x: -1.9, z: -2.6 }) + 0.05, -2.6])
		put('frostSalt', items, 'frostSalt', [6.2, 2.05, -23.6])
		put('warmth', items, 'warmth', [3.2, 2.85, -31.1])
		put('shade', items, 'shade', [-7.2, 3.65, -49])
	}
	/** 門裡沉了一下：0 平常、1 最亮 */
	swell(k) {
		GATE.lit = 1 + 0.8 * k
		LAMPS.brink.lit = 1 + 0.6 * k
		LAMPS.road.lit = 1 + 0.6 * k
		blaze.value = 1 + 1.3 * k
	}
	follow(p, dt) {
		super.follow(p, dt)
		// 越往上越亮，自己帶的光就不必那麼亮
		const lit = 1 - 0.7 * warmth(p.z)
		OWN.lit = (OWN.lit ?? lit) + (lit - (OWN.lit ?? lit)) * Math.min(1, dt * 1.6)
		OWN.move({ x: p.x, y: p.y + 0.9, z: p.z })
	}
	step(dt, t) {
		super.step(dt, t)
		this.haulers.step(t, dt)
		this.keeper.step(t, dt)
	}
}
