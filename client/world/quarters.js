// 第 6～10 層，礦工住處：三面岩壁上鑿出一層層屋面，門窗都用石頭封死了。
// 灰綠的光從高處的岩縫漏下來；只有角落一處火還燒著，那也是唯一點得著毒氣的東西。
import { Group } from 'three/webgpu'
import { Fn, mix, smoothstep, vec3 } from 'three/tsl'
import { QUARTERS } from '../../src/rules/arenas/quarters.ts'
import { fadeable, flames, motes, World } from './world.js'

/** 場地根節點離世界原點的高度 */
const BASE = 0.45

/** 頭頂岩縫是灰綠的天光，四周往下越來越黑 */
const airColor = Fn(([dir]) => {
	const slit = smoothstep(0.5, 1, dir.dot(vec3(0.3, 0.62, -0.72).normalize())).pow(1.5)
	const dark = mix(
		vec3(0.008, 0.012, 0.01),
		vec3(0.024, 0.034, 0.028),
		smoothstep(-0.4, 0.6, dir.y),
	)
	return dark.add(vec3(0.085, 0.112, 0.082).mul(slit))
})

export class QuartersWorld extends World {
	rock = { ...this.rock, tint: 0x6d7869, sat: 0.2, gain: 0.8, rim: 0.6 }
	sky = [0xaab5a4, 0x25291f, 1.2]
	key = { color: 0xd5dcc6, power: 4.6, at: [7, 17, -12] }
	fill = { color: 0xb2bbae, power: 2.7, at: [-5, 10, 14] }
	/** 角落那處火 */
	glow = { color: 0xff8a40, power: 26, reach: 9, at: [6.9, 2.1, 8.4] }
	spot = 0xd9ddc8
	haze = [0.014, 0.015]
	constructor(env) {
		super(env)
		this.masonry = env.masonry
		this.plank = env.plank
	}
	airColor(dir) {
		return airColor(dir)
	}
	build() {
		const fires = QUARTERS.flames.flatMap(({ x, z }) => [
			{ x, y: BASE + 0.62, z, w: 0.9, h: 1.3, gain: 0.8 },
			{ x: x + 0.15, y: BASE + 0.6, z: z + 0.1, w: 0.7, h: 0.9, gain: 0.7 },
		])
		this.root.add(flames(fires), motes(170, [0.62, 0.7, 0.5], 1.4, 0.12))
		return [
			this.faces(),
			this.rocks(
				[
					// 屋面以上的岩壁，往頭頂收攏
					[-14.6, -14, 24, 0.6, -1],
					[-5, -17, 28, 2.2, -1],
					[5.2, -17, 27, 4.4, -1],
					[14.6, -13.6, 25, 1.2, -1],
					[-17, 0, 24, 3.1, -1],
					[17, 1, 24, 5.2, -1],
					[-15.6, 13, 22, 0.2, -1],
					[15.6, 13.4, 22, 2.6, -1],
					// 來路
					[-7.6, 17.4, 13, 1.6, -2],
					[7.8, 17.8, 14, 3.4, -2],
					[0.4, 23, 16, 5, -3],
				],
				1.12,
				false,
			),
		]
	}
	/** 岩壁上的屋面。側面擋到視線時淡出 */
	async faces() {
		const res = await this.load('quarters.glb')
		if (!res) return
		for (const name of ['back', 'sideL', 'sideR', 'hearth']) {
			const face = res.scene.getObjectByName(name)
			face.material = this.masonry
			face.position.y += BASE
			face.receiveShadow = true
			const row = new Group()
			row.add(face)
			const boards = res.scene.getObjectByName('boards_' + name)
			if (boards) {
				boards.material = this.plank
				boards.position.y += BASE
				boards.receiveShadow = true
				row.add(boards)
			}
			this.root.add(row)
			if (name.startsWith('side')) this.near.push({ object: row, mats: fadeable(row) })
		}
	}
	/** 火穩穩地燒；他越激動，漏下來的光越亮 */
	flicker(t, heat) {
		this.lights.ember.intensity =
			this.glow.power * (1 + heat * 0.2 + Math.sin(t * 2.7) * 0.08 + Math.sin(t * 7.3) * 0.05)
	}
}
