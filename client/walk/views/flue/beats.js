// 煙道的五段劇情。每一段都有看得見的變化，關掉聲音也看得懂。
import { Moment } from '../../moments.js'

const ease = (a, b, t) => {
	const k = Math.max(0, Math.min(1, (t - a) / (b - a)))
	return k * k * (3 - 2 * k)
}
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k)

/** 門在背後閂上：重重一聲，縫裡的火暗下去 */
export class Barred extends Moment {
	long = 5
	hit = 1.9
	settle({ world }) {
		world.bar(1)
	}
	start() {
		this.done = false
	}
	step({ world, sound, puffs }, t) {
		world.bar(ease(this.hit, this.hit + 1.6, t), Math.max(0, 1 - Math.abs(t - this.hit) / 0.5))
		if (t < this.hit || this.done) return
		this.done = true
		sound('gateShut')
		world.shake(0.8)
		for (const x of [-2.4, 0, 2.4])
			puffs.sparks({
				x,
				y: 5.6,
				z: 2.4,
				count: 18,
				spread: 1.4,
				life: 1.6,
				size: 0.018,
				color: 0xb09078,
			})
	}
	shot(_env, t) {
		const k = ease(0, this.long, t)
		return {
			eye: mix([1.1, 1.5, -5.4], [0.7, 1.35, -6.4], k),
			look: mix([0, 2.1, 3], [0, 2.7, 3], k),
			fov: 50,
		}
	}
}

/** 石頭裡鑽出三根黃銅導管，裡面還有東西在流：這裡已經不是山了 */
export class Brass extends Moment {
	long = 5.4
	start({ sound }) {
		sound('conduit')
	}
	shot(_env, t) {
		const k = ease(0, this.long, t)
		return {
			eye: mix([-1.1, 4.5, -17.75], [2.4, 5.1, -17.7], k),
			look: mix([1.6, 5.35, -20.3], [6.4, 6.05, -20.2], k),
			fov: 42,
		}
	}
}

/** 火還燒著，人剛走。行囊一個一個綁在同一條繩上；牆上那個一路看到的記號，石灰還在往下滴 */
export class Roped extends Moment {
	long = 9.4
	start({ sound }) {
		sound('embers')
	}
	shot(_env, t) {
		const a = ease(0, 4.4, t),
			b = ease(4.4, 6.2, t),
			c = ease(6.2, 9.4, t)
		return {
			eye: mix(
				mix([10.7, 5, -18.5], [11.6, 4.95, -18.9], a),
				mix([12.6, 5.5, -21.6], [13.1, 5.6, -21.4], c),
				b,
			),
			look: mix(mix([14.3, 4.35, -18.6], [15.2, 4.4, -21], a), [15.9, 5.62, -21], b),
			fov: 42,
		}
	}
}

/** 門洞外面：往上看不到頂、往下看不到底，主弦一路穿過去 */
export class Shaft extends Moment {
	long = 7.6
	start({ sound }) {
		this.done = false
		sound('strings')
	}
	step({ world, sound }, t) {
		if (t < 4.2 || this.done) return
		this.done = true
		world.pluck('mid', 0.8)
		sound('string')
	}
	shot(_env, t) {
		const k = ease(0, 5, t),
			down = ease(4.4, 7.4, t)
		return {
			eye: mix([11.2, 5.7, -25.9], [8.2, 5.9, -27.6], k),
			look: mix(mix([6.6, 16, -44], [4.6, 9.5, -44], k), [4.6, 3.2, -37.5], down),
			fov: 54,
		}
	}
}

/** 從繃緊的弦底下走過，它自己響了。不借鏡頭 */
export class Humming extends Moment {
	long = 1.4
	start({ world, sound }) {
		world.pluck('mid', 1)
		sound('string', { gain: 1.2 })
	}
}
