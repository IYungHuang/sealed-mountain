// 每隻魔王在畫面上的樣子：模型、站的位置、揮擊動作、斬波與結算用字。新魔王＝新的子類別，舞台不認得任何一隻。
import { Kiln, Smoulder, Temper } from './temper.js'

const pair = (s) => [
	{ rz: 2.5, s },
	{ rz: -2.5, s },
]

export class BossLook {
	/** assets/models 下的檔名 */
	model = ''
	/** 模型高度（公尺） */
	height = 10
	/** 站在地上、跟人差不多大；胸口高度與躍起多高 */
	walks = false
	chest = 3.6
	jump = 0
	/** 倒下後重新站起來要多久（毫秒） */
	rise = 300
	/** 腳底的位置與前傾 */
	at = [0, 0, -5.8]
	pitch = 0
	/** 風格化材質的參數，見 gfx/ink.js */
	ink = {}
	/** 血條釘在這個高度 */
	tagY = 9.8
	/** 斬波離手的 [高度, z] */
	fist = [3.4, -4.2]
	/** 每一招各段的斬波；沒有的用 anyWave，空陣列代表這一招自己有別的東西 */
	waves = {}
	anyWave = pair(2.7)
	/** 呼吸時上下浮動多少 */
	sway = 0.22
	/** 怒火從哪裡燒起來（模型未縮放時的座標） */
	heart = [0, 1.3, 0.1]
	/** 等不及時怎麼變，見 temper.js */
	temper = new Temper()
	win = ''
	again = '再戰'
	/** 打完接著去哪一關 { stage, text } */
	next = null
	wavesOf(move) {
		return this.waves[move] || this.anyWave
	}
	/** 第 i 段揮擊用哪一組動作：接在 Windup／Strike 後面的字 */
	arm(_move, _i) {
		return ''
	}
	/** 倒下的進度 0～1 → 往下沉多少 0～1 */
	sinkAt(k) {
		return k * k
	}
}

class Herlan extends BossLook {
	model = 'boss_lich.glb'
	height = 14.5
	at = [0, -5.2, -5.8]
	pitch = 0.12
	ink = { flat: 0.42, sat: 0.8, gain: 1.05, brush: 5, rim: 1.5, glow: 7 }
	waves = {
		cleave: [
			{ rz: 1.45, s: 2.8 },
			{ rz: 1.7, s: 3.3 },
		],
		slam: [
			{ rz: 0, s: 2.9, ground: 1 },
			{ rz: 0, s: 3.5, ground: 1 },
		],
		// 石雨與拖拽有自己的東西（stepRain、stepDrag），不用斬波
		rain: [],
		drag: [],
	}
	heart = [0, 1.8, 0.08]
	temper = new Smoulder()
	win = '赫蘭倒下了'
	again = '再戰赫蘭'
}

class Sentinel extends BossLook {
	model = 'boss_sentinel.glb'
	height = 7.2
	at = [0, -1.1, -6.3]
	ink = { flat: 0.4, sat: 0.9, gain: 1.5, brush: 5, rim: 1.5, glow: 6, bump: false }
	tagY = 6.9
	sway = 0.05
	waves = {
		slam: [{ rz: 0, s: 3.2, ground: 1 }],
		crush: [{ rz: 0, s: 3.6, ground: 1 }],
		combo: [...pair(2.7), { rz: 0, s: 3.6, ground: 1 }],
	}
	temper = new Kiln(2.6)
	win = '守衛倒下了'
	again = '再練一次'
	next = { stage: 'warden', text: '繼續深入' }
	arm(move, i) {
		if (move === 'slam' || i === 2) return ''
		return i % 2 ? 'L' : 'R'
	}
	// 先跪下，撐不住了才垮
	sinkAt(k) {
		const t = Math.max(0, (k - 0.5) / 0.5)
		return t * t
	}
}

class Warden extends Sentinel {
	win = '去路通了'
	next = null
	arm(move, i) {
		if (move === 'crush' || move === 'slam') return ''
		return i % 2 ? 'L' : 'R'
	}
}

/** 石衛：同一種石像，人形大小，站在橋上打 */
class Guard extends Sentinel {
	walks = true
	height = 2.5
	chest = 1.55
	jump = 1.7
	rise = 1500
	tagY = 2.7
	ink = { flat: 0.4, sat: 0.7, gain: 1.35, brush: 7, rim: 1.6, glow: 6, bump: false }
	waves = {}
	anyWave = []
	temper = new Kiln(0.9)
	win = ''
	next = null
	arm(move) {
		return move === 'swat' ? 'R' : ''
	}
}

const LOOKS = {
	guard: new Guard(),
	herlan: new Herlan(),
	sentinel: new Sentinel(),
	warden: new Warden(),
}
/** kind：敵人的種類（FoeDef.id） */
export const lookOf = (kind) => LOOKS[kind] || LOOKS.herlan
