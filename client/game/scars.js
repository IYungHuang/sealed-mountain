// 打在地上留下的裂痕：力從一點往幾個方向跑，跑到哪裂到哪，之後一直留著。
// 畫法在 gfx/ground.js（直接畫進石材，才會跟著打光、不會浮起來）。滿了從最舊的開始淡掉。
import { ARMS, scarArm, scarAt, SCARS } from '../gfx/ground.js'

/** 淡掉要多久（毫秒） */
const FADE = 1200
/** 劍孔那一圈碎裂多大 */
const HOLE = 0.4

export class Scars {
	/** onRun(點)：裂縫頭每跑一小段叫一次，用來揚灰 */
	constructor({ onRun = (_at) => {} } = {}) {
		this.onRun = onRun
		this.list = Array.from({ length: SCARS }, () => null)
		this.write()
	}
	/** 受力點裂開，縫還沒往外跑。wide：縫的根部多寬（公尺） */
	strike({ at, wide = 0.05 }) {
		let i = this.list.findIndex((s) => !s)
		if (i < 0) i = this.list.reduce((old, s, k) => (s.age > this.list[old].age ? k : old), 0)
		const scar = { at: { ...at }, ends: [], run: 0, wide, far: 0, age: 0, ran: 0, told: 0.5 }
		this.list[i] = scar
		// 永遠留一格給下一次：最舊的先開始淡
		const live = this.list.filter((s) => s && s.fade === undefined)
		if (live.length === SCARS) live.sort((a, b) => b.age - a.age)[0].fade = 0
		this.write()
		return scar
	}
	/** 縫往這些地方跑。ends：{ x, z, wide? }，wide 是主縫的幾成；run：每秒幾公尺 */
	split(scar, ends, run = 18) {
		if (!scar || !this.list.includes(scar) || scar.run) return
		scar.run = run
		scar.ends = ends.slice(0, ARMS).map((e) => ({ ...e }))
		scar.far = Math.max(0, ...scar.ends.map((e) => Math.hypot(e.x - scar.at.x, e.z - scar.at.z)))
	}
	/** 力跑出去多遠 */
	static reach(s) {
		return HOLE * Math.min(1, 0.4 + s.age / 120) + Math.min(s.far, (s.ran / 1000) * s.run)
	}
	/** 毫秒 */
	step(dv) {
		let moving = false
		this.list.forEach((s, i) => {
			if (!s) return
			const was = Scars.reach(s)
			s.age += dv
			if (s.run) s.ran += dv
			const now = Scars.reach(s)
			if (now !== was) moving = true
			for (; s.told < now; s.told += 0.7)
				for (const e of s.ends) {
					const long = Math.hypot(e.x - s.at.x, e.z - s.at.z)
					if (s.told > long) continue
					const k = s.told / long
					this.onRun({
						x: s.at.x + (e.x - s.at.x) * k,
						y: s.at.y,
						z: s.at.z + (e.z - s.at.z) * k,
					})
				}
			if (s.fade === undefined) return
			moving = true
			s.fade += dv
			if (s.fade > FADE) this.list[i] = null
		})
		if (moving) this.write()
	}
	write() {
		this.list.forEach((s, i) => {
			if (!s) scarAt[i].set(0, -99, 0, -1)
			else scarAt[i].set(s.at.x, s.at.y, s.at.z, Scars.reach(s))
			for (let k = 0; k < ARMS; k++) {
				const e = s?.ends[k],
					deep = s ? 1 - (s.fade ?? 0) / FADE : 0
				scarArm[i * ARMS + k].set(e?.x ?? 0, e?.z ?? 0, e ? s.wide * (e.wide ?? 1) : 0, deep)
			}
		})
	}
	drop() {
		this.list.fill(null)
		this.write()
	}
}
