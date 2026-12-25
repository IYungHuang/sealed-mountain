// 一段劇情怎麼演：鏡頭看哪、什麼時候響、什麼東西動。沒有一個字的說明，看得懂就是看得懂。
// 新的一段＝新的子類別，由那段路的場景登記（views/）。
import * as THREE from 'three/webgpu'

export class Moment {
	/** 演多久（秒）；這段時間不能走 */
	long = 3
	/** 過去的已經演過：直接變成演完的樣子。env.past：已經發生的全部 */
	settle(_env) {}
	start(_env) {}
	/** t：演了幾秒 */
	step(_env, _t, _dt) {}
	/** 鏡頭放哪、看哪；null 是不借鏡頭 */
	shot(_env, _t) {
		return null
	}
}

export class MomentPlayer {
	now = null
	line = []
	/** beats：{ id: Moment }；env：場景、聲音、鏡頭 */
	constructor(beats, env) {
		this.beats = beats
		this.env = env
		this.seen = new Set()
	}
	/** past：伺服器說已經發生的。first：剛進場，之前的不重演 */
	sync(past, first) {
		for (const id of past) {
			if (this.seen.has(id)) continue
			this.seen.add(id)
			const beat = this.beats[id]
			if (!beat) continue
			if (first) beat.settle({ ...this.env, past })
			else this.line.push(beat)
		}
	}
	get busy() {
		return !!this.now
	}
	step(dt) {
		if (!this.now && this.line.length) {
			this.now = { beat: this.line.shift(), t: 0 }
			this.now.beat.start(this.env)
		}
		const { now, env } = this
		if (!now) return
		now.t += dt
		now.beat.step(env, now.t, dt)
		const shot = now.t < now.beat.long ? now.beat.shot(env, now.t) : null
		env.cam.loan = shot && {
			fov: shot.fov,
			eye: new THREE.Vector3(...shot.eye),
			look: new THREE.Vector3(...shot.look),
		}
		if (now.t >= now.beat.long) this.now = null
	}
}
