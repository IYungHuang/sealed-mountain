// 衣服：一位英雄穿哪一份模型、上色參數，以及出招時哪裡亮起來。
// 平時是拆了徽記的舊制服，出招才還原當年的光彩。新的一套只加一個子類別、登記進 LIVERIES。
import { uniform } from 'three/tsl'
import { Color } from 'three/webgpu'

/** 命中之後亮多久才退（毫秒）、亮到幾成。沒寫的招式用 FLARE */
const FLARE = { hold: 600, power: 1 }
/** 守護靠重量取勝，不靠亮 */
const FLARES = { guard: { hold: 300, power: 0.72 } }

export class Livery {
	hero = ''
	file = ''
	/** 拆掉可替換裝備後的身體模型；null 表示尚未拆件 */
	bare = null
	/** 給 inkModel 的上色參數 */
	paint = {}
	/** 出招亮起的顏色；null 是這套衣服沒有會亮的部位 */
	flare = null
	/** 徽記與內裡各多亮 */
	crest = 3
	lining = 1.8

	/** 一個人身上的一份：同一套衣服可以有好幾個人穿，各亮各的 */
	wear() {
		return new Worn(this)
	}
}

export class Worn {
	/** 0 是舊制服，1 是全亮 */
	level = 0
	constructor(livery) {
		this.livery = livery
		this.flare =
			livery.flare === null
				? null
				: { color: uniform(new Color(livery.flare)), crest: uniform(0), lining: uniform(0) }
	}
	get paint() {
		return this.flare ? { ...this.livery.paint, flare: this.flare } : this.livery.paint
	}
	/** beat：{ t, impactT } 這一招演到哪；沒有在演是 null */
	step(dt, beat) {
		if (!this.flare) return
		const to = goal(beat)
		this.level += (to - this.level) * (1 - Math.exp(-dt / (to > this.level ? 90 : 380)))
		// 起手只有針腳亮，出手那一刻內裡才整片亮
		this.flare.crest.value = this.livery.crest * this.level
		this.flare.lining.value = this.livery.lining * Math.max(0, this.level - 0.45) ** 1.5 * 2.4
	}
}
function goal(beat) {
	if (!beat) return 0
	if (beat.impactT === null || beat.t < beat.impactT) return 0.5 * Math.min(1, beat.t / 500)
	const { hold, power } = FLARES[beat.card] || FLARE
	return beat.t - beat.impactT < hold ? power : 0
}

/** 騎士：當年送封山令的信使。甲冑原本幾乎全黑，調亮 */
class Courier extends Livery {
	hero = 'knight'
	file = 'hero_knight_courier.glb'
	bare = 'hero_knight_courier_bare.glb'
	paint = { flat: 0.3, sat: 1, gain: 1.7, brush: 7, rim: 1.6 }
	flare = 0xdce8f5
}
/** 法師：當年替封坑隊算時間的學者。測桿上的覘板跟著徽記一起亮 */
class Timekeeper extends Livery {
	hero = 'mage'
	file = 'hero_mage_timer.glb'
	bare = 'hero_mage_timer_bare.glb'
	paint = { flat: 0.4, sat: 1, gain: 1.35, brush: 7, rim: 1.6 }
	flare = 0xb8b6ff
}
/** 弓手：當年守在風井口的城防弓兵 */
class Warden extends Livery {
	hero = 'archer'
	file = 'hero_archer_warden.glb'
	bare = 'hero_archer_warden_bare.glb'
	paint = { flat: 0.4, sat: 1.05, gain: 1.05, brush: 7, rim: 1.2 }
	flare = 0xe6efd2
}
/** 聖騎士：當年挨家告訴家屬「裡面沒有活人」的布告人 */
class Crier extends Livery {
	hero = 'paladin'
	file = 'hero_paladin_crier.glb'
	bare = 'hero_paladin_crier_bare.glb'
	paint = { flat: 0.4, sat: 1, gain: 1.1, brush: 7, rim: 1.6 }
	flare = 0xffd98a
}
/** 順序同 rules/heroes.ts 的 HEROES */
export const LIVERIES = [new Courier(), new Timekeeper(), new Warden(), new Crier()]
export const LIVERY_BY_HERO = Object.fromEntries(LIVERIES.map((l) => [l.hero, l]))
export const liveryOf = (hero) => LIVERY_BY_HERO[hero] || null
