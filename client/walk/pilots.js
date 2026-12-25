// 誰在帶這個人走：自己的手、連線傳來的位置、或跟著前面的人。畫面只認得 Pilot。
import { RUN } from '../../src/rules/walk/index.ts'
import { wrap } from './walker.js'

export const STROLL = 2.05
/** 起步與停下各要多久 */
const QUICKEN = 7

export class Pilot {
	constructor() {
		if (new.target === Pilot) throw new Error('Pilot 是抽象的')
	}
	/** 這一格走到哪、面向哪：{ to: { x, z }, turn } */
	lead(_walker, _dt) {
		throw new Error('Pilot.lead 要由子類別實作')
	}
}

/** 自己：方向以鏡頭為準 */
export class Hands extends Pilot {
	v = { x: 0, z: 0 }
	/** input()：{ x: 右, y: 前, run }；yaw()：鏡頭朝哪 */
	constructor({ input, yaw, held }) {
		super()
		Object.assign(this, { input, yaw, held })
	}
	lead(w, dt) {
		const { x, y, run } = this.held() ? { x: 0, y: 0, run: false } : this.input()
		const long = Math.hypot(x, y),
			pace = long ? (run ? RUN * 0.94 : STROLL) * Math.min(1, long) : 0,
			a = this.yaw() + Math.atan2(-x, y),
			k = 1 - Math.exp(-dt * QUICKEN)
		this.v.x += (Math.sin(a) * pace - this.v.x) * k
		this.v.z += (Math.cos(a) * pace - this.v.z) * k
		if (!long && Math.hypot(this.v.x, this.v.z) < 0.08) this.v = { x: 0, z: 0 }
		const to = w.area.slide(w.at, { x: w.at.x + this.v.x * dt, z: w.at.z + this.v.z * dt })
		return { to, turn: long ? a : w.turn }
	}
}

/** 別人的電腦在走：追著他最後回報的位置 */
export class Wire extends Pilot {
	constructor() {
		super()
		this.want = null
	}
	hear([x, z, turn]) {
		this.want = { x, z, turn }
	}
	lead(w, dt) {
		if (!this.want) return { to: w.at, turn: w.turn }
		const { x, z, turn } = this.want
		const dx = x - w.at.x,
			dz = z - w.at.z,
			far = Math.hypot(dx, dz)
		if (far > 6) return { to: { x, z }, turn }
		// 差得越遠追得越快，差一點點就用走的，不會一頓一頓
		const go = Math.min(far, Math.min(RUN * 1.3, 0.3 + far * 5) * dt),
			k = far > 0.02 ? go / far : 0
		return {
			to: { x: w.at.x + dx * k, z: w.at.z + dz * k },
			turn: far > 0.15 ? Math.atan2(dx, dz) : turn,
		}
	}
}

/** AI 隊友：踩著帶路人走過的地方，隔幾步跟著；他停下來就各自站開 */
export class Heel extends Pilot {
	v = 0
	/** leader()：帶路的人；rank：第幾個跟的 */
	constructor({ leader, rank }) {
		super()
		Object.assign(this, { leader, rank })
	}
	lead(w, dt) {
		const front = this.leader(),
			gap = 1.35 + this.rank * 1.15
		// 沿著他走過的路往回數
		let left = gap,
			goal = front.at,
			prev = front.at
		for (let i = front.trail.length - 1; i >= 0 && left > 0; i--) {
			const p = front.trail[i],
				d = Math.hypot(p.x - prev.x, p.z - prev.z)
			goal =
				d > left
					? { x: prev.x + ((p.x - prev.x) * left) / d, z: prev.z + ((p.z - prev.z) * left) / d }
					: p
			left -= d
			prev = p
		}
		// 不排成一直線：左右錯開，牆邊放不下就算了
		const side = (this.rank % 2 ? 1 : -1) * 0.62,
			aside = {
				x: goal.x + Math.cos(front.turn) * side,
				z: goal.z - Math.sin(front.turn) * side,
			}
		if (w.area.clear(goal, aside)) goal = aside
		const dx = goal.x - w.at.x,
			dz = goal.z - w.at.z,
			far = Math.hypot(dx, dz)
		if (far > 9) return { to: goal, turn: front.turn }
		// 站定了就不為一點點距離挪腳
		const want = far < (this.v < 0.1 ? 0.75 : 0.2) ? 0 : Math.min(RUN, 0.7 + far * 1.7)
		this.v += (want - this.v) * (1 - Math.exp(-dt * QUICKEN))
		if (!want && this.v < 0.08) this.v = 0
		const k = far > 0.01 ? Math.min(1, (this.v * dt) / far) : 0
		return {
			to: w.area.slide(w.at, { x: w.at.x + dx * k, z: w.at.z + dz * k }),
			turn: this.v > 0.3 ? Math.atan2(dx, dz) : w.turn + wrap(front.turn - w.turn) * dt,
		}
	}
}
