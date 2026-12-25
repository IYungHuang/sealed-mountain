// 煙道：剛關上的火門、襯著鐵板的斜坑、第一處營火、豎井的棧道。
// 背後的紅一路退掉，冷下來的鐵藍裡只有一堆火；走出門洞，才看見這座塔是空心的。
import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, positionWorld, uniform, vec3 } from 'three/tsl'
import { WELL_AT, WELL_ARENA, WELL_STRINGS } from '../../../src/rules/arenas/well.ts'
import { FLUE_IRON, FLUE_ROOMS as R } from '../../../src/rules/walk/areas/flue.ts'
import { Bounce } from '../../gfx/matter/bounce.js'
import {
	blendLight,
	FlueRig,
	hotSeams,
	LampRig,
	matterOf,
	WellRig,
} from '../../gfx/matter/index.js'
import { Room } from '../../set/borrowed.js'
import { TautLine } from '../../set/tautLine.js'
import { WELL_MODEL, wrought } from '../../set/well.js'
import ENDS from '../../set/wellStrings.json'
import { Dust, Mist, Shaft as Rays } from '../../world/air.js'
import { fireGate } from '../../world/fireGate.js'
import { gleam, wellAir } from '../../world/well.js'
import { flames } from '../../world/world.js'
import { lampShape } from '../lamps.js'
import { Barred, Brass, Humming, Roped, Shaft } from './flue/beats.js'
import { ALL_LAMPS, BEAMS, FIRE_AT, GOLD, LAMPS, OWN, WELL_BASE } from './flue/lamps.js'
import { bank, lampBounces, TunnelView } from './tunnel.js'

const POWER = 10
/** 頂板離地多高（最低的地方），鏡頭不能超過；豎井裡沒有頂 */
const LIDS = { sill: 6.4, climb: 2.8, bend: 2.9, camp: 3.9, arch: 2.8 }
const SUNS = [
	[0, 0, [1.4, 6, 9]],
	[0, -12, [1.2, 9, 8]],
	[3, -18.7, [7, 9, 2]],
	[11.5, -20.5, [-6.5, 8, 2.6]],
	[6, -26.5, [8, 9, -9]],
	[0, -31, [10, 8, -6]],
]
const [WX, WY, WZ] = WELL_BASE
const inWell = (x, y, z, ...more) => [x + WX, y + WY, z + WZ, ...more]
const WELL = new Room(WELL_MODEL, WELL_AT)
const PROP_INK = { flat: 0.34, sat: 0.8, gain: 1, brush: 5.5, rim: 0.8 }
/** 行囊：[x, z, 轉角]；繩子照這個位置穿，見 tools/world/build_flue.py 的 PACKS */
const PACKS = [
	[15.25, -21.6, -1.5],
	[15.2, -20.45, -1.9],
	[13.75, -17.75, 2.9],
]
/** 門縫裡的光多亮；閂上之後暗下去 */
const blaze = uniform(1)

/** 往前走了幾公尺，輪廓光換成誰的 */
const LIGHTS = [
	[13, new FlueRig()],
	[18, new LampRig()],
	[23.6, new LampRig()],
	[25.6, new WellRig()],
]

export class FlueView extends TunnelView {
	static light = new FlueRig()
	static beats = {
		barred: new Barred(),
		brass: new Brass(),
		roped: new Roped(),
		shaft: new Shaft(),
		string: new Humming(),
	}

	sky = [0x8fa4bc, 0x2a2420, 1.5]
	key = {
		color: 0xffffff,
		power: 1,
		at: [3, 11, -5],
		shape: lampShape({
			lamps: ALL_LAMPS,
			gaps: BEAMS.map((b) => ({ at: (p) => b.at(p), tint: GOLD, share: 1.2 })),
			power: POWER,
			leak: 0.06,
			dark: [0.6, 0.76, 0.95],
		}),
	}
	fill = { color: 0x9db4cc, power: 1.35, at: [-6, 10, 12] }
	glow = { color: 0xff9a48, power: 9, reach: 8, at: [FIRE_AT[0], FIRE_AT[1] + 1, FIRE_AT[2]] }
	spot = 0xe8e0d8
	carry = 2.8
	haze = [0, 0.018]
	glows = [
		...lampBounces([LAMPS.fire]),
		// 火光打在三面牆上
		new Bounce({ at: [15.7, 5.3, -20.9], r: 3.4, tint: [2.2, 0.98, 0.34], face: [-1, 0.1, 0] }),
		new Bounce({ at: [13.6, 5, -24.2], r: 3, tint: [1.7, 0.76, 0.27], face: [0, 0.1, 1] }),
		new Bounce({ at: [11.5, 5, -17.2], r: 3.4, tint: [1.7, 0.76, 0.27], face: [0, 0.1, -1] }),
		new Bounce({ at: [0, 0.4, 1.2], r: 4, tint: [1.4, 0.36, 0.14], face: [0, 0.5, -1] }),
		new Bounce({ at: [0, 1.2, -9], r: 3, tint: [0.3, 0.36, 0.44] }),
		new Bounce({ at: [11.3, 4.3, -24.8], r: 2.6, tint: [1.2, 0.8, 0.36] }),
		new Bounce({ at: inWell(-1.6, 0.9, 9.6), r: 3, tint: [1.3, 0.88, 0.4] }),
		new Bounce({ at: inWell(0, 0.9, -0.6), r: 3.2, tint: [1.5, 1.02, 0.46] }),
	]
	lamps = ALL_LAMPS
	rooms = R
	lids = LIDS
	suns = SUNS
	airs = [
		new Mist({
			banks: [
				bank(LAMPS.door, 0.1, 4, 0.8),
				[0, 1.6, -11, 2, 0.5],
				[0, 3, -16, 2, 0.5],
				[4, 3.9, -18.7, 2.6, 0.5],
				[FIRE_AT[0], FIRE_AT[1] + 2.9, FIRE_AT[2], 3, 0.7],
				inWell(-3.2, -3.4, -0.3, 3.2, 1.1),
				inWell(3, -3.6, -0.3, 3, 1.1),
				inWell(0, -6.2, 0, 7, 2.2),
				inWell(6, 5.6, -3, 3.6, 2.4),
				inWell(0, 6.4, -7.6, 6, 2.6),
				inWell(2, 13.5, -5, 7, 3.4),
			],
			color: [0.02, 0.029, 0.04],
			glow: [0.26, 0.165, 0.07],
			beams: [...BEAMS, LAMPS.door.beam, LAMPS.fire.beam],
			thick: 0.5,
		}),
		...[
			{ box: [-4.4, 0, -7, 4.4, 6, 3], count: 320, color: [1, 0.44, 0.18], gain: 3.4 },
			{ box: [-1.6, 0.3, -20.2, 7.4, 6.4, -7.4], count: 320, color: [0.8, 0.86, 0.95] },
			{ box: [7.7, 4, -24.2, 15.7, 8.2, -17.2], count: 420, color: [1, 0.62, 0.3] },
			{
				box: [...inWell(-7.4, -1, -9), ...inWell(8.4, 8, 10.6)],
				count: 900,
				color: [1, 0.72, 0.34],
				gain: 3.8,
			},
		].map(
			(d) =>
				new Dust({
					beams: [...BEAMS, LAMPS.door.beam, LAMPS.fire.beam, OWN.beam],
					gain: 2.6,
					faint: 0.05,
					size: 0.7,
					...d,
				}),
		),
		new Rays({ beams: BEAMS, color: [0.13, 0.088, 0.036], tall: 9 }),
	]
	lines = {}

	airColor(dir) {
		return wellAir(dir)
	}
	build() {
		this.root.add(gleam(WELL_BASE))
		return [this.stones(), this.gate(), this.furnish(), this.well(), this.finds()]
	}
	async stones() {
		const seen = attribute('color'),
			// 只有貼著門的石頭還是燙的
			heat = positionWorld.z.smoothstep(-11, 3.4).pow(1.6).mul(0.85),
			burnt = (id) => hotSeams(matterOf(id).ground(seen), seen, heat, 1),
			metal = wrought('wrought')
		await this.hewn('flue.glb', { floor: 'wellStone', rock: 'wellWall' }, { metal })
		const floor = burnt('sootStone'),
			rock = burnt('sootWall')
		for (const room of ['sill', 'climb'])
			for (const [part, material] of [
				['floor_', floor],
				['rock_', rock],
			]) {
				const m = this.root.getObjectByName(part + room)
				if (m) m.material = material
			}
		for (const m of this.root.children) if (m.name.startsWith('metal_')) m.castShadow = true
	}
	/** 剛走出來的那道門，跟吊料道盡頭看到的是同一扇，從背面看 */
	async gate() {
		const door = await fireGate(this.load, { x: 0, y: -6.4, z: 3.9, scale: 23, blaze })
		if (!door) return
		door.rotation.y = Math.PI
		this.root.add(door)
	}
	/** k：閂上了多少；jolt：撞上的那一下 */
	bar(k, jolt = 0) {
		blaze.value = 1 - 0.88 * k + jolt * 0.9
		LAMPS.door.lit = 1 - 0.65 * k + jolt * 0.5
	}
	async furnish() {
		const [camp, put] = await Promise.all([
			this.placer('shaft_camp.glb', PROP_INK),
			this.placer('mess.glb', { flat: 0.4, sat: 0.6, gain: 1, brush: 7, rim: 0.8 }),
		])
		const [x, y, z] = FIRE_AT
		if (camp) {
			camp('prop_campfire', x, y, z, 0.5)
			for (const [px, pz, turn] of PACKS) camp('prop_travel_packs', px, y, pz, turn)
			camp('prop_string_anchor', 8.1, y - 0.02, -23.6, 1.1)
			camp('prop_wall_pipes', 5.2, 3.8, -20.02, 0)
		}
		if (put) {
			put('crate', 12.6, y, -17.75, 0.08, { size: [1.1, 0.95, 0.95] })
			put('stool', 10.8, y, -20.2, 0.4)
			put('stool', 11.3, y, -22.2, 1.3)
			put('bowl', 12.45, y + 0.47, -17.8, 0.3)
			put('tankard', 12.85, y + 0.47, -17.7, 1.2)
			put('bowl', 11, y + 0.01, -21.35, 0.3)
			// 記號底下：石灰桶還沒收
			put('bucket', 15.35, y, -22.75, 0.7, { size: [0.9, 0.9, 0.9] })
			put('chalkbox', 15.3, y, -23.3, 1.8)
		}
		this.root.add(
			flames([
				{ x, y: y + 0.17, z, w: 0.46, h: 0.66, gain: 0.8 },
				{ x: x - 0.14, y: y + 0.15, z: z + 0.1, w: 0.3, h: 0.42, gain: 0.7 },
				{ x: x + 0.15, y: y + 0.15, z: z - 0.08, w: 0.28, h: 0.36, gain: 0.7 },
			]),
		)
	}
	/** 門洞外面：跟等一下打的那一場同一份模型 */
	async well() {
		const res = await this.load(WELL_MODEL)
		if (!res) return
		const seen = attribute('color'),
			metal = wrought('wrought'),
			tread = wrought('wroughtTread'),
			wall = matterOf('wellWall').ground(seen),
			stone = matterOf('wellStone').ground(seen)
		// 井壁的石塊很厚，背面會從營地的岩縫裡露出來：鏡頭在營地裡就切掉
		wall.maskNode = positionWorld.z.lessThan(-25).or(cameraPosition.z.lessThan(-25))
		for (const m of [...res.scene.children]) {
			const [kind, id] = m.name.split('_')
			m.material =
				kind === 'wall'
					? wall
					: id === 'ledge'
						? stone
						: ['floor', 'hung', 'walk'].includes(kind)
							? tread
							: metal
			m.receiveShadow = true
			m.castShadow = ['rails', 'hung', 'walk', 'post', 'pan'].includes(kind)
			this.root.add(WELL.toWalk(m))
		}
		for (const { id } of WELL_STRINGS) {
			const line = new TautLine(metal, { ...ENDS[id], at: 0.5 })
			line.group.position.set(...WELL_BASE)
			this.root.add(line.group)
			this.lines[id] = line
		}
		this.root.add(
			flames(
				WELL_ARENA.flames.map(({ x, z }) => {
					const [fx, fy, fz] = inWell(x, 0.69, z)
					return { x: fx, y: fy, z: fz, w: 0.36, h: 0.6, gain: 0.8 }
				}),
			),
		)
	}
	pluck(id, power) {
		this.lines[id]?.pluck(power)
	}
	async finds() {
		const { put, items } = await this.pickups()
		put('clay', items, 'clay', [-3.6, 0.04, -6.4])
		put('tea', items, 'tea', [12.6, FIRE_AT[1] + 0.47, -17.95], { turn: [0, 0.7, 0] })
		put('lime', items, 'lime', [14.8, FIRE_AT[1] + 0.04, -23.3])
	}
	seatShot() {
		const [x, y, z] = FIRE_AT
		return { eye: [x - 2.9, y + 1.5, z + 1.7], look: [x + 2.2, y + 0.95, z - 1.1], fov: 54 }
	}
	follow(p, dt) {
		super.follow(p, dt)
		blendLight(LIGHTS, -p.z)
		OWN.move({ x: p.x, y: p.y + 0.9, z: p.z })
	}
	step(dt, t) {
		super.step(dt, t)
		for (const id in this.lines) this.lines[id].step(dt)
	}
}
