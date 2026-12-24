// 每隻魔王在畫面上的樣子：模型、站的位置、揮擊動作、斬波與結算用字。新魔王＝新的子類別，舞台不認得任何一隻。
import { ButtressLook } from './buttress.js'
import { SetPiece } from './setpieces.js'
import { GAZE } from './pose/gaze.js'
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
	/** 模型的原點就在身體中央：手上的長兵器不該把人擠歪 */
	rooted = false
	/** 頭能轉多少，見 pose/gaze.ts */
	gaze = GAZE
	/** 各階段會剝落的外殼，見 pose/shedding.ts */
	sheds = []
	/** 頂著、靠著的大東西，見 buttress.js；沒有是 null */
	buttress = null
	/** 跟著牠出現的佈景，見 setpieces.js */
	setpieces = []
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
	/** 各階段平常站著的動作 { phase（從第幾階段開始）, clip, length（秒） }；沒有的用 Idle */
	stances = []
	stanceAt(phase) {
		return this.stances.findLast((s) => phase >= s.phase) || null
	}
	/** 倒下的進度 0～1 → 往下沉多少 0～1 */
	sinkAt(k) {
		return k * k
	}
}

/** 外殼骨頭的編號在 [from, to) 之間 */
const plates = (from, to) => (bone) =>
	bone.startsWith('Shell') && +bone.slice(5) >= from && +bone.slice(5) < to

/** 倒在火門上的巨型石衛：腰抵著門，臉被赫蘭撐著 */
class FallenGuard extends ButtressLook {
	model = 'guard_fallen.glb'
	scale = 12
	turn = [0.5, -0.12, 0]
	palm = [4.6, 6.2, -8.6]
	gap = [0, 0.9, -0.55]
	grips = [
		{ phase: 0, bone: 'Press' },
		// 頂不住了：石頭壓到肩上，連身體一起頂
		{ phase: 2, bone: 'PressBare', palm: [3.7, 6.4, -7.8], turn: [0.7, -0.12, 0] },
	]
	limb = { upper: 'LeftUpperArm', lower: 'LeftLowerArm', hand: 'HandL', lowerLength: 0.329 }
	heart = [-0.13, 1.8, 0.4]
	slip = [-0.1, -0.25, 0.75]
	tip = 0.05
	ink = { flat: 0.42, sat: 0.9, gain: 2.6, brush: 4, rim: 1.5, glow: 2.4, bump: false }
	// 臉上的門楣石：最後一段才掉，露出底下的臉
	sheds = [{ phase: 2, takes: plates(0, 20) }]
}

/** 橋的最後一排石板被他壓穿，翹起的石板跟他長在一起 */
class Breach extends SetPiece {
	model = 'breach.glb'
	replaces = ['slab_0_0', 'slab_1_0', 'slab_2_0']
}

/** 他頂門之前自己摘下來的王冠，斜放在橋邊的石墩上 */
class LaidCrown extends SetPiece {
	model = 'crown.glb'
	at = [2.78, 1.0, -3.55]
	turn = [0.2, 0.5, -0.16]
	scale = 0.62
	ink = { rim: 1.8, brush: 3, metal: 0.35 }
}

/** 用身體頂住火門的老國王：岩殼先裹住全身，打一段掉一段 */
class Herlan extends BossLook {
	model = 'boss_herlan.glb'
	height = 14.8
	rooted = true
	// 頭罩在石頭裡，轉不開；低頭太多，眼縫會被額頭的石簷遮住
	gaze = { ...GAZE, yaw: 0.42, down: 0.15, wander: 0.22 }
	sheds = [
		{ phase: 1, takes: plates(0, 20) },
		{ phase: 2, takes: plates(20, 80) },
	]
	at = [0, -5.2, -5.8]
	pitch = 0.12
	ink = { flat: 0.18, sat: 0.9, gain: 1.7, brush: 5, rim: 1.4, glow: 5 }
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
	// 熱從頂著門的左肩傳進身體
	heart = [0.42, 1.4, -0.05]
	temper = new Smoulder()
	buttress = new FallenGuard()
	setpieces = [new Breach(), new LaidCrown()]
	// 頂不住了：背抵著門，兩手都撐開
	stances = [{ phase: 2, clip: 'IdleLast', length: 2.133 }]
	win = '赫蘭倒下了'
	again = '再戰赫蘭'
	// 橫掃一來一回、石雨是拿門閂頓地、拖拽是往回抽；直劈與砸地都從頭頂砸下
	arm(move, i) {
		if (move === 'sweep') return i % 2 ? 'Back' : 'Sweep'
		return move === 'rain' ? 'Call' : move === 'drag' ? 'Back' : ''
	}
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
