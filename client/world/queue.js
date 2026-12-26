// 第 14 層，封牆前面的矮廳：青灰的石頭、兩盞快熄的橘紅油燈，燈與燈之間看不清楚人。
import { Group } from 'three/webgpu'
import { Fn, attribute, mix, smoothstep, vec3, vec4 } from 'three/tsl'
import { matterOf } from '../gfx/matter/index.js'
import { Bounce, useBounces } from '../gfx/matter/bounce.js'
import { QUEUE_ROOM } from '../set/queue.js'
import { Dust, Mist } from './air.js'
import { POOLS, lamplight, resetPools } from './lamplight.js'
import { fadeable, World } from './world.js'

const BASE = 0.45
const LAMP = 0xff9048
const POWER = 12

const airColor = Fn(([dir]) =>
	mix(vec3(0.0048, 0.0056, 0.0072), vec3(0.016, 0.0195, 0.026), smoothstep(-0.5, 0.5, dir.y)),
)

export class QueueWorld extends World {
	sky = [0x949da8, 0x20242c, 1.7]
	key = { color: LAMP, power: POWER, at: [-5.5, 8, -7] }
	fill = { color: 0x949fb0, power: 2.8, at: [5, 10, 13] }
	glow = { color: LAMP, power: 26, reach: 6.5, at: [4.1, 2.3, 4.1], near: 1.1 }
	spot = 0xffdcb4
	haze = [0.01, 0.022]
	bounces = [
		new Bounce({ at: [4.2, 1.1, 4], r: 3.2, tint: [1.5, 0.75, 0.3] }),
		new Bounce({ at: [-3, 1.1, -4.4], r: 3.2, tint: [1.5, 0.75, 0.3] }),
		// 封牆是全場最白的東西，把光反回來
		// 有人提著走的那盞，跟著人
		(this.carried = new Bounce({ at: [0, 1.2, 0], r: 1.7, tint: [0, 0, 0] })),
		new Bounce({ at: [0.3, 1.8, -5.6], r: 2.4, tint: [0.7, 0.66, 0.58], face: [0, 0.2, 1] }),
	]
	airs = [
		new Mist({
			banks: [
				[4.2, 0.9, 3.8, 2.8, 0.55],
				[-3, 0.9, -4.2, 2.8, 0.55],
				[0, 0.9, 0, 3.6, 0.45],
				[-7.6, 1, 0, 2.2, 0.8],
				[0, 0.6, 8.4, 3, 0.7],
				// 岩壁頂端化進黑裡
				[-4, 3.6, -6.2, 4.5, 1.5],
				[4, 3.7, -6.2, 4.5, 1.5],
			],
			color: [0.026, 0.031, 0.041],
			glow: [0.26, 0.15, 0.075],
			beams: POOLS,
			thick: 0.55,
		}),
		new Dust({
			count: 620,
			box: [-7, 0.8, -6.4, 7, 4.4, 8],
			color: [1, 0.7, 0.42],
			beams: POOLS,
			gain: 4,
			faint: 0.03,
		}),
	]
	constructor(env) {
		super(env)
		this.masonry = env.masonry
		resetPools()
		this.key.shape = lamplight({ color: LAMP, power: POWER, leak: 0.04, top: 3.3 })
	}
	/** 只有一盞真的燈，給提著走的那一盞；掛著的靠光池就夠 */
	carry(at, k) {
		this.held = k
		this.lights.ember.position.copy(at)
		this.carried.at = [at.x, at.y + 0.2, at.z]
		this.carried.tint = [1.3 * k, 0.62 * k, 0.24 * k]
		useBounces(this.bounces)
	}
	flicker(t) {
		const waver = 0.9 + 0.07 * Math.sin(t * 5.3) + 0.05 * Math.sin(t * 13.1)
		this.lights.ember.intensity = this.glow.power * (this.held ?? 0) * waver
	}
	airColor(dir) {
		return airColor(dir)
	}
	build() {
		return [this.walls()]
	}
	async walls() {
		const res = await this.load('dimming.glb')
		if (!res) return
		const seen = attribute('color'),
			seal = matterOf('limeWall').ground(seen)
		seal.colorNode = mix(vec4(0.3, 0.29, 0.26, 1), seal.colorNode, seen.g.smoothstep(0.06, 0.24))
		for (const [parts, near] of [
			[['rock_hallN', 'seal', 'cap', 'apron'], false],
			[['rock_hallW'], true],
			[['rock_hallE'], true],
		]) {
			const row = new Group()
			for (const name of parts) {
				const m = QUEUE_ROOM.toStage(QUEUE_ROOM.part(res, name))
				m.material = name === 'seal' ? seal : this.masonry
				m.position.y += BASE
				m.receiveShadow = true
				row.add(m)
			}
			this.root.add(row)
			// 側面擋到視線時淡出
			if (near) this.near.push({ object: row, mats: fadeable(row) })
		}
	}
	flicker(t, heat) {
		const [first] = POOLS
		this.lights.ember.intensity =
			this.glow.power * first.level.value * (1 + heat * 0.25 * Math.sin(t * 17))
	}
}
