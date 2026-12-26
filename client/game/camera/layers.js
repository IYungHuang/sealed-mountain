import { BossCine } from '../core.js'
import { CameraLayer } from './layer.js'
import { onFloor } from '../../../src/rules/arena.ts'
import { space } from './space.js'

const near = (rate, dt) => 1 - Math.exp(-dt * rate)
/** 胸口離腳底多高（公尺）；鏡頭收到的 hero 是胸口 */
const EYE = 1.55

/** 墊底：大廳與結算。永遠佔滿，其他層疊在它上面 */
export class WatchLayer extends CameraLayer {
	constructor(fov) {
		super('watch')
		this.w = 1
		this.fov = fov
		this.dolly = 8.4
		this.to = { x: 0, y: 0 }
		this.lean = { x: 0, y: 0 }
	}
	step(f) {
		this.dolly += (8.4 - f.push * 0.45 - this.dolly) * Math.min(1, f.dt * 7)
		// 滑鼠只讓鏡頭緩緩平移，視線仍鎖著赫蘭。兩段緩衝讓起步與停下都平順
		const ease = near(5, f.rdt),
			{ to, lean } = this
		to.x += (f.mouse.x - to.x) * ease
		to.y += (f.mouse.y - to.y) * ease
		lean.x += (to.x - lean.x) * ease
		lean.y += (to.y - lean.y) * ease
	}
	shot(f) {
		const { at } = this,
			x = f.camX
		at.pos.x = x * 0.42
		at.pos.y = 2.05
		at.pos.z = this.dolly
		at.look.x = x * 0.12
		at.look.y = 3.85
		at.look.z = -6.2
		at.pos.x += this.lean.x * 0.4 * f.lean
		at.pos.y += this.lean.y * 0.16 * f.lean
		at.fov = this.fov
		return at
	}
}

/** 繞著場地看的鏡頭：方向與遠近由玩家的 Orbit 決定，子類別只給俯角、距離與看哪裡 */
class OrbitLayer extends CameraLayer {
	constructor(id, orbit, { centre, pitch, far, fov }) {
		super(id)
		Object.assign(this, { orbit, centre, pitch, far, fov })
	}
	shot(f) {
		const at = this.orbit.pivot(this.centre, f.hero)
		return this.place(space().keep(this.orbit.eye(at, this.pitch, this.far)), at, this.fov)
	}
	get share() {
		return BossCine.smooth(0, 1, this.w)
	}
}

/** 觀戰：還沒輪到自己或已經做完了，從隊伍後方看全場 */
export class ObserveLayer extends OrbitLayer {
	constructor(orbit) {
		super('observe', orbit, {
			centre: { x: 0, y: 2.1, z: -1.2 },
			pitch: 0.36,
			far: 14.5,
			fov: 56,
		})
	}
	step(f) {
		const to = f.fighting ? 1 : 0
		if (f.reduced || f.sway < 0.5) this.w = to
		else this.glide(to, 0.9, f.rdt)
	}
}

/** 俯視走位：不跟滑鼠，地面才點得準 */
export class FieldLayer extends OrbitLayer {
	constructor(orbit) {
		super('field', orbit, {
			centre: { x: 0, y: 0, z: 0.5 },
			pitch: Math.atan2(13.8, 15.5),
			far: Math.hypot(13.8, 15.5),
			fov: 52,
		})
	}
	/** 有東西飛在天上時，退開、放平一點、往上看，人與牠才都在畫面裡 */
	static SOAR = { back: 0.34, flat: 0.36, up: 2.9, wide: 12 }
	/** 現在為天上的東西讓了多少：1 是一般大小的飛到最高，更大的到 1.5 */
	soar = 0
	/** 自己站上高處時，鏡頭跟著上去：每高一公尺抬多少、退多少，往他那邊靠幾成 */
	static PERCH = { up: 0.5, back: 0.035, toward: 0.07 }
	/** 現在當作站在多高（公尺） */
	perch = 0
	shot(f) {
		const { back, flat, up, wide } = FieldLayer.SOAR,
			k = this.soar,
			p = FieldLayer.PERCH,
			high = this.perch,
			at = this.orbit.pivot({ ...this.centre, ...space().overhead.centre }, f.hero)
		at.y += up * k + p.up * high
		at.z += (f.hero.z - at.z) * p.toward * high
		return this.place(
			space().keep(
				this.orbit.eye(
					at,
					this.pitch - flat * k,
					this.far * space().overhead.near * (1 + back * k + p.back * high),
				),
			),
			at,
			this.fov + wide * k,
		)
	}
	step(f) {
		const high = Math.min(1.5, (f.aloft || 0) / 4.6)
		this.soar += (high - this.soar) * (f.reduced || !this.w ? 1 : near(2.2, f.rdt))
		// 平台一層以上才算高處，路緣與石板的起伏不動鏡頭
		const perch = Math.max(0, f.hero.y - EYE - 0.5)
		this.perch += (perch - this.perch) * (f.reduced || !this.w ? 1 : near(2.6, f.rdt))
		const to = f.field ? 1 : 0
		if (f.field && (f.sway < 0.5 || f.reduced)) this.w = 1
		else this.glide(to, 0.45, f.rdt)
	}
	/** 鏡頭拉好了，可以點地面 */
	get settled() {
		return this.w > 0.97
	}
}

/** 爬梯時靠過去看側影：從梯子外側偏一邊的地方看，兩邊挑看得比較清楚的 */
export class ClimbLayer extends CameraLayer {
	/** 離梯子往外、往側邊多遠（公尺） */
	static OUT = 3
	static SIDE = 3.9
	constructor(floor) {
		super('climb')
		this.floor = floor
		this.ladder = null
	}
	step(f) {
		const on = f.ladder && !f.reduced
		if (f.ladder && f.ladder !== this.ladder) this.aim((this.ladder = f.ladder))
		this.w = f.reduced ? 0 : this.w + ((on ? 1 : 0) - this.w) * near(6, f.rdt)
	}
	/** 從這一側看過去，路上有幾成是空地 */
	open(ladder, side) {
		let n = 0
		for (let k = 0.05; k <= 1; k += 0.05)
			if (onFloor(this.floor, ladder.off(ClimbLayer.OUT * k, side * ClimbLayer.SIDE * k))) n++
		return n
	}
	aim(ladder) {
		const side = this.open(ladder, 1) >= this.open(ladder, -1) ? 1 : -1,
			eye = ladder.off(ClimbLayer.OUT, side * ClimbLayer.SIDE),
			at = ladder.off(0.1, side * -0.1)
		this.place({ ...eye, y: ladder.y + 1.2 }, { ...at, y: ladder.y + 0.55 }, 50)
	}
	shot() {
		return this.at
	}
	get share() {
		return this.w > 0.002 ? BossCine.smooth(0, 1, this.w) : 0
	}
}

/** 送別：人形的敵人倒下時靠近看他，門在他背後。直接切過去，停到結算收起來 */
export class FarewellLayer extends CameraLayer {
	/** 從多遠慢慢推到多近（身高的幾倍）、推多久（秒） */
	static FAR = 1.8
	static NEAR = 1.43
	static TIME = 5
	/** 正面被人或柱子擋住時，往兩旁找 */
	static TURNS = [-0.35, 0.35, -0.7, 0.7, -1.05, 1.05, -1.5, 1.5]
	constructor() {
		super('farewell')
		this.t = 0
		this.turn = null
	}
	step(f) {
		this.w = f.fallen ? 1 : 0
		this.t = f.fallen ? this.t + f.rdt : 0
		if (!f.fallen) this.turn = null
		else this.turn ??= this.pick(f.fallen)
	}
	/** 站在 a 這個方向、離 d 公尺 */
	eye({ x, z, tall }, a, far) {
		const d = Math.min(far, space().roomBehind({ x, z }, a))
		return { x: x + Math.sin(a) * d, y: tall * 0.51, z: z + Math.cos(a) * d }
	}
	/** 盡量從正面看；他背對著來路時停在側面，背景仍然是他守的東西 */
	pick(fallen) {
		const { facing, tall, blocks = [] } = fallen,
			front = Math.max(-1, Math.min(1, Math.atan2(Math.sin(facing), Math.cos(facing)))),
			at = { x: fallen.x, y: tall * 0.47, z: fallen.z }
		const cost = (turn) => {
			const p = this.eye(fallen, front + turn, FarewellLayer.FAR * tall)
			let n = Math.abs(turn) * 0.5 + (space().free(p, 0.3) ? 0 : 6)
			// 牆太近退不開，會貼在身上拍
			n += Math.max(0, 1.4 - space().roomBehind(fallen, front + turn) / tall) * 4
			n += Math.min(3, space().relief ? space().relief.clear(p, [at]) - p.y : 0) * 2
			for (const b of blocks) n += Math.max(0, (b.r || 1.5) - BossCine.segDist(p, at, b)) * 4
			return n
		}
		return front + FarewellLayer.TURNS.reduce((a, b) => (cost(b) < cost(a) ? b : a))
	}
	shot(f) {
		const { x, z, tall } = f.fallen,
			k = f.reduced ? 1 : BossCine.smooth(0, FarewellLayer.TIME, this.t),
			d = FarewellLayer.FAR + (FarewellLayer.NEAR - FarewellLayer.FAR) * k
		return this.place(this.eye(f.fallen, this.turn, d * tall), { x, y: tall * 0.47, z }, 44, f.lift)
	}
}

/** 選招：亮出選單時決定機位，選單開著就不換邊 */
export class MenuLayer extends CameraLayer {
	constructor() {
		super('menu')
		this.set = null
	}
	step(f) {
		const { open, home, foe, frameFor } = f.menu
		const key = home && [home.x + home.z, f.aspect, foe].join()
		if (open && home && (!this.set || this.set.key !== key)) {
			const fr = frameFor(home),
				shot = BossCine.menuCam(fr.into(home), f.aspect, fr.duel)
			this.set = fr.from([shot.pos]).camera(shot)
			this.set.dir *= fr.side || 1
			this.set.key = key
			this.set.y = home.y
		}
		if (!open && this.w < 0.02) this.set = null
		const to = open ? 1 : 0
		if (f.cut && open) this.w = 1
		else if (f.reduced) this.w = to
		else if (f.sway < 0.5) this.w = 0
		else this.glide(to, 0.35, f.rdt)
	}
	shot(f) {
		const { set } = this
		return this.place(set.pos, set.look, set.fov, f.lift + set.y)
	}
	get share() {
		return this.set ? BossCine.smooth(0, 1, this.w) : 0
	}
	get leads() {
		return this.w > 0.3
	}
	/** 選單排在英雄的哪一側 */
	get dir() {
		return this.set ? this.set.dir : 1
	}
}

/** 敵人要揮了：朝他推近一點點，不轉向，再切到格擋 */
export class LeadLayer extends CameraLayer {
	static PUSH = 0.08
	constructor() {
		super('lead')
	}
	step(f) {
		this.w = f.reduced ? 0 : LeadLayer.PUSH * BossCine.smooth(0, 1, f.lead)
	}
	shot(f, { pos, look, fov }) {
		const go = (p) => ({
			x: p.x + f.leadTo.x - pos.x,
			y: p.y + f.leadTo.y - pos.y,
			z: p.z + f.leadTo.z - pos.z,
		})
		return this.place(go(pos), go(look), fov)
	}
	get leads() {
		return false
	}
}
