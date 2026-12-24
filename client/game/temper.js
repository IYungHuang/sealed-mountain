// 敵人快忍不住時的四段情緒。段與段之間一次換到位，才察覺得到；漸變很難看出來。
// 走到哪一段由 fuses.js 說。
// 每一段是一個 Mood，每種敵人是一個 Temper；新敵人填自己的四段就好，誰來演、介面怎麼畫都不用動。
import { Color } from 'three/webgpu'

/** 介面的引信與敵人身上的光用同一組顏色 */
export const STAGE_COLOR = ['#a89f8c', '#ffb04a', '#ff4a26', '#fff1d8']

export class Mood {
	constructor(look) {
		/** 發光處燒成什麼顏色、多亮 */
		this.glow = 0xffa02e
		this.power = 1
		/** 身體輪廓被自己的光照亮多少 */
		this.halo = 0.09
		/** 從 look.heart 往外燒到多遠（模型未縮放時的公尺）；0 是保持原來的顏色 */
		this.reach = 0
		/** 每秒閃幾下、閃多深 0～1 */
		this.flicker = [0, 0]
		/** 兵器舉到蓄力動作的幾成 */
		this.raise = 0
		/** 往後收多少 */
		this.lean = 0
		/** 壓低身形多少公尺：蓄力時矮下去，頭也才留在俯視的畫面裡 */
		this.crouch = 0
		/** 盯著人看；不盯的時候四處張望 */
		this.stare = false
		/** 呼吸與晃動的快慢：0 是完全靜止 */
		this.stir = 1
		/** 換到這一段時震一下的幅度 */
		this.jolt = 0
		/** 身上持續冒出的東西，見 Shed */
		this.shed = null
		Object.assign(this, look)
	}
}
/** 持續從身上某處冒出來的東西 */
export class Shed {
	every = 100
	/** 從哪根骨頭 */
	bone = 'Head'
	emit(_at, _fx) {
		throw new Error('Shed.emit 要由子類別實作')
	}
}
/** 眼睛拖出的光痕：往上飄的亮點 */
export class EyeTrail extends Shed {
	every = 34
	constructor(size) {
		super()
		this.size = size
	}
	emit(at, { sparks }) {
		sparks({
			x: at.x,
			y: at.y + 0.2 * this.size,
			z: at.z + 0.16 * this.size,
			count: 2,
			speed: 0.25 * this.size,
			dy: 1.1 * this.size,
			color: 0xfff1d8,
			life: 0.55,
			size: 0.03 * this.size,
			spread: 0.3 * this.size,
		})
	}
}
/** 石頭繃到極限：碎屑往下掉 */
export class Crumble extends Shed {
	every = 90
	bone = 'Chest'
	constructor(size) {
		super()
		this.size = size
	}
	emit(at, { sparks, smoke }) {
		const { size } = this
		sparks({
			...at,
			count: 5,
			speed: 0.5 * size,
			dy: -1.6,
			color: 0xb9a48a,
			life: 0.8,
			size: 0.045 * size,
			spread: 0.9 * size,
		})
		if (Math.random() < 0.3)
			smoke({ ...at, size: 0.8 * size, color: 0x6a5a58, vy: -0.4, life: 700 })
	}
}

/** 一種敵人怎麼越來越按捺不住。moods 一定是四段 */
export class Temper {
	moods = [new Mood()]
	at(stage) {
		return this.moods[Math.min(stage, this.moods.length - 1)]
	}
}
/** 赫蘭：眼睛與杖頭由冷轉熱，越來越低、越來越靜 */
export class Smoulder extends Temper {
	moods = [
		new Mood(),
		new Mood({ power: 1.4, reach: 0.3, stare: true, stir: 0.5, jolt: 0.25, raise: 0.05 }),
		new Mood({
			power: 1.9,
			reach: 3,
			glow: 0xff2a10,
			flicker: [5, 0.45],
			stare: true,
			stir: 0.7,
			jolt: 0.45,
			raise: 0.2,
			lean: 0.1,
			crouch: 0.35,
		}),
		new Mood({
			power: 3.2,
			reach: 3,
			glow: 0xfff0d4,
			stare: true,
			stir: 0,
			jolt: 0.7,
			raise: 0.32,
			lean: -0.3,
			crouch: 0.45,
			shed: new EyeTrail(3),
		}),
	]
}
/** 死人：眼窩裡一點冷光，越等越亮；忍到極限盾往前一頂。只有眼睛會發光，盔甲不燒 */
export class Vigil extends Temper {
	moods = [
		new Mood({ power: 1.6, halo: 0.02 }),
		new Mood({ power: 3, halo: 0.05, reach: 0.4, stare: true, stir: 0.6, jolt: 0.12, raise: 0.05 }),
		new Mood({
			power: 4.2,
			halo: 0.1,
			reach: 3,
			glow: 0xff2a10,
			flicker: [5, 0.35],
			stare: true,
			stir: 0.9,
			jolt: 0.25,
			raise: 0.18,
		}),
		new Mood({
			power: 7,
			halo: 0.14,
			reach: 3,
			glow: 0xfff0d4,
			stare: true,
			stir: 0,
			jolt: 0.45,
			raise: 0.32,
			shed: new EyeTrail(0.5),
		}),
	]
}
/** 石像：紋路燒起來，石頭繃得掉屑。size：相對於人的大小；越小的紋路要越亮，遠看才看得到 */
export class Kiln extends Temper {
	constructor(size) {
		super()
		const bright = size < 1.5 ? 2.6 : 1,
			halo = size < 1.5 ? 0.42 : 0.12
		this.moods = [
			new Mood(),
			new Mood({
				power: 1.4 * bright,
				halo,
				reach: 0.65,
				stare: true,
				stir: 0.5,
				jolt: 0.2,
				raise: 0.05,
			}),
			new Mood({
				power: 2 * bright,
				halo,
				reach: 1.1,
				glow: 0xff2a10,
				flicker: [4, 0.4],
				stare: true,
				stir: 0.8,
				jolt: 0.35,
				raise: 0.26,
				lean: -0.12,
			}),
			new Mood({
				power: 3.2 * bright,
				halo: halo * 1.3,
				reach: 3,
				glow: 0xfff0d4,
				stare: true,
				stir: 0,
				jolt: 0.6,
				raise: 0.4,
				lean: -0.36,
				shed: new Crumble(size),
			}),
		]
	}
}

const TO = new Color()
/** 一個敵人此刻的情緒：換段時迅速到位，亮光先衝過頭再落回來 */
export class Feeling {
	constructor(temper) {
		this.temper = temper
		this.stage = 0
		this.color = new Color(temper.at(0).glow)
		this.power = temper.at(0).power
		this.raise = this.lean = this.reach = this.crouch = 0
		this.stir = 1
		this.surge = 0
		this.wait = 0
	}
	/** 回傳是不是剛往上換了一段 */
	step(dt, stage, time) {
		const up = stage > this.stage
		this.stage = stage
		const m = this.temper.at(stage),
			k = 1 - Math.exp(-dt * (stage ? 0.014 : 0.005))
		if (up) this.surge = 1
		this.surge *= Math.exp(-dt * 0.006)
		this.color.lerp(TO.set(m.glow), k)
		this.power += (m.power - this.power) * k
		for (const n of ['raise', 'lean', 'stir', 'reach', 'crouch']) this[n] += (m[n] - this[n]) * k
		const [hz, deep] = m.flicker
		this.lit =
			this.power * (1 - deep * (0.5 + 0.5 * Math.sin(time * hz * 6.283))) + this.surge * 1.6
		return up
	}
	get mood() {
		return this.temper.at(this.stage)
	}
	/** 該不該冒一次東西 */
	sheds(dt) {
		const { shed } = this.mood
		if (!shed) return null
		this.wait -= dt
		if (this.wait > 0) return null
		this.wait = shed.every
		return shed
	}
}
