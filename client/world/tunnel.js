// 封道：坍了一半的坑道。洞頂破了一個口，冷光斜斜落下來；去路被落石堵死，只有幾處殘火
import { Fn, mix, smoothstep, vec3 } from 'three/tsl'
import { inkModel } from '../gfx/ink.js'
import { flames, motes, World } from './world.js'

/** 上方是破口的冷光，兩頭是黑的，底下看不見底 */
const airColor = Fn(([dir]) => {
	const hole = smoothstep(0.55, 1, dir.dot(vec3(0.18, 0.86, -0.48).normalize())).pow(1.4)
	const dark = mix(
		vec3(0.004, 0.007, 0.011),
		vec3(0.012, 0.024, 0.034),
		smoothstep(-0.5, 0.5, dir.y),
	)
	return dark.add(vec3(0.11, 0.2, 0.24).mul(hole))
})

export class TunnelWorld extends World {
	rock = { ...this.rock, tint: 0x6d7f86, sat: 0.35, gain: 0.9, rim: 0.7 }
	sky = [0x7fb4c8, 0x2a1d14, 1.05]
	key = { color: 0xb9e2ee, power: 8, at: [5, 20, -8] }
	fill = { color: 0xffa566, power: 1.9, at: [-8, 9, 12] }
	glow = { color: 0xff7a30, power: 70, reach: 16, at: [-6.6, 2.6, 1.8] }
	haze = [0.035, 0.02]
	airColor(dir) {
		return airColor(dir)
	}
	build() {
		// 火生在矮石墩上，不能憑空燒
		const pits = [
			[-7.2, 1.8, 1.7],
			[7.2, 2.6, 1.5],
			[-6.8, -6.4, 1.9],
			[6.9, -6.8, 1.7],
		]
		const fires = pits.flatMap(([x, z, w], i) => [
			{ x, y: 0.9, z, w: w * 1.3, h: w * 2.1, gain: 0.9 },
			{ x: x + (i % 2 ? 0.3 : -0.3), y: 0.85, z: z + 0.2, w, h: w * 1.4, gain: 0.8 },
		])
		this.root.add(flames(fires), motes(220, [0.42, 0.62, 0.7], 2.2, 0.35))
		const stands = this.load('pillar_basalt.glb').then((res) => {
			if (!res) return
			inkModel(res.scene, { ...this.rock, gain: 1 })
			for (const [x, z, w] of pits) {
				const c = res.scene.clone()
				c.scale.multiplyScalar(2.1 * w)
				c.position.set(x, -1.6, z)
				this.root.add(c)
			}
		})
		const walls = this.rocks(
			[
				[-12.4, 4.6, 20, 0.4],
				[12.6, 5.4, 20, 2.3],
				[-13.4, -4, 24, 1.7],
				[13.6, -3.4, 23, 4.1],
				[-13.2, 13.5, 24, 5.0],
				[13.4, 14.4, 25, 3.6],
				[-12.6, 24, 30, 2.2],
				[12.8, 25, 29, 1.1],
				[-4.5, 36, 34, 1.9],
				[6, 37, 32, 5.4],
				// 堵死去路的落石堆：越往上越小，頂端留一線冷光
				[-10.4, -14, 24, 3.0],
				[10.6, -13.6, 23, 0.2],
				[-4.4, -15.5, 17, 1.2],
				[4.8, -16, 18, 4.4],
				[0.4, -14.4, 12.5, 2.7],
				[-1.4, -20, 21, 5.8],
			],
			1.12,
			false,
		)
		// 斷掉的洞頂：從兩側斜伸進來，中間是破口。都在俯視鏡頭上方
		const roof = this.rocks(
			[
				[-9.5, -9, 16, 0.9, 13, 0.5],
				[9.8, -8, 17, 3.9, 13.5, -0.4],
				[-9, 22, 18, 2.4, 14, 0.3],
				[9, 21, 17, 5.2, 14, -0.3],
			],
			1.5,
			false, // 光就是從這裡的破口進來的
		)
		const chains = this.chains([
			[[-8.4, 15, -10], [7.8, 9.4, -11], 2.2, 1.2],
			[[8.8, 15.5, -7], [9.6, 4.5, -4], 0.4, 1.1],
		])
		return [stands, walls, roof, chains]
	}
}
