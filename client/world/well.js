// 第 26～30 層，火門後面的豎井：暗鐵藍的石頭，黃銅色的光從東牆一道長縫橫掃進來。
// 平台後面是貫穿整座塔的主弦，往上往下都看不到頭。
import * as THREE from 'three/webgpu'
import { Fn, mix, smoothstep, uv, vec3, vec4 } from 'three/tsl'
import { WELL_ARENA } from '../../src/rules/arenas/well.ts'
import { Bounce } from '../gfx/matter/bounce.js'
import { TOP } from '../set/borrowed.js'
import { WELL_MODEL, wrought } from '../set/well.js'
import { Beam, Dust, leaking, Mist, Shaft } from './air.js'
import { fadeable, flames, World } from './world.js'

const BASE = 0.45
/** 東牆的長縫：與 tools/world/build_well.py 的 SLIT 一致 */
const SLIT = { x: 8.5, z: -2.2, half: 0.62, low: 3.4, top: 9.6 }
const GOLD = 0xffc878
/** 光從縫裡出來散成一把扇子，掃過兩座橋，落在岩棚上 */
const RAYS = [
	{ from: [0, 7.2], to: [0, 0, -0.6], r: 2.9, gain: 1 },
	{ from: [0.2, 8.6], to: [-6, 0.4, 0.6], r: 2.2, gain: 0.85 },
	{ from: [0.2, 5.6], to: [3.2, 0, 3.8], r: 2, gain: 0.5 },
	{ from: [-0.2, 7], to: [-2.6, 0, -5.4], r: 1.8, gain: 0.7 },
]
/** 同一把扇子，搬到原點在 (x, y, z) 的地方；more：只有那裡才看得到的幾道 */
export const wellBeams = ([x, y, z], more = []) =>
	[...RAYS, ...more].map(
		({ from: [side, high], to, r, gain }) =>
			new Beam({
				from: [SLIT.x + x, high + y, SLIT.z + side + z],
				to: [to[0] + x, to[1] + y, to[2] + z],
				r,
				gain,
			}),
	)
const BEAMS = wellBeams([0, BASE, 0])

export const wellAir = Fn(([dir]) => {
	const up = smoothstep(-0.7, 0.9, dir.y)
	const toSlit = dir.dot(vec3(0.86, 0.42, -0.2).normalize()).smoothstep(0.45, 1)
	return mix(vec3(0.0045, 0.008, 0.013), vec3(0.022, 0.032, 0.045), up).add(
		vec3(0.06, 0.04, 0.016).mul(toSlit),
	)
})

/** 長縫外面：看不到火，只看得到一片很亮的銅色 */
export function gleam([x, y, z]) {
	const m = new THREE.NodeMaterial()
	m.fog = false
	m.side = THREE.DoubleSide
	const v = uv().y
	m.fragmentNode = vec4(
		mix(vec3(1.5, 0.72, 0.2), vec3(2.6, 1.85, 0.85), v.smoothstep(0.1, 0.75)),
		1,
	)
	const mesh = new THREE.Mesh(new THREE.PlaneGeometry(SLIT.half * 5, SLIT.top - SLIT.low + 1.6), m)
	mesh.rotation.y = -Math.PI / 2
	mesh.position.set(SLIT.x + 0.75 + x, y + (SLIT.low + SLIT.top) / 2, SLIT.z + z)
	return mesh
}

export class WellWorld extends World {
	sky = [0x8fa4bc, 0x2c2218, 1.5]
	key = {
		color: GOLD,
		power: 13,
		at: [13, 9.4, -4.4],
		shape: leaking(GOLD, 13, BEAMS, 0.12),
	}
	fill = { color: 0x9db4cc, power: 2.4, at: [-6, 10, 12] }
	glow = { color: 0xffb45a, power: 26, reach: 9, at: [7.4, 4.6, -2.2] }
	spot = 0xf0dcc0
	haze = [0.03, 0.015]
	aloft = 14
	bounces = [
		new Bounce({ at: [0, 0.9, -0.6], r: 3.2, tint: [1.5, 1.02, 0.46] }),
		new Bounce({ at: [-5.9, 1.2, 0.5], r: 2.8, tint: [1.5, 1.02, 0.46], face: [0.7, 0.6, 0] }),
		new Bounce({ at: [3.4, 0.9, 3.6], r: 2.6, tint: [1.2, 0.82, 0.38] }),
		new Bounce({ at: [-2.6, 0.9, -5.4], r: 2.6, tint: [1, 0.68, 0.32] }),
	]
	airs = [
		// 井底：光照不到，越往下越沉
		new Mist({
			banks: [
				[-3.2, -3.4, -0.3, 3.2, 1.1],
				[3, -3.6, -0.3, 3, 1.1],
				[0, -6.2, 0, 7, 2.2],
				[0, -8.4, -2, 8, 2.8],
			],
			color: [0.012, 0.02, 0.03],
			glow: [0, 0, 0],
			thick: 0.5,
		}),
		// 平台以上：光從長縫掃過的地方才看得到霧
		new Mist({
			banks: [
				[-4, 1, -8.6, 3.4, 1.6],
				[4.4, 1.2, -8.6, 3.4, 1.6],
				[6, 5.6, -3, 3.6, 2.4],
				[0, 6.4, -7.6, 6, 2.6],
				[-4, 9.5, -5, 6, 3],
				[2, 13.5, -5, 7, 3.4],
			],
			color: [0.022, 0.034, 0.048],
			glow: [0.26, 0.175, 0.075],
			beams: BEAMS,
			thick: 0.5,
		}),
		new Dust({
			count: 900,
			box: [-7.5, -1, -9, 8.4, 8, 8],
			color: [1, 0.72, 0.34],
			beams: BEAMS,
			gain: 3.8,
			faint: 0.05,
		}),
		new Shaft({ beams: BEAMS, color: [0.13, 0.088, 0.036], tall: 9 }),
	]
	constructor(env) {
		super(env)
		this.masonry = env.masonry
	}
	airColor(dir) {
		return wellAir(dir)
	}
	flicker(t, heat) {
		// 光是從爐子那邊來的：很慢地一明一暗，像在呼吸
		const breath = 1 + 0.05 * Math.sin(t * 0.7) + 0.02 * Math.sin(t * 3.1)
		this.lights.ember.intensity = this.glow.power * (breath + heat * 0.25)
		this.lights.fire.intensity = this.key.power * breath
	}
	build() {
		const fires = WELL_ARENA.flames.map(({ x, z }) => ({
			x,
			y: BASE + TOP + 0.34,
			z,
			w: 0.36,
			h: 0.6,
			gain: 0.8,
		}))
		if (fires.length) this.root.add(flames(fires))
		this.root.add(gleam([0, BASE, 0]))
		return [this.well()]
	}
	async well() {
		const res = await this.load(WELL_MODEL)
		if (!res) return
		const metal = wrought('wrought')
		const part = (name, material) => {
			const m = res.scene.getObjectByName(name)
			if (!m) throw new Error(`${WELL_MODEL} 裡沒有「${name}」`)
			m.material = material
			m.position.y += BASE
			m.receiveShadow = true
			return m
		}
		for (const [parts, near] of [
			[['wall_N', 'mains'], false],
			[['wall_W'], true],
			[['wall_E', 'pipes', 'ribs'], true],
			[['wall_S', 'walk_S'], true],
		]) {
			const row = new THREE.Group()
			for (const name of parts) row.add(part(name, name.startsWith('wall') ? this.masonry : metal))
			this.root.add(row)
			if (near) this.near.push({ object: row, mats: fadeable(row) })
		}
	}
}
