// 第 11 層，風井：直通塔外的方形豎井。天光從井口灌下來，井底是深而冷的霧。
import { Group } from 'three/webgpu'
import { Fn, mix, positionWorld, smoothstep, vec3 } from 'three/tsl'
import { SHAFT } from '../../src/rules/arenas/shaft.ts'
import { Bounce } from '../gfx/matter/bounce.js'
import { skyShade } from '../gfx/matter/skyShade.js'
import { Dust, leaking, Mist, Shaft, SkyBeam, Streaks } from './air.js'
import { fadeable, flames, World } from './world.js'

const BASE = 0.45
/** 一節井壁多高；往上再接一節，仰頭看才像在山肚子裡，不是沒蓋的盒子 */
const STOREY = 30.6
/** 天光從井口斜斜落下照到的地方：[x, z, 半徑, 多亮]。最大的一道落在吊橋上，牠飛起來時正好在光裡 */
const POOLS = [
	[0.2, 0.2, 3.1, 1],
	[-6.2, -5, 1.5, 0.7],
	[6.3, 0.8, 1.6, 0.75],
]
const BEAMS = POOLS.map(
	([x, z, r, gain]) => new SkyBeam({ from: [x - 3.2, 18, z - 4], to: [x, BASE, z], r, gain }),
)

/** 頭頂是青白的天光，往井底沉成冷霧 */
const airColor = Fn(([dir]) => {
	const sky = smoothstep(0.05, 0.88, dir.y).pow(1.05)
	const deep = mix(
		vec3(0.008, 0.016, 0.022),
		vec3(0.028, 0.044, 0.052),
		smoothstep(-0.6, 0.4, dir.y),
	)
	return deep.add(vec3(0.2, 0.28, 0.32).mul(sky))
})

export class ShaftWorld extends World {
	rock = { ...this.rock, tint: 0x7a8a96, sat: 0.18, gain: 0.85, rim: 0.7 }
	sky = [0xd2e4ea, 0x152028, 1.28]
	key = {
		color: 0xd4e8ee,
		power: 11,
		at: [-3.2, 24, -5],
		shape: leaking(0xd4e8ee, 11, BEAMS, 0.32, skyShade.over(positionWorld)),
	}
	fill = { color: 0xb7cdd4, power: 3, at: [-6, 10, 12] }
	glow = { color: 0xff8a40, power: 22, reach: 8, at: [7, 1.6, 7.9] }
	spot = 0xd5e2e8
	haze = [0.022, 0.014]
	aloft = 18
	bounces = [
		new Bounce({ at: [0.2, 0.7, 0.2], r: 3.6, tint: [1.5, 1.95, 2.1] }),
		new Bounce({ at: [-6.2, 0.7, -5], r: 2.2, tint: [0.95, 1.25, 1.35] }),
		new Bounce({ at: [6.3, 2.2, 0.8], r: 2.3, tint: [1, 1.3, 1.4] }),
		// 角落那處火
		new Bounce({ at: [7, 1.1, 7.9], r: 1.9, tint: [4.8, 1.9, 0.6], face: [-0.5, 0.5, -0.6] }),
	]
	airs = [
		// 井裡的冷霧：越往下越厚，看不到底
		new Mist({
			banks: [
				[0, -3.4, 0.6, 6, 1.5],
				[-2.6, -5, -1.6, 6, 2],
				[2.8, -5.2, 2.6, 6, 2],
				[0, -7.6, 0.6, 8, 2.6],
				[-2.4, -1.7, 2.8, 3.2, 0.8],
				[2.6, -1.8, -1.2, 3.2, 0.8],
				// 貼著後面的井壁，把遠近分開
				[-5, 3, -9.6, 6, 2.4],
				[5, 4, -9.8, 6, 2.6],
				// 高處的光霧：井壁往上慢慢化進天光裡
				[-4, 15, -8.5, 9, 4.5],
				[5, 18, -8, 9, 5],
				[0, 24, 2, 11, 5],
			],
			color: [0.07, 0.1, 0.115],
			glow: [0.14, 0.2, 0.22],
			beams: BEAMS,
			thick: 0.62,
		}),
		new Dust({
			count: 900,
			box: [-9, -2, -8, 9, 9, 10],
			color: [0.7, 0.86, 0.92],
			beams: BEAMS,
			gain: 3.6,
		}),
		new Streaks({ count: 150, box: [-8, 0.7, -7, 8, 4.5, 9], color: [0.5, 0.62, 0.68] }),
		new Shaft({ beams: BEAMS, color: [0.085, 0.118, 0.13], tall: 15 }),
	]
	constructor(env) {
		super(env)
		this.masonry = env.masonry
		this.plank = env.plank
	}
	airColor(dir) {
		return airColor(dir)
	}
	build() {
		const fires = SHAFT.flames.flatMap(({ x, z }) => [
			{ x, y: BASE + 0.55, z, w: 0.7, h: 1.05, gain: 0.7 },
			{ x: x + 0.12, y: BASE + 0.52, z: z + 0.08, w: 0.5, h: 0.75, gain: 0.55 },
		])
		this.root.add(flames(fires))
		return [this.shaft()]
	}
	/** 四面井壁、井口、往下的井身。側牆擋到視線時淡出 */
	async shaft() {
		const res = await this.load('shaft.glb')
		if (!res) return
		for (const name of ['wallN', 'wallS', 'wallE', 'wallW', 'mouth']) {
			const face = res.scene.getObjectByName(name)
			if (!face) continue
			face.material = this.masonry
			face.position.y += BASE
			face.receiveShadow = true
			face.castShadow = name.startsWith('wall')
			const row = new Group()
			row.add(face)
			if (name === 'mouth') face.position.y += STOREY
			else {
				const above = face.clone()
				above.position.y += STOREY
				// 天光從井裡往下照，上面那節不必投影
				above.castShadow = false
				row.add(above)
				const collar = res.scene.getObjectByName(name.replace('wall', 'collar'))
				if (collar) {
					collar.material = this.plank
					collar.position.y += BASE
					row.add(collar)
				}
			}
			this.root.add(row)
			if (name.startsWith('wall')) this.near.push({ object: row, mats: fadeable(row) })
		}
	}
	flicker(t, heat) {
		this.lights.ember.intensity =
			this.glow.power * (1 + heat * 0.25 + Math.sin(t * 2.2) * 0.08 + Math.sin(t * 6.4) * 0.04)
		this.lights.fire.intensity = this.key.power * (1 + Math.sin(t * 0.28) * 0.06)
	}
}
