// 第 1～4 層，舊地城的地下街：兩側店面的火把，頭上兩處格柵漏下來的天光，石階口透進來的冷空氣。
import { Fn, mix, smoothstep, vec3 } from 'three/tsl'
import { Bounce } from '../gfx/matter/bounce.js'
import { Beam, Dust, leaking, Mist, Shaft, SkyBeam } from './air.js'
import { flames, World } from './world.js'

const BASE = 0.45
/** 牆上的火把 [哪一側, z, 腳下那層多高]；鐵架在 tools/world/build_oldtown.py 的 TORCHES */
export const TORCHES = [
	[-1, -3.3, 1.5],
	[-1, 0],
	[-1, 3.8],
	[-1, 7.6],
	[1, 3.8],
	[1, 7.6],
	[1, -7],
]
/** 上面那座城的格柵漏下來的天光：[x, z, 半徑, 多亮] */
const POOLS = [
	[-1.6, 2.6, 1.9, 1],
	[3.2, 6.9, 1.6, 0.75],
]
/** 水車頭上那道冷光，從第 5 層那麼高的地方漏下來 */
const MILL = new Beam({ from: [13.4, 20, -3.5], to: [10.3, -1.4, 1.4], r: 2.3, gain: 1.15 })
const BEAMS = POOLS.map(
	([x, z, r, gain]) => new SkyBeam({ from: [x - 5, 16, z - 4], to: [x, BASE, z], r, gain }),
)

/** 暖褐的暗處；石階口那一頭是冷的 */
const airColor = Fn(([dir]) => {
	const dark = mix(
		vec3(0.012, 0.009, 0.007),
		vec3(0.036, 0.026, 0.019),
		smoothstep(-0.4, 0.6, dir.y),
	)
	const stair = smoothstep(0.78, 0.98, dir.z.negate()).mul(smoothstep(0, 0.35, dir.y))
	return dark.add(vec3(0.05, 0.066, 0.085).mul(stair))
})

const ember = ([side, z, up = 0], k = 1) =>
	new Bounce({
		at: [side * 7.6, 1.7 + up, z],
		r: 2.6,
		tint: [3.6 * k, 1.75 * k, 0.72 * k],
		face: [-side * 0.8, 0.45, 0],
	})

export class OldTownWorld extends World {
	rock = { ...this.rock, tint: 0x80766a, sat: 0.25, gain: 0.6, rim: 0.4 }
	sky = [0xc9b294, 0x2c2118, 0.95]
	key = {
		color: 0xe6dcc8,
		at: [-5, 16, -4],
		power: 7,
		shape: leaking(0xe6dcc8, 7, BEAMS, 0.2),
	}
	fill = { color: 0xe0b98c, power: 2.1, at: [4, 9, 14] }
	glow = { color: 0xff9a4c, power: 30, reach: 11, at: [0, 3.4, -5.4] }
	spot = 0xffe2bf
	haze = [0.012, 0.012]
	aloft = 7
	bounces = [
		ember(TORCHES[0]),
		ember(TORCHES[2]),
		// 牆後的水道：從高處落下來的冷光
		new Bounce({ at: [9, 3.8, 0.9], r: 6, tint: [1.3, 1.85, 2.15] }),
		...POOLS.map(
			([x, z, r, k]) =>
				new Bounce({ at: [x, 0.7, z], r: r * 1.5, tint: [1.7 * k, 1.7 * k, 1.6 * k] }),
		),
	]
	airs = [
		new Mist({
			banks: [
				// 貼著水道的水氣
				[0, 0.3, -3, 2.6, 0.5],
				[0, 0.3, 3, 2.6, 0.5],
				[-6, 0.4, -5.6, 3.2, 0.7],
				[5.6, 0.4, 7.2, 3.2, 0.6],
				[0, 0.4, 10.6, 4.6, 0.8],
				// 店面前與拱底，把遠近分開
				[-7.6, 2.4, 1, 3.2, 1.6],
				[7.8, 2.8, 5, 3, 1.6],
				[0, 2.8, -7.4, 4.4, 1.8],
			],
			color: [0.115, 0.083, 0.056],
			glow: [0.24, 0.19, 0.13],
			beams: BEAMS,
			thick: 0.46,
			flow: 0.03,
		}),
		new Dust({
			count: 820,
			box: [-8.4, 0.4, -7.4, 8.4, 7, 11],
			color: [1, 0.8, 0.54],
			beams: BEAMS,
			gain: 3.6,
			faint: 0.12,
		}),
		new Shaft({ beams: BEAMS, color: [0.17, 0.155, 0.125], tall: 9 }),
		new Shaft({ beams: [MILL], color: [0.12, 0.165, 0.185], tall: 7 }),
		new Mist({
			banks: [
				[10.6, 0, 2.4, 3, 1.5],
				[11.4, 1.5, -3, 3, 1.8],
			],
			color: [0.07, 0.092, 0.1],
			glow: [0.16, 0.22, 0.24],
			beams: [MILL],
			thick: 0.5,
			flow: 0.05,
		}),
	]
	airColor(dir) {
		return airColor(dir)
	}
	build() {
		this.root.add(
			flames(
				TORCHES.map(([side, z, up = 0]) => ({
					x: side * 8.32,
					y: BASE + 2.36 + up,
					z,
					w: 0.34,
					h: 0.62,
					gain: 0.95,
				})),
			),
		)
		return [
			this.rocks(
				[
					[-7.4, 17.4, 13, 1.6, -2],
					[7.6, 17.8, 14, 3.4, -2],
					[0.4, 23, 16, 5, -3],
				],
				1.12,
				false,
			),
		]
	}
	/** 火把穩穩地燒；鏈主越急，石階口那團火越亂 */
	flicker(t, heat) {
		this.lights.ember.intensity =
			this.glow.power * (1 + heat * 0.25 + Math.sin(t * 3.1) * 0.06 + Math.sin(t * 8.3) * 0.05)
	}
}
