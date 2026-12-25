// 吊料道的四段劇情。每一段都有看得見的變化，關掉聲音也看得懂。
import { Moment } from '../../moments.js'
import { FREIGHT_AT } from '../../../../src/rules/arenas/freight.ts'

const ease = (a, b, t) => {
	const k = Math.max(0, Math.min(1, (t - a) / (b - a)))
	return k * k * (3 - 2 * k)
}
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k)

/** 石衛把車推到定位，走回自己站的地方，才發現有人 */
export class StillHauling extends Moment {
	long = 8.4
	settle({ world, past }) {
		world.haulers.place(99)
		if (past?.includes('freight')) world.cleared()
	}
	start({ sound }) {
		this.steps = 0
		sound('haul')
	}
	step({ world, sound }, t) {
		world.haulers.place(t)
		if (t < world.haulers.trip && t > this.steps * 0.75) {
			this.steps++
			sound('tread', { gain: 0.8 })
			world.shake(0.08)
		}
	}
	shot(_env, t) {
		const k = ease(0, 5, t),
			near = ease(5.2, 7.6, t),
			y = FREIGHT_AT.y
		return {
			eye: mix(
				mix([-1.1, y + 1.5, -12.6], [-0.7, y + 1.6, -14.2], k),
				[-1.1, y + 1.45, -16.4],
				near,
			),
			look: mix(mix([-3.1, y + 1, -18], [-1.2, y + 1.2, -22], k), [-1.7, y + 1.65, -22], near),
			fov: 42,
		}
	}
}

/** 牆上一排一排的鉛牌：來過的人都在這裡掛一面。越往裡越密 */
export class Tags extends Moment {
	long = 5
	start({ sound }) {
		sound('tags')
	}
	shot(_env, t) {
		const k = ease(0, this.long, t)
		return {
			eye: mix([-3.7, 4.05, -30.2], [-3.75, 4.3, -34.2], k),
			look: mix([-5.1, 3.95, -32.4], [-5.1, 4.25, -36.8], k),
			fov: 40,
		}
	}
}

/** 門裡沉沉地撞了一下：整條路跟著震，牌子響成一片。不借鏡頭 */
export class Thud extends Moment {
	long = 1.6
	hit = 0.35
	start() {
		this.done = false
	}
	step({ world, sound, puffs }, t) {
		world.swell(Math.max(0, 1 - Math.abs(t - this.hit - 0.1) / 0.9))
		if (t < this.hit || this.done) return
		this.done = true
		sound('gateThud')
		sound('tags')
		world.shake(0.7)
		for (const z of [-37.6, -39.8, -41.8])
			puffs.sparks({
				x: -3.2,
				y: 6.3,
				z,
				count: 16,
				spread: 1.3,
				life: 1.5,
				size: 0.016,
				color: 0xb09078,
			})
	}
}

/** 橋那頭的門：縫裡是紅的，前面站著一個人 */
export class FireGate extends Moment {
	long = 6.6
	hit = 3.4
	start({ sound }) {
		this.done = false
		sound('embers')
	}
	step({ world, sound }, t) {
		world.swell(Math.max(0, 1 - Math.abs(t - this.hit - 0.2) / 1.4))
		if (t < this.hit || this.done) return
		this.done = true
		sound('gateThud')
		world.shake(0.9)
	}
	shot(_env, t) {
		const k = ease(0, this.long, t)
		return {
			eye: mix([-2.2, 5.2, -45.4], [-2.8, 5.35, -50.2], k),
			look: mix([-3.2, 5.1, -60], [-3.2, 5.5, -63], k),
			fov: 40,
		}
	}
}
