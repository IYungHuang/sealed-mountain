// 第 23 層，卸貨場：鐵鏽色的石頭。熱從北邊的路口貼著地漫進來，兩座火盆各照一角。
import { Group } from 'three/webgpu'
import { attribute, Fn, mix, smoothstep, vec3 } from 'three/tsl'
import { FREIGHT_AT } from '../../src/rules/arenas/freight.ts'
import { Bounce } from '../gfx/matter/bounce.js'
import { hotSeams } from '../gfx/matter/hot.js'
import { FREIGHT_ROOM } from '../set/freight.js'
import { Lamp, lampShape } from '../walk/lamps.js'
import { Dust, Mist } from './air.js'
import { heatAt } from './heat.js'
import { fadeable, World } from './world.js'

const BASE = 0.45
const FLOOR = BASE + 0.35
const EMBER = [1, 0.5, 0.2]
/** 路口：看不到火，只看得到它把石頭照紅 */
const LAMPS = [
	new Lamp({ at: [-6, 2, 4.6], floor: FLOOR, r: 6.8, gain: 0.95, tint: EMBER, kind: 'none' }),
	new Lamp({ at: [4, 2, -5.6], floor: FLOOR, r: 7, gain: 1, tint: EMBER, kind: 'none' }),
	new Lamp({
		at: [-3.2, 2, -8.4],
		floor: FLOOR,
		r: 7,
		gain: 0.6,
		tint: [1, 0.24, 0.09],
		kind: 'none',
	}),
]
const BEAMS = LAMPS.map((l) => l.beam)
const POWER = 11

const airColor = Fn(([dir]) =>
	mix(vec3(0.0105, 0.0062, 0.0054), vec3(0.03, 0.0185, 0.0158), smoothstep(-0.5, 0.5, dir.y)),
)

export class FreightWorld extends World {
	sky = [0xa89a94, 0x4a2418, 1.75]
	key = {
		color: 0xffffff,
		power: 1,
		at: [-5, 10, -9],
		shape: lampShape({ lamps: LAMPS, power: POWER, leak: 0.1, dark: [0.86, 0.66, 0.6] }),
	}
	fill = { color: 0xaaa4a4, power: 2.5, at: [5, 10, 13] }
	glow = { color: 0xff5a24, power: 30, reach: 9, at: [-3.2, 1.7, -7.2] }
	spot = 0xffd8b8
	haze = [0.014, 0.022]
	bounces = [
		new Bounce({ at: [-5.6, 1.1, 4.2], r: 3.4, tint: [1.4, 0.66, 0.26] }),
		new Bounce({ at: [3.8, 1.1, -5], r: 3.4, tint: [1.5, 0.7, 0.28] }),
		new Bounce({ at: [-3.2, 1, -6.4], r: 3.8, tint: [1.7, 0.36, 0.13], face: [0, 0.5, 1] }),
		new Bounce({ at: [2, 0.9, 0.5], r: 3.4, tint: [0.5, 0.26, 0.17] }),
	]
	airs = [
		new Mist({
			banks: [
				[-3.2, 1, -8, 3.2, 1.1],
				[-3.2, 0.8, -4.8, 3, 0.5],
				[4, 0.9, -4.6, 2.8, 0.55],
				[-5.4, 0.9, 4, 2.8, 0.55],
				[0.5, 0.85, 0.5, 4, 0.45],
				[-4, 4, -6.8, 4.5, 1.5],
				[4, 4.1, -6.8, 4.5, 1.5],
			],
			color: [0.04, 0.025, 0.021],
			glow: [0.3, 0.115, 0.052],
			beams: BEAMS,
			thick: 0.55,
		}),
		new Dust({
			count: 700,
			box: [-8, 0.8, -7, 8, 5, 8.5],
			color: [1, 0.5, 0.26],
			beams: BEAMS,
			gain: 4,
			faint: 0.05,
		}),
	]
	constructor(env) {
		super(env)
		this.masonry = env.masonry
	}
	airColor(dir) {
		return airColor(dir)
	}
	flicker(t, heat) {
		LAMPS.forEach((l, i) => {
			l.level.value = 0.94 + 0.05 * Math.sin(t * 5.7 + i * 2.1) + 0.03 * Math.sin(t * 14.3 + i * 5)
		})
		this.lights.ember.intensity = this.glow.power * (1 + 0.12 * Math.sin(t * 1.3) + heat * 0.3)
	}
	build() {
		return [this.walls()]
	}
	async walls() {
		const res = await this.load('haulway.glb')
		if (!res) return
		const hot = hotSeams(this.masonry.clone(), attribute('color'), heatAt(FREIGHT_AT.z))
		for (const [parts, near] of [
			[['rock_hallN', 'rock_road', 'cap', 'apron'], false],
			[['rock_hallW'], true],
			[['rock_hallE'], true],
		]) {
			const row = new Group()
			for (const name of parts) {
				const m = FREIGHT_ROOM.toStage(FREIGHT_ROOM.part(res, name))
				m.material = name === 'cap' || name === 'apron' ? this.masonry : hot
				m.position.y += BASE
				m.receiveShadow = true
				row.add(m)
			}
			this.root.add(row)
			if (near) this.near.push({ object: row, mats: fadeable(row) })
		}
	}
}
