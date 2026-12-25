// 第 18～22 層，砌死坑道：冷灰白的光從牆縫一條條漏進來，空氣裡飄著石灰粉，跟孩子坑道的近黑暖燈截然不同。
import { Group } from 'three/webgpu'
import { Fn, mix, smoothstep, vec3 } from 'three/tsl'
import { SEALED } from '../../src/rules/arenas/sealed.ts'
import { Bounce } from '../gfx/matter/bounce.js'
import { Beam, Dust, leaking, Mist, Shaft } from './air.js'
import { fadeable, flames, World } from './world.js'

const BASE = 0.45
const SEAM_LIGHT = 0xe2dfd6
const KEY_POWER = 4.6

/** 從封牆與頂板石縫斜漏進來的條狀光束：[落點 x, 落點 z, 半徑, 強度, 來源偏移 dx, dz] */
const SEAMS = [
	[-1.2, -5.8, 1.35, 0.95, -1.6, -2.4],
	[1.1, -3.4, 1.45, 1.0, -1.8, -2.6],
	[-0.9, -0.8, 1.5, 1.0, -2.0, -2.5],
	[0.8, 2.2, 1.55, 0.95, -1.9, -2.6],
	[-0.6, 5.4, 1.6, 0.92, -1.8, -2.5],
]
const BEAMS = SEAMS.map(
	([x, z, r, gain, dx, dz]) =>
		new Beam({ from: [x + dx, 8.2, z + dz], to: [x, BASE + 0.35, z], r, gain }),
)

/** 坑道深處是帶石灰粉的暗冷灰，往上透出微弱灰白縫光 */
const airColor = Fn(([dir]) =>
	mix(vec3(0.018, 0.018, 0.019), vec3(0.048, 0.047, 0.045), smoothstep(-0.45, 0.6, dir.y)),
)

export class SealedWorld extends World {
	sky = [0xbec0c2, 0x4e4b46, 1.9]
	key = {
		color: SEAM_LIGHT,
		power: KEY_POWER,
		at: [-4.2, 13.5, -8.8],
		shape: leaking(SEAM_LIGHT, KEY_POWER, BEAMS, 0.58),
	}
	fill = { color: 0xb5b8be, power: 2.15, at: [4.5, 10.5, 13.5] }
	glow = { color: 0xd8a468, power: 5.5, reach: 4.2, at: [3.8, 1.35, 6.8] }
	spot = 0xdad8d0
	haze = [0.018, 0.022]
	bounces = [
		new Bounce({ at: [-1.0, 0.85, -4.4], r: 2.8, tint: [0.95, 0.93, 0.86] }),
		new Bounce({ at: [0.6, 0.85, -0.9], r: 3.1, tint: [1.05, 1.02, 0.95] }),
		new Bounce({ at: [0.4, 0.85, 2.3], r: 3.2, tint: [1.02, 1.0, 0.93] }),
		new Bounce({ at: [-0.4, 0.85, 5.4], r: 3.1, tint: [0.98, 0.96, 0.9] }),
		new Bounce({ at: [3.8, 1.0, 6.8], r: 1.6, tint: [1.4, 0.85, 0.42], face: [-0.5, 0.5, -0.5] }),
	]
	airs = [
		new Mist({
			banks: [
				[-1.8, 0.45, -6.2, 3.2, 0.75],
				[1.6, 0.45, -3.6, 3.2, 0.7],
				[-1.5, 0.42, -0.4, 3.4, 0.65],
				[1.4, 0.42, 2.8, 3.4, 0.62],
				[0, 0.42, 6.0, 3.6, 0.6],
				[-5.9, 0.5, -0.1, 2.2, 0.75],
				[5.9, 0.5, -3.1, 2.2, 0.75],
				// 封牆後方的暗坑道深處沉著厚冷灰霧
				[0, 0.9, -11.5, 4.4, 1.8],
				[0, 1.4, -16.5, 4.6, 2.4],
			],
			color: [0.062, 0.061, 0.057],
			glow: [0.14, 0.136, 0.124],
			beams: BEAMS,
			thick: 0.42,
			flow: 0.032,
		}),
		new Dust({
			count: 820,
			box: [-7.6, 0.4, -8.4, 7.6, 5.8, 9.2],
			color: [0.84, 0.81, 0.74],
			beams: BEAMS,
			gain: 3.9,
			faint: 0.15,
			size: 0.95,
		}),
		new Shaft({ beams: BEAMS, color: [0.095, 0.093, 0.084], tall: 7.4, gain: 0.95 }),
	]
	constructor(env) {
		super(env)
		this.masonry = env.masonry
	}
	airColor(dir) {
		return airColor(dir)
	}
	build() {
		if (SEALED.flames?.length) {
			const fires = SEALED.flames.map(({ x, z }) => ({
				x,
				y: BASE + 0.42,
				z,
				w: 0.32,
				h: 0.48,
				gain: 0.55,
			}))
			this.root.add(flames(fires))
		}
		return [this.walls()]
	}
	/** 左右舊岩壁（各自獨立淡出）、牆後暗坑道與山體岩層剖面 */
	async walls() {
		const res = await this.load('sealed.glb')
		if (!res) return
		const groups = {
			wallL: ['wallL'],
			wallR: ['wallR'],
			mass: ['tunnel', 'cap'],
		}
		for (const [name, parts] of Object.entries(groups)) {
			const row = new Group()
			for (const part of parts) {
				const src = res.scene.getObjectByName(part)
				if (!src) continue
				const m = src.clone()
				m.material = this.masonry
				m.position.y += BASE
				m.castShadow = false
				m.receiveShadow = true
				row.add(m)
			}
			this.root.add(row)
			if (name.startsWith('wall')) this.near.push({ object: row, mats: fadeable(row) })
		}
	}
	flicker(t, heat) {
		this.lights.ember.intensity =
			this.glow.power * (1 + heat * 0.18 + Math.sin(t * 2.6) * 0.06 + Math.sin(t * 6.9) * 0.03)
		this.lights.fire.intensity = this.key.power * (1 + Math.sin(t * 0.35) * 0.03)
	}
}
