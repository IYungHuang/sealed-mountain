// 身上沾著的東西，敵我同一套，持續看得到：著火竄火星，沾油滴油，濕身滴水，沾冰冒寒氣。
// 每一種是一個 Coat；新的狀態補一個類別、登記進 COATS 就好，其他地方不用動。
import { Color } from 'three/webgpu'
import { ELEMENT_COLOR } from './ground.js'

const TINT = new Color()

/** at：{ x, y, z, w, h }，身體中央與寬高。fx：舞台的 { sparks, smoke } */
export class Coat {
	/** 多少毫秒冒一次 */
	every = 120
	/** 整個人染上的顏色與多濃；null 是不染 */
	tint = null
	/** 這一刻有多濃，0～1 */
	pulse(_time) {
		return 0.2
	}
	emit(_at, _fx) {
		throw new Error('Coat.emit 要由子類別實作')
	}
}
const somewhere = ({ x, y, z, w, h }) => ({
	x: x + (Math.random() - 0.5) * w,
	y: y + (Math.random() - 0.5) * h,
	z: z + Math.random() * 0.4,
})
export class Burning extends Coat {
	every = 45
	tint = ELEMENT_COLOR.fire
	/** 火光會晃 */
	pulse(time) {
		return 0.2 + 0.07 * Math.sin(time * 11) + 0.05 * Math.sin(time * 17.3)
	}
	emit(at, { sparks, smoke }) {
		const p = somewhere(at)
		sparks({
			...p,
			count: 4,
			speed: 0.7,
			dy: 2.4,
			color: Math.random() < 0.3 ? 0xffc070 : ELEMENT_COLOR.fire,
			life: 0.7,
			size: 0.034,
			spread: at.w * 0.2,
		})
		if (Math.random() < 0.6)
			smoke({
				...p,
				size: 0.4 + at.w * 0.34,
				color: Math.random() < 0.5 ? 0xff7a1c : 0xffb347,
				vy: 1.9,
				life: 420,
			})
	}
}
/** 往下滴的：油與水只差顏色與快慢 */
export class Dripping extends Coat {
	constructor(color, every) {
		super()
		this.color = color
		this.every = every
	}
	emit(at, { sparks }) {
		sparks({
			...somewhere(at),
			count: 2,
			speed: 0.25,
			dy: -1.8,
			color: this.color,
			life: 0.75,
			size: 0.036,
			spread: 0.12,
		})
	}
}
export class Frosted extends Coat {
	tint = ELEMENT_COLOR.ice
	/** deep：染得多濃 */
	constructor(every, deep) {
		super()
		this.every = every
		this.deep = deep
	}
	pulse() {
		return this.deep
	}
	emit(at, { sparks, smoke }) {
		const p = somewhere(at)
		sparks({
			...p,
			count: 2,
			speed: 0.3,
			dy: -0.35,
			color: ELEMENT_COLOR.ice,
			life: 1.1,
			size: 0.028,
			spread: 0.3,
		})
		if (Math.random() < 0.2)
			smoke({ ...p, size: 0.4 + at.w * 0.2, color: 0xbfe4f2, vy: -0.25, life: 900 })
	}
}
/** 中毒：身上飄出黃綠的濕氣，偶爾滴下來 */
export class Festering extends Coat {
	every = 150
	tint = ELEMENT_COLOR.poison
	pulse(time) {
		return 0.05 + 0.03 * Math.sin(time * 2.6)
	}
	emit(at, { sparks, smoke }) {
		const p = somewhere(at)
		smoke({
			...p,
			size: 0.35 + at.w * 0.22,
			color: ELEMENT_COLOR.poison,
			vy: 0.45,
			life: 900,
		})
		sparks({
			...p,
			count: 1,
			speed: 0.2,
			dy: -1.2,
			color: ELEMENT_COLOR.poison,
			life: 0.8,
			size: 0.034,
			spread: 0.1,
		})
	}
}
/** 被根鬚纏住：根本身是實體，見 roots.js；這裡只有掙扎時抖落的碎屑 */
export class Rooted extends Coat {
	every = 420
	emit(at, { sparks }) {
		sparks({
			...somewhere({ ...at, y: at.y - at.h * 0.3, h: at.h * 0.4 }),
			count: 2,
			speed: 0.4,
			dy: -0.7,
			color: ELEMENT_COLOR.wood,
			life: 0.9,
			size: 0.03,
			spread: 0.2,
		})
	}
}
/** 苔敷慢慢發作：身上浮起淡淡的綠點 */
export class Mending extends Coat {
	every = 260
	tint = 0x9db27a
	pulse(time) {
		return 0.05 + 0.04 * Math.sin(time * 2.1)
	}
	emit(at, { sparks }) {
		sparks({
			...somewhere(at),
			count: 1,
			speed: 0.12,
			dy: 0.55,
			color: 0xb9d28a,
			life: 1.2,
			size: 0.026,
			spread: 0.2,
		})
	}
}
/** 滿身的粉：整個人發白，一動就抖落一層 */
export class Powdered extends Coat {
	constructor(color, every, deep) {
		super()
		this.tint = color
		this.every = every
		this.deep = deep
	}
	pulse() {
		return this.deep
	}
	emit(at, { sparks, smoke }) {
		const p = somewhere(at)
		sparks({
			...p,
			count: 3,
			speed: 0.18,
			dy: -0.55,
			color: this.tint,
			life: 1.3,
			size: 0.028,
			spread: 0.25,
		})
		if (Math.random() < 0.35)
			smoke({ ...p, size: 0.5 + at.w * 0.3, color: this.tint, vy: -0.15, life: 1000 })
	}
}
/** 往上飄的：熱氣、羽絮 */
export class Rising extends Coat {
	constructor(color, every, rise) {
		super()
		this.color = color
		this.every = every
		this.rise = rise
	}
	emit(at, { sparks }) {
		sparks({
			...somewhere(at),
			count: 1,
			speed: 0.2,
			dy: this.rise,
			color: this.color,
			life: 1.1,
			size: 0.026,
			spread: 0.25,
		})
	}
}
/** 耳鳴與手抖：頭的高度一圈一圈細碎地跳 */
export class Shaken extends Coat {
	constructor(color, every) {
		super()
		this.color = color
		this.every = every
	}
	emit(at, { sparks }) {
		sparks({
			x: at.x,
			y: at.y + at.h * 0.52,
			z: at.z,
			count: 5,
			speed: 0.9,
			dy: 0.1,
			color: this.color,
			life: 0.35,
			size: 0.022,
			spread: 0.22,
		})
	}
}
/** 迷菇粉：粉霧繞著頭轉 */
export class Swirling extends Coat {
	constructor(color, every) {
		super()
		this.color = color
		this.every = every
		this.turn = 0
	}
	emit(at, { sparks }) {
		this.turn += 0.55
		const r = at.w * 0.5 + 0.35
		sparks({
			x: at.x + Math.cos(this.turn) * r,
			y: at.y + at.h * 0.42 + Math.sin(this.turn * 0.7) * 0.16,
			z: at.z + Math.sin(this.turn) * r,
			count: 4,
			speed: 0.12,
			dy: 0.15,
			color: this.color,
			life: 1,
			size: 0.05,
			spread: 0.12,
		})
	}
}
const COATS = {
	dusted: new Powdered(0xe9e3d4, 90, 0.9),
	crusted: new Powdered(0xf1e6da, 420, 0.1),
	mortared: new Powdered(0xb3aea4, 520, 0.06),
	fleet: new Rising(0xdfe8f2, 240, 0.5),
	keen: new Rising(0xe0a06c, 320, 0.8),
	rattled: new Shaken(0xe9e2d3, 420),
	daunted: new Shaken(0x9d90b8, 560),
	caked: new Powdered(0x9a7250, 460, 0.08),
	limber: new Rising(0xd9ac54, 420, 0.2),
	dazed: new Swirling(0xb7a0d8, 40),
	burning: new Burning(),
	oiled: new Dripping(ELEMENT_COLOR.oil, 110),
	wet: new Dripping(ELEMENT_COLOR.water, 90),
	chilled: new Frosted(170, 0.08),
	frozen: new Frosted(80, 0.26),
	poisoned: new Festering(),
	snared: new Rooted(),
	mending: new Mending(),
}

/** 把咬得多緊拉開一點，兩成的差別才看得出來 */
const shown = (grip) => Math.max(0.25, grip * grip)

/** 一個人身上全部的。worn：[{ id, grip }]，grip 見 rules/soak.ts 的 gripOf */
export class CoatLayer {
	constructor(fx) {
		this.fx = fx
		this.wait = {}
	}
	/** 把身上的顏色加進 light（受擊光，每幀重設） */
	light(light, worn, time) {
		for (const { id, grip } of worn) {
			const coat = COATS[id]
			if (!coat || coat.tint === null) continue
			const v = coat.pulse(time) * shown(grip)
			TINT.set(coat.tint)
			light.r += TINT.r * v
			light.g += TINT.g * v
			light.b += TINT.b * v
		}
	}
	step(dt, worn, at) {
		for (const { id, grip } of worn) {
			const coat = COATS[id]
			if (!coat) continue
			this.wait[id] = (this.wait[id] || 0) - dt
			if (this.wait[id] > 0) continue
			const much = shown(grip)
			this.wait[id] = coat.every / much
			coat.emit({ ...at, w: at.w * Math.sqrt(much), h: at.h * much }, this.fx)
		}
	}
}
