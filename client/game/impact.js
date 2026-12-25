// 重的東西落地：一次 Shock 從落點傳出去，鏡頭、地面、布景與聲音各自回應。
// 誰打的、多重由敵人的 BossLook 說（weight、forceOf）；要多一種反應就多一個 Receiver，交給 ImpactField。
import { BossCine } from './core.js'

const { clamp, lerp, smooth } = BossCine

export class Shock {
	/** at：落點（舞台座標）；power：1 是把人震得站不穩；kind：'blow' 打下來、'step' 踩一步 */
	constructor({ at, power, kind = 'blow' }) {
		this.at = { x: at.x, z: at.z }
		this.power = power
		this.kind = kind
	}
}

/** 收到震動的一方 */
export class Receiver {
	constructor() {
		if (new.target === Receiver) throw new Error('Receiver 是抽象的')
	}
	/** 多遠還感覺得到（公尺）：這個距離剩一半 */
	range = 9
	/** 低於這個就當作沒事 */
	least = 0.05
	/**
	 * 站在哪裡感受；null 是就在落點
	 * @returns {{ x: number, z: number } | null}
	 */
	where() {
		return null
	}
	/**
	 * felt：傳到這裡還剩多少
	 * @param {Shock} _shock
	 * @param {number} _felt
	 */
	take(_shock, _felt) {
		throw new Error('Receiver.take 要由子類別實作')
	}
	/** @param {number} _dv 毫秒 */
	step(_dv) {}
	calm() {}
}

/** 一場戰鬥裡的震動：依距離晚一點、弱一點地傳給每一個 Receiver */
export class ImpactField {
	/** 每毫秒傳多遠（公尺） */
	static SPEED = 0.06
	constructor(receivers) {
		this.receivers = receivers
		this.waves = []
	}
	strike(shock) {
		for (const to of this.receivers) {
			const p = to.where(),
				far = p ? Math.hypot(p.x - shock.at.x, p.z - shock.at.z) : 0,
				felt = shock.power / (1 + (far / to.range) ** 2)
			if (felt >= to.least) this.waves.push({ to, shock, felt, left: far / ImpactField.SPEED })
		}
	}
	step(dv) {
		const due = []
		this.waves = this.waves.filter((w) => {
			w.left -= dv
			if (w.left > 0) return true
			due.push(w)
			return false
		})
		for (const w of due) w.to.take(w.shock, w.felt)
		for (const r of this.receivers) r.step(dv)
	}
	calm() {
		this.waves = []
		for (const r of this.receivers) r.calm()
	}
}

/** 鏡頭：往下一沉再彈回來，不是亂抖；蓄力時先慢慢退開壓低，落下那一刻才還回去 */
export class CameraRattle extends Receiver {
	static MOST = 1.9
	/** 小個子的腳步傳不到鏡頭 */
	least = 0.16
	/** ear：() => 站在哪；strain：() => 牠現在繃得多緊 0～1 */
	constructor({ ear, strain = () => 0 }) {
		super()
		this.where = ear
		this.strain = strain
		this.calm()
	}
	calm() {
		this.y = this.vy = this.roll = this.vr = this.grit = this.brace = this.age = 0
	}
	take({ at }, felt) {
		const k = Math.min(CameraRattle.MOST, felt),
			side = Math.sign(at.x - (this.where()?.x ?? 0)) || 1
		this.vy = Math.min(this.vy, -3.2 * k)
		this.vr = side * 0.3 * k
		this.grit = Math.max(this.grit, k)
		this.brace *= 0.25
	}
	step(dv) {
		this.age += dv
		for (let left = Math.min(dv, 100) / 1000; left > 0; left -= 0.008) {
			const h = Math.min(0.008, left)
			this.vy += (-480 * this.y - 13 * this.vy) * h
			this.vr += (-480 * this.roll - 13 * this.vr) * h
			this.y += this.vy * h
			this.roll += this.vr * h
		}
		this.grit *= Math.exp(-dv * 0.011)
		const want = this.strain()
		this.brace += (want - this.brace) * (1 - Math.exp(-dv * (want > this.brace ? 0.004 : 0.012)))
	}
	/** 疊在機位上：pos、look 直接改，回傳要多轉多少。toward：鏡頭看出去的方向 */
	apply(pos, toward) {
		const t = this.age
		pos.y += this.y - this.brace * 0.16
		pos.x += Math.sin(t * 0.083) * this.grit * 0.018
		pos.y += Math.sin(t * 0.101 + 1.3) * this.grit * 0.018
		pos.addScaledVector(toward, -0.42 * this.brace)
		return this.roll
	}
}

/** 落點：一圈灰貼著地推出去，小石頭跳起來 */
export class GroundBurst extends Receiver {
	least = 0.16
	/** env：{ fx, rubble, floorAt(x, z)（沒有地面回傳 null） } */
	constructor(env) {
		super()
		this.env = env
	}
	puff(x, z, k, out) {
		const y = this.env.floorAt(x, z)
		if (y === null) return
		this.env.fx.smoke({
			x,
			y: y + 0.12,
			z,
			vx: out[0],
			vz: out[1],
			vy: 0.35,
			size: 0.7 + 0.8 * k,
			color: 0x77706a,
			life: 700 + 350 * k,
		})
	}
	take({ at, kind }, felt) {
		const k = Math.min(1.6, felt)
		if (kind === 'step') return this.puff(at.x, at.z, k * 0.8, [0, 0])
		const arms = Math.round(5 + 5 * k)
		for (let i = 0; i < arms; i++) {
			const a = (i / arms) * Math.PI * 2 + Math.random() * 0.4,
				s = Math.sin(a),
				c = Math.cos(a),
				r = 0.4 + 0.3 * k
			this.puff(at.x + s * r, at.z + c * r, k, [s * 2.6 * k, c * 2.6 * k])
		}
		// 不是被打碎的，是被震得跳起來的
		for (let i = 0; i < Math.round(7 * k); i++) {
			const a = Math.random() * 6.283,
				r = 0.5 + Math.random() * 2.2 * k,
				x = at.x + Math.sin(a) * r,
				z = at.z + Math.cos(a) * r,
				y = this.env.floorAt(x, z)
			if (y !== null)
				this.env.rubble.drop(
					{ x, y: y + 0.08, z },
					lerp(0.05, 0.13, Math.random()) * (0.7 + 0.4 * k),
					0.4,
					[0, 2 + 2.2 * k * Math.random(), 0],
				)
		}
	}
}

/** 布景：每一件零件自己決定怎麼動，見 Piece.on 的 shock */
export class SetTremor extends Receiver {
	/** tremble：(event) => 交給場上的零件 */
	constructor(tremble) {
		super()
		this.tremble = tremble
	}
	take({ at, kind }, felt) {
		this.tremble({ type: 'shock', at, power: felt, step: kind === 'step' })
	}
}

/** 聲音：越重越低 */
export class Boom extends Receiver {
	least = 0.2
	/** play：({ gain, rate }) => void */
	constructor(play, ear) {
		super()
		this.play = play
		this.where = ear
	}
	take({ kind }, felt) {
		const k = Math.min(1.6, felt)
		if (kind === 'step') this.play({ gain: 0.5 * k, rate: 0.72 })
		else this.play({ gain: 0.35 + 0.5 * k, rate: 1.05 - 0.24 * k })
	}
}

/** 離落點 far 公尺的東西晃多大 */
export const shakenAt = (power, far, range = 7) =>
	clamp(power, 0, 2) * (1 - smooth(range * 0.35, range, far))
