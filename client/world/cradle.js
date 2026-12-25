// 第 17 層，孩子們待的坑道：矮、窄、近黑。只有燈照得到的地方有暖色與長影子，其他地方只剩石頭的輪廓。
import { Group, Color } from 'three/webgpu'
import { Fn, mix, positionWorld, smoothstep, vec3 } from 'three/tsl'
import { cloud } from '../gfx/cloud.js'
import { Dust, Mist } from './air.js'
import { POOLS, poolsAt, resetPools } from './lamplight.js'
import { fadeable, World } from './world.js'

const BASE = 0.45
const LAMP = 0xffb46a
const POWER = 12
/** 照不到的地方主光剩多少：要低到看不出誰有影子 */
const LEAK = 0.035

const airColor = Fn(([dir]) =>
	mix(vec3(0.006, 0.0055, 0.006), vec3(0.021, 0.019, 0.021), smoothstep(-0.5, 0.5, dir.y)),
)
/** 燈光的邊緣被石頭的稜角咬得不整齊 */
function lamplight() {
	const p = positionWorld
	const ragged = cloud(p.xz.add(p.y.mul(0.6)).mul(1.1))
		.sub(0.5)
		.mul(0.9)
	const c = new Color(LAMP).multiplyScalar(POWER)
	return vec3(c.r, c.g, c.b).mul(
		poolsAt(p.add(ragged))
			// 牆頂以上是沒挖過的岩體，燈照不到
			.mul(p.y.smoothstep(2.9, 3.7).oneMinus())
			.mul(1 - LEAK)
			.add(LEAK),
	)
}

export class CradleWorld extends World {
	sky = [0x8f94a8, 0x2a2420, 1.75]
	/** 低低地從斜後方來：影子朝鏡頭拖長，誰有影子一眼看得到 */
	key = { color: LAMP, power: POWER, at: [-6.5, 7, -7.5] }
	fill = { color: 0x9aa4c0, power: 3, at: [5, 10, 13] }
	glow = { color: LAMP, power: 9, reach: 7, at: [0.6, 1.7, -2.9] }
	spot = 0xffdcb4
	haze = [0.012, 0.02]
	airs = [
		new Mist({
			banks: [
				[-3.4, 0.4, -1, 3, 0.55],
				[3.2, 0.4, 0.6, 3, 0.55],
				[0, 0.4, 3.8, 3.4, 0.5],
				[-4.6, 0.4, 5, 2.6, 0.6],
				[4.6, 0.4, 5.2, 2.6, 0.6],
				[0, 0.5, -5.4, 2.2, 0.8],
				[-7.2, 0.5, 0.4, 2, 0.8],
				[7.2, 0.5, 0.4, 2, 0.8],
				// 岩壁頂端化進黑裡
				[-4, 2.6, -4.4, 4.5, 1.7],
				[4, 2.7, -4.4, 4.5, 1.7],
			],
			color: [0.034, 0.031, 0.034],
			glow: [0.3, 0.185, 0.09],
			beams: POOLS,
			thick: 0.55,
		}),
		new Dust({
			count: 700,
			box: [-8, 0.4, -6.5, 8, 4.2, 9],
			color: [1, 0.72, 0.42],
			beams: POOLS,
			gain: 4.4,
			faint: 0.03,
		}),
	]
	constructor(env) {
		super(env)
		this.masonry = env.masonry
		resetPools()
		this.key.shape = lamplight()
	}
	airColor(dir) {
		return airColor(dir)
	}
	build() {
		return [this.walls()]
	}
	/** 岩壁與封牆：側面擋到視線時淡出 */
	async walls() {
		const res = await this.load('cradle.glb')
		if (!res) return
		const sides = {
			back: ['back', 'seal_north', 'cap'],
			sideL: ['sideL', 'seal_west'],
			sideR: ['sideR', 'seal_east'],
		}
		for (const [name, parts] of Object.entries(sides)) {
			const row = new Group()
			for (const part of parts) {
				const m = res.scene.getObjectByName(part)
				m.material = this.masonry
				m.position.y += BASE
				m.receiveShadow = true
				row.add(m)
			}
			this.root.add(row)
			if (name.startsWith('side')) this.near.push({ object: row, mats: fadeable(row) })
		}
	}
	/** 近處那盞小燈跟著第一塊光池一起亮暗；她越激動，火苗越不穩 */
	flicker(t, heat) {
		const [first] = POOLS
		this.lights.ember.position.set(first.place.value.x + 0.5, 1.8, first.place.value.z)
		this.lights.ember.intensity =
			this.glow.power * first.level.value * (1 + heat * 0.3 * Math.sin(t * 17))
	}
}
