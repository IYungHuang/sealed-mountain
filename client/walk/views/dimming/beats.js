// 漸暗的四段劇情。每一段都有看得見的變化，關掉聲音也看得懂。
import { Moment } from '../../moments.js'
import { LAMPS, THEIRS } from './lamps.js'

const ease = (a, b, t) => {
	const k = Math.max(0, Math.min(1, (t - a) / (b - a)))
	return k * k * (3 - 2 * k)
}
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k)

/** 前面那盞燈抖了幾下，熄了 */
export class Snuffed extends Moment {
	long = 4.2
	/** 哪一秒熄 */
	at = 2.3
	settle({ world }) {
		world.dim(LAMPS.last, 0)
	}
	start({ sound }) {
		this.out = false
		sound('wick')
	}
	step({ world, sound, puffs }, t) {
		if (this.out) return
		if (t < this.at) {
			// 先亮一下，再一次比一次低
			const sag = Math.max(0, Math.sin(t * 7.3) * Math.sin(t * 3.1)) * ease(0.3, 1.8, t)
			return world.dim(LAMPS.last, Math.max(0.06, 1 - 0.75 * sag - 0.55 * ease(1.6, this.at, t)))
		}
		this.out = true
		world.dim(LAMPS.last, 0)
		sound('snuff')
		const [x, y, z] = LAMPS.last.at
		for (let i = 0; i < 4; i++)
			puffs.smoke({
				x,
				y: y + 0.05 * i,
				z,
				size: 0.16 + i * 0.05,
				vy: 0.4,
				color: 0x777a80,
				life: 1900,
			})
	}
	shot(_env, t) {
		const k = ease(0, this.long, t)
		return {
			eye: mix([-0.75, 1.95, -10.9], [-0.55, 2, -11.5], k),
			look: mix([0.95, 2.3, -15.4], [0.7, 1.95, -17], k),
			fov: 42,
		}
	}
}

/** 封牆前面還站著三個人。最後面那個聽見了，慢慢轉過頭來 */
export class Backs extends Moment {
	long = 6
	settle({ world, past }) {
		// 打過了就不在了
		if (past?.includes('queue')) world.waiting.hide()
	}
	start({ sound }) {
		this.heard = false
		sound('coughFar')
	}
	step({ world, sound }, t) {
		if (t > 3.4 && !this.heard) {
			this.heard = true
			sound('pick')
		}
		world.waiting.notice(ease(3.5, 5.6, t))
	}
	shot(_env, t) {
		const k = ease(0, this.long, t)
		return {
			eye: mix([-1.5, 2.35, -20.9], [-0.35, 2.3, -23.4], k),
			look: mix([0.7, 2.15, -30], [1, 2.1, -29.5], k),
			fov: 40,
		}
	}
}

/** 牆上的線畫到這裡忽然變低：是另一個人接著畫的，高度只到腰 */
export class SmallHand extends Moment {
	long = 4
	start({ sound }) {
		sound('grit')
	}
	shot(_env, t) {
		const k = ease(0, this.long, t)
		return {
			eye: mix([-14.9, 3.15, -35.6], [-14.7, 3.45, -38.8], k),
			look: mix([-16.6, 3.0, -37.6], [-16.6, 3.35, -41.6], k),
			fov: 44,
		}
	}
}

/** 門框右邊、看不到的地方有人提著燈，光落在地上。它停了一下，往裡面走，熄了 */
export class LanternLeaves extends Moment {
	long = 6.4
	/** 走到哪一秒吹熄 */
	at = 5.2
	settle({ world }) {
		world.dim(THEIRS, 0)
	}
	start({ sound }) {
		this.out = false
		sound('lantern', { gain: 0.6 })
	}
	step({ world, sound }, t) {
		const k = ease(1.5, this.at, t)
		// 走路的一高一低
		world.lead(-55.4 - 3.6 * k, 0.03 * Math.sin(t * 8) * (k > 0 && k < 1 ? 1 : 0))
		world.dim(THEIRS, 1 - ease(this.at - 0.15, this.at, t))
		if (t < this.at || this.out) return
		this.out = true
		sound('snuff', { gain: 0.6 })
	}
	shot(_env, t) {
		const k = ease(0, this.long, t)
		return {
			eye: mix([-13.9, 4.65, -47], [-14.1, 4.55, -48.6], k),
			look: mix([-14.6, 4.2, -54], [-14.6, 4.15, -56], k),
			fov: 40,
		}
	}
}
