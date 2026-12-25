// 第 11 層，風井：直通塔外的方形豎井。天光從井口灌下來，井底是深而冷的霧。
import { Group } from 'three/webgpu'
import { Fn, mix, smoothstep, vec3 } from 'three/tsl'
import { SHAFT } from '../../src/rules/arenas/shaft.ts'
import { fadeable, flames, motes, World } from './world.js'

const BASE = 0.45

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
	key = { color: 0xd4e8ee, power: 4.0, at: [0.3, 26, 0.1] }
	fill = { color: 0xb7cdd4, power: 1.9, at: [-6, 10, 12] }
	glow = { color: 0xff8a40, power: 22, reach: 8, at: [7, 1.6, 7.9] }
	spot = 0xd5e2e8
	haze = [0.022, 0.014]
	aloft = 18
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
		this.root.add(flames(fires), motes(200, [0.7, 0.8, 0.86], 1.1, 0.18))
		return [this.shaft()]
	}
	/** 四面井壁、井口、往下的井身。側牆擋到視線時淡出 */
	async shaft() {
		const res = await this.load('shaft.glb')
		if (!res) return
		for (const name of ['wallN', 'wallS', 'wallE', 'wallW', 'mouth', 'wellDeep']) {
			const face = res.scene.getObjectByName(name)
			if (!face) continue
			face.material = this.masonry
			face.position.y += BASE
			face.receiveShadow = true
			face.castShadow = name.startsWith('wall')
			const row = new Group()
			row.add(face)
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
