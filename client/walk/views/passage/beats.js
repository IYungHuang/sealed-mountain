// 這段路的三段劇情。每一段都有看得見的變化，關掉聲音也看得懂。
import { Moment } from '../../moments.js'

const ease = (a, b, t) => {
	const k = Math.max(0, Math.min(1, (t - a) / (b - a)))
	return k * k * (3 - 2 * k)
}
const mix = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k)

/** 山門在背後自己合上：一道冷光越來越窄，最後沒有了 */
export class GateShuts extends Moment {
	long = 5
	/** 哪一秒開始動、哪一秒撞上 */
	from = 0.9
	hit = 3.1
	settle({ world }) {
		world.setGate(0)
	}
	start({ sound }) {
		this.shut = false
		sound('gateMove')
	}
	step({ world, sound, puffs }, t) {
		const k = Math.max(0, Math.min(1, (t - this.from) / (this.hit - this.from)))
		// 越關越快
		world.setGate(1 - k * k * (0.35 + 0.65 * k))
		if (k < 1 || this.shut) return
		this.shut = true
		sound('gateShut')
		world.shake(1)
		for (let i = 0; i < 9; i++) {
			const x = -2.6 + i * 0.65
			puffs.smoke({
				x,
				y: 0.15 + (i % 3) * 0.12,
				z: 2.2,
				size: 1.1 + (i % 2) * 0.5,
				vx: x * 0.25,
				vz: -1.5,
				vy: 0.25,
				life: 2600,
				color: 0x6f747c,
			})
		}
		for (const x of [-2.2, -0.9, 0.4, 1.8])
			puffs.sparks({ x, y: 8.4, z: 2.1, count: 16, spread: 0.8, life: 1.7, size: 0.02 })
	}
	shot(_env, t) {
		const k = ease(0, this.long, t)
		return {
			eye: mix([-1.15, 1.25, -11.6], [-0.85, 1.35, -10.6], k),
			look: mix([0.25, 2.1, 0], [0.1, 1.9, 0], k),
			fov: 46,
		}
	}
}

/** 封死的門後面有人在敲 */
export class Knocks extends Moment {
	long = 5.4
	/** 敲在第幾秒；最後那一下輕得多，也遲得多 */
	hits = [1.1, 1.75, 2.4, 4.1]
	start() {
		this.done = 0
	}
	step({ world, sound, puffs }, t) {
		while (this.done < this.hits.length && t >= this.hits[this.done]) {
			const weak = this.done === this.hits.length - 1
			this.done++
			sound(weak ? 'knockFar' : 'knock')
			world.knock(weak ? 0.25 : 1)
			for (let i = 0; i < (weak ? 2 : 6); i++) {
				const y = 2.35 + Math.random() * 1.9,
					z = -28.2 + (Math.random() - 0.5) * 1.7
				puffs.sparks({
					x: -18.72,
					y,
					z,
					count: weak ? 5 : 12,
					dx: weak ? 0.2 : 0.8,
					dy: 0.1,
					spread: 0.25,
					color: 0xa9a294,
					size: 0.013,
					life: 0.9,
				})
				if (!weak)
					puffs.smoke({
						x: -18.6,
						y,
						z,
						size: 0.42,
						vx: 0.5,
						vy: 0.05,
						color: 0xa9a294,
						life: 1500,
					})
			}
		}
	}
	shot(_env, t) {
		const k = ease(0.2, this.long, t)
		return {
			eye: mix([-15.4, 3.75, -30.6], [-16.2, 3.6, -29.9], k),
			look: mix([-19, 3.25, -28.3], [-19, 3.2, -28.2], k),
			fov: 42,
		}
	}
}

/** 上面那一層有人走過去：前後兩個背著鎬的，最後一個大得多 */
export class LampsPass extends Moment {
	long = 6.6
	settle({ world }) {
		world.walkers.hide()
	}
	start({ world, sound }) {
		world.walkers.show()
		this.rung = 0
		sound('lantern')
	}
	step({ world, sound }, t, dt) {
		world.walkers.step(t, dt)
		const beat = Math.floor(t / 1.35)
		if (beat > this.rung) {
			this.rung = beat
			sound(beat % 2 ? 'pick' : 'lantern', { gain: 0.8 })
		}
		if (t >= this.long) world.walkers.hide()
	}
	shot(_env, t) {
		const k = ease(0, this.long, t)
		return {
			eye: mix([-13.7, 6.25, -41.9], [-13.9, 6.3, -43], k),
			look: mix([-14.9, 6.5, -52], [-15, 6.55, -52], k),
			fov: 44,
		}
	}
}
