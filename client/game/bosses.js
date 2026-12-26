// 每隻魔王在畫面上的樣子：模型、站的位置、揮擊動作、斬波與結算用字。新魔王＝新的子類別，舞台不認得任何一隻。
import { Loosed } from './arrows.js'
import { ButtressLook } from './buttress.js'
import { Cast, Lash, Orbit, Overhead } from './lash.js'
import { Breath, Fissure, Hurled, Quake, Trundled } from './reach.js'
import { Weathering } from './rubble.js'
import { Fired } from './shots.js'
import { Dangle, Footing, Grown, Tether, Train, Worn } from './trappings.js'
import { GAZE } from './pose/gaze.js'
import { FALLEN } from './pose/shedding.ts'
import { Kiln, Smoulder, Temper, Vigil } from './temper.js'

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
	/** 站著揮的招往前踏多遠（公尺）；踏到離人 gap 公尺就停 */
	lunge = 0
	gap = 1.5
	/** 直衝時從人旁邊偏開多少公尺 */
	veer = 0
	/** 背對著人打的招 */
	backward = []
	/** 走路 { clip, length（一圈幾秒）, stride（一圈走幾公尺）, speed（每秒幾公尺）, beats（踩下去的時刻 0～1） }；沒有的直接滑過去 */
	walk = null
	/** 兵器很重的才有，見 core.js 的 bossPose */
	heft = null
	/** 哪些招是場上別的東西代打的，見 set/onlookers.js */
	helpers = []
	/** 打在地上不震的招，或特別重的：{ 招式: 倍數 } */
	force = {}
	/** 多有份量：1 是一個站起來兩人高的人掄著大鎚 */
	get weight() {
		return Math.min(1.5, Math.max(0.15, (this.height - 1.2) / 2.7))
	}
	forceOf(move, heavy = false) {
		return this.weight * (this.force[move] ?? 1) * (heavy ? 1.3 : 1)
	}
	/** 倒下後重新站起來要多久（毫秒） */
	rise = 300
	/** 體型倍率：外觀的長度與鏡頭退多開都看它 */
	size = 1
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
	/** 模型上有披風骨鏈，要即時解算 */
	drapes = false
	/** 各階段會剝落的外殼，見 pose/shedding.ts */
	sheds = []
	/** 剝落時會不會帶出碎石；鐵做的不會 */
	rocky = true
	/** 隔著距離打過去的招：{ 招式: (actor) => Reach }，見 reach.js */
	reaches = {}
	/** 身上會動的配件：[(actor) => Trapping]，見 trappings.js */
	trappings = []
	/** 換落腳處時不用走的：整段盪過去的動作 { clip, length（秒）, up（最高離地多少）, from、to（這段動作的幾成到幾成在移動） }；見 foes.js 的 Swinger */
	swings = null
	/** 提著東西時手舉在哪：{ at（從腳底算，面朝 +z）, limb }；沒有就不舉 */
	lifts = null
	/** 站著時手撐在牆上：{ at（手腕，舞台座標）, until（第幾階段以前）, limb }，見 leaning.js；沒有是 null */
	leans = null
	/** 頂著、靠著的大東西，見 buttress.js；沒有是 null */
	buttress = null
	win = ''
	again = '再戰'
	/** 打完接著去哪一關 { stage, text } */
	next = null
	wavesOf(move) {
		return this.waves[move] || this.anyWave
	}
	/** 每一招各段的動作後綴；沒有的用預設 '' */
	arms = {}
	/** 第 i 段揮擊用哪一組動作：接在 Windup／Strike 後面的字 */
	arm(move, _i) {
		return this.arms[move] || ''
	}
	/** 各階段平常站著的動作 { phase（從第幾階段開始）, clip, length（秒） }；沒有的用 Idle */
	stances = []
	stanceAt(phase) {
		return this.stances.findLast((s) => phase >= s.phase) || null
	}
	/**
	 * 多高度敵人各高度對應的待機與空間偏移；沒有是 null
	 * @type {Record<string, any> | null}
	 */
	altitudes = null
	/** 飛著的時候，模型原點比規則說的高度再高多少 */
	hover = 0
	/**
	 * 在空中出手時會低掠到人面前的招式 { 招式: { alt: 掠過時離地多高, short: 停在人前幾公尺 } }
	 * @type {Record<string, { alt: number, short: number }>}
	 */
	swoops = {}
	altitudeAt(height) {
		return this.altitudes?.[height] || this.altitudes?.air || null
	}
	/**
	 * 高度切換與特殊演出動作 { 名稱: { clip, length, from?, to? } }
	 * @type {Record<string, { clip: string, length: number, from?: string, to?: string }>}
	 */
	transitions = {}
	/**
	 * 分身／幻影外觀差異資料；建立實例時一次決定 castShadow 與隱藏子網格，不可在執行中切換。
	 * @type {Record<string, { castShadow: boolean, hide?: string[], rim?: number, [k: string]: any }> | null}
	 */
	/** 換位置不用走的 */
	blinks = false
	/**
	 * size：身高倍率，gain：明暗倍率
	 * @type {Record<string, { castShadow?: boolean, hide?: string[], rim?: number, size?: number, gain?: number }> | null}
	 */
	shades = null
	shadeOf(kind = 'real') {
		return this.shades?.[kind] || this.shades?.real || null
	}
	/** 倒下後鏡頭靠近看他多久才結算（毫秒）；0 是不看 */
	linger = 0
	/** 倒下的進度 0～1 → 往下沉多少 0～1 */
	sinkAt(k) {
		return k * k
	}
}

/** 外殼骨頭的編號在 [from, to) 之間 */
const plates = (from, to) => (bone) =>
	bone.startsWith('Shell') && +bone.slice(5) >= from && +bone.slice(5) < to

/** 倒在火門上的巨型石衛：背抵著門，下巴壓在赫蘭左肩上，整張臉朝外 */
class FallenGuard extends ButtressLook {
	model = 'guard_fallen.glb'
	scale = 13
	turn = [0.95, -0.12, 0]
	palm = [3.46, 5.7, -4.6]
	gap = [0.3, 0.7, -0.4]
	grips = [
		{ phase: 0, bone: 'Press' },
		// 一階段比一階段壓得低
		{ phase: 1, bone: 'Press', palm: [3.39, 5.2, -4.5], turn: [0.98, -0.14, 0.03] },
		{ phase: 2, bone: 'Press', palm: [3.39, 4.6, -4.4], turn: [1.02, -0.16, 0.06] },
	]
	limb = { upper: 'LeftUpperArm', lower: 'LeftLowerArm', hand: 'HandL', lowerLength: 0.329 }
	heart = [0.12, 1.91, 0.19]
	slip = [-0.1, -0.25, 0.75]
	tip = 0.05
	ink = { flat: 0.42, sat: 0.9, gain: 2.6, brush: 4, rim: 1.5, glow: 2.4, bump: false }
	// 頭越垂越歪，臉照血量一塊塊崩；靠赫蘭那一側的眼睛撐到最後
	sag = {
		bone: 'Skull',
		stops: [
			{ at: 0, turn: [0, 0, 0] },
			{ at: 1, turn: [0.05, 0.03, -0.1] },
			{ at: 2, turn: [0.12, 0.05, -0.22] },
			{ at: 3, turn: [0.2, 0.08, -0.36] },
		],
		tremble: [0.004, 0.7],
	}
	sheds = [
		{ phase: 0.6, takes: plates(40, 41) },
		{ phase: 1, takes: plates(0, 10) },
		{ phase: 1.35, takes: plates(41, 42) },
		{ phase: 1.7, takes: plates(42, 43) },
		{ phase: 2, takes: plates(10, 40) },
		{ phase: 2.25, takes: plates(43, 44) },
		{ phase: 2.5, takes: plates(45, 46) },
		{ phase: 2.75, takes: plates(44, 45) },
	]
	// 開場只有破口深處一點紅；崩到最後火光爬滿半張臉
	smolder = {
		color: '#ff5a12',
		stops: [
			{ at: 0, burn: [0.25, 0.1, 0.2] },
			{ at: 1, burn: [0.6, 0.5, 0.35] },
			{ at: 2, burn: [1.1, 1, 0.55] },
			{ at: 3, burn: [2, 1.7, 0.75] },
		],
	}
	spill = [-3, 0, 2.6]
	weathering = new Weathering([
		{ every: [1.8, 4], count: [1, 3], size: [0.1, 0.24] },
		{ every: [0.9, 2.2], count: [2, 5], size: [0.12, 0.36] },
		{ every: [0.35, 1.1], count: [3, 7], size: [0.14, 0.42] },
	])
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
	// 肩膀頂著石衛的下巴，門閂插在橋上撐著；一階段比一階段沉
	stances = [
		{ phase: 1, clip: 'IdleWorn', length: 2.133 },
		{ phase: 2, clip: 'IdleLast', length: 2.133 },
	]
	win = '赫蘭倒下了'
	again = '再戰赫蘭'
	// 橫掃一來一回、石雨是拿門閂頓地、拖拽是往回抽；直劈與砸地都從頭頂砸下
	arm(move, i) {
		if (move === 'sweep') return i % 2 ? 'Back' : 'Sweep'
		return move === 'rain' ? 'Call' : move === 'drag' ? 'Back' : ''
	}
}

class Sentinel extends BossLook {
	model = 'guard_stone.glb'
	height = 7.2
	at = [0, -1.1, -6.3]
	ink = { flat: 0.3, sat: 1, gain: 2.7, brush: 5, rim: 1.5, glow: 6, bump: false }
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

/** 旋臂木人：民兵練刀的靶。底座釘在地上，上面的立柱會轉；沒有眼睛，出手看配重往哪邊擰 */
class Quintain extends Sentinel {
	model = 'boss_quintain.glb'
	height = 6.27
	rooted = true
	at = [0, 0, -5.6]
	ink = { brush: 6, rim: 0.7, grain: 0.7 }
	// 木頭與沙袋，不是石像：甩過來沉，停下來還會晃
	heft = { windup: 640, stick: 90, tail: 620 }
	chest = 2.9
	tagY = 6.6
	sway = 0
	temper = new Temper()
	rocky = false
	trappings = [(a) => new Footing(a, { bone: 'Base' })]
	win = '木人散了'
	sinkAt() {
		return 0
	}
}
/** 趕集日的那一座：多掛了一圈沙袋 */
class RiggedQuintain extends Quintain {
	model = 'boss_quintain_rigged.glb'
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
	ink = { flat: 0.3, sat: 1, gain: 3, brush: 7, rim: 1.6, glow: 6, bump: false }
	waves = {}
	anyWave = []
	temper = new Kiln(0.9)
	win = ''
	next = null
	arm(move) {
		return move === 'swat' ? 'R' : ''
	}
}

/** 搬石衛：同一種石衛，會走路，會推車 */
class Hauler extends Guard {
	model = 'foe_hauler.glb'
	lunge = 1.1
	gap = 1.9
	walk = { clip: 'Walk', length: 1.5, stride: 1.2, speed: 1.9, beats: [0, 0.5] }
	reaches = { heave: (a) => new Trundled(a) }
	win = '石衛散了'
	again = '再闖卸貨場'
	arm(move) {
		return move === 'heave' ? 'Haul' : super.arm(move)
	}
}

/** 門衛隊長：盾舉在身前的死人，會走、會衝。倒下時跪著，不沉進地裡：他守到最後 */
class Brann extends BossLook {
	walks = true
	rooted = true
	drapes = true
	lunge = 2.2
	gap = 2.8
	linger = 2200
	model = 'boss_brann.glb'
	height = 3.6
	chest = 2.1
	rise = 1500
	tagY = 3.9
	heart = [0.08, 1.78, 0.1]
	gaze = { ...GAZE, yaw: 0.5, down: 0.3, wander: 0.15 }
	ink = { flat: 0.25, sat: 0.75, gain: 1.7, brush: 7, rim: 1.5, glow: 5 }
	anyWave = []
	temper = new Vigil()
	win = '布倫放下了盾'
	again = '再闖山門'
	arm(move, i) {
		if (move === 'sweep') return i % 2 ? 'Back' : 'Sweep'
		if (move === 'charge') return 'Charge'
		return move === 'lock' ? 'Lock' : ''
	}
	sinkAt() {
		return 0
	}
}

/** 滲在他們身體裡與地縫裡的氣 */
const GAS = 0x7c8238
/** 礦工住處的人：死了還排著隊，倒下時就地躺平，不沉進地裡 */
class Digger extends BossLook {
	walks = true
	rooted = true
	rise = 1500
	anyWave = []
	/** 每一招用哪一套手臂動作；沒寫的用預設那一套 */
	arms = {}
	arm(move) {
		return this.arms[move] || ''
	}
	sinkAt() {
		return 0
	}
}
/** 礦工的左手，見 pose/limb.ts */
const MINER_ARM = {
	upper: 'LeftUpperArm',
	lower: 'LeftLowerArm',
	hand: 'HandL',
	lowerLength: 0.305,
	lowerEnd: [0.125, -0.275, 0.045],
}
class Miner extends Digger {
	model = 'foe_miner.glb'
	height = 2.1
	chest = 1.35
	jump = 0.5
	lunge = 0.7
	gap = 1.4
	tagY = 2.35
	heart = [0, 1.3, 0.1]
	ink = { flat: 0.25, sat: 0.7, gain: 1.3, brush: 7, rim: 1.4, glow: 5 }
	temper = new Vigil()
	arms = { hurl: 'Hurl', cough: 'Cough' }
	force = { hurl: 0, cough: 0 }
	lifts = { at: [0.42, 1.56, 0.47], limb: MINER_ARM }
	walk = { clip: 'Walk', length: 1.25, stride: 1.38, speed: 2.7, beats: [0, 0.5] }
	reaches = {
		hurl: (a) => new Hurled(a, { part: 'pick' }),
		cough: (a) => new Breath(a, { color: GAS }),
	}
}
/** 排隊的人：一來就是一群，用減過面的模型，高矮深淺各差一點 */
class Waiting extends Miner {
	model = 'foe_waiting.glb'
	height = 1.98
	shades = {
		s0: {},
		s1: { size: 0.95, gain: 0.8 },
		s2: { size: 1.04, gain: 1.12 },
		s3: { size: 0.98, gain: 0.68, hide: ['tailL', 'tailR'] },
		s4: { size: 1.01, gain: 0.92, hide: ['knot', 'tailL', 'tailR'] },
	}
}
/** 排第一的人：在牆上敲了很久 */
class FrontOfLine extends Miner {
	height = 2.25
	tagY = 2.5
	leans = {
		at: { x: 0.02, y: 2.02, z: -6.16 },
		until: 1,
		limb: MINER_ARM,
	}
	linger = 2600
	win = '隊伍散了'
	again = '再去排隊'
}
/** 坑馬：頭低著拉車拉到死，韁繩還在 */
class PitHorse extends Digger {
	model = 'foe_horse.glb'
	height = 2.5
	chest = 1.5
	lunge = 0.5
	gap = 2
	tagY = 2.75
	heart = [0, 1.25, 0.3]
	ink = { flat: 0.25, sat: 0.7, gain: 1.35, brush: 7, rim: 1.4, glow: 5 }
	temper = new Vigil()
	veer = 0.95
	backward = ['kick']
	arms = { gallop: 'Charge', kick: 'Kick' }
	walk = { clip: 'Walk', length: 1.5, stride: 1.56, speed: 2.4, beats: [0, 0.25, 0.5, 0.75] }
}
/** 領班：雨衣、繩腰帶、一把大鎚；點名時舉手叫人 */
class Gaffer extends Digger {
	model = 'boss_gaffer.glb'
	height = 4.3
	chest = 2.6
	lunge = 1.7
	gap = 3.1
	linger = 2200
	tagY = 4.6
	heft = { windup: 1000, stick: 150, tail: 1050 }
	force = { drag: 0.6, roll: 1.25 }
	walk = { clip: 'Walk', length: 1.7, stride: 2.47, speed: 2.3, beats: [0, 0.5] }
	heart = [0, 1.3, 0.1]
	gaze = { ...GAZE, yaw: 0.5, down: 0.3, wander: 0.2 }
	ink = { flat: 0.25, sat: 0.85, gain: 0.8, brush: 7, rim: 1.1, glow: 5 }
	temper = new Vigil()
	arms = { drag: 'Drag', roll: 'Call' }
	reaches = {
		crack: (a) => new Fissure(a, { start: 3.1, color: GAS }),
		roll: (a) => new Quake(a),
	}
	win = '領班點完了名'
	again = '再進住處'
	arm(move, i) {
		return move === 'swing' ? (i % 2 ? 'Back' : 'Sweep') : super.arm(move)
	}
}

/** 黑翼：第 11 層風井的巨型飛獸；三種高度各用哪個待機、特殊演出動作都寫成資料，不寫死在 foes.js */
class BlackWing extends BossLook {
	/** 體型倍率（使用者 2026-12-25 要求放大五成）；底下的長度都乘上它 */
	size = 1.5
	walks = true
	rooted = true
	lunge = 2.0
	gap = 4.0 * this.size
	jump = 2.6
	rise = 1500
	linger = 2200
	model = 'boss_blackwing.glb'
	// 依展翅總高縮放：倍率 1 時 5.085m 對應翼展 11.0m（靜置肩高約 3.0m，落地待機抬頭挺胸約 3.4m）
	height = 5.085 * this.size
	chest = 3.0 * this.size
	tagY = 5.4 * this.size
	heart = [0, 1.18, 0.34]
	/** 發亮的眼睛：綁定姿勢下的位置（模型座標），掛在頭骨上 */
	eyes = {
		bone: 'Head',
		eyes: [
			[0.1, 1.42, 0.91],
			[-0.1, 1.42, 0.91],
		],
		radius: 0.13 * this.size,
	}
	gaze = { ...GAZE, yaw: 0.65, down: 0.35, up: 0.3, wander: 0.2 }
	ink = { flat: 0.25, sat: 0.55, gain: 2.3, brush: 6, rim: 2, glow: 4 }
	anyWave = []
	temper = new Vigil()
	hover = 0.2
	/** 三種高度各對應哪個待機動作、高度偏移、命中點、血條高度與受擊／倒下版本 */
	altitudes = {
		air: {
			clip: 'Idle',
			length: 2.4,
			y: 2.6 * this.size,
			chest: 3.4 * this.size,
			tagY: 5.8 * this.size,
			hit: 'Hit',
			fall: 'Fall',
		},
		perch: {
			clip: 'IdlePerch',
			length: 2.8,
			y: 3.2 * this.size,
			chest: 3.2 * this.size,
			tagY: 5.2 * this.size,
			perchOffset: [0, -0.3, -0.8].map((v) => v * this.size),
			hit: 'Hit',
			fall: 'Fall',
		},
		ground: {
			clip: 'IdleGround',
			length: 2.8,
			y: -0.35 * this.size,
			chest: 2.6 * this.size,
			tagY: 4.5 * this.size,
			hit: 'HitGround',
			fall: 'FallGround',
		},
	}
	/** 各招式對應的 Windup / Strike 後綴 */
	swoops = { rake: { alt: 0.9, short: 1.7 * this.size } }
	helpers = ['mob']
	// 羽毛落下來不震，風與爪子其次，撞下來最重
	force = { stoop: 1, gale: 0.8, rake: 0.7, scatter: 0.3, mob: 0 }
	arms = { stoop: 'Stoop', gale: 'Gale', rake: 'Rake', scatter: 'Scatter', mob: 'Scatter' }
	arm(move) {
		return this.arms[move] || ''
	}
	/** 起降、結冰摔落、換階段怒吼、倒下靜止等演出動作 */
	transitions = {
		takeoff: { clip: 'Takeoff', length: 1.2, from: 'ground', to: 'air' },
		land: { clip: 'Land', length: 1.2, from: 'air', to: 'ground' },
		iceFall: { clip: 'IceFall', length: 1.4, from: 'air', to: 'ground' },
		roar: { clip: 'Roar', length: 1.6 },
		down: { clip: 'Down', length: 1.0 },
	}
	win = '黑翼落下了'
	again = '再入風井'
	sinkAt() {
		return 0
	}
}

/** 靜默修女 伊芙：第 17 層坑道魔王；分身外觀差異由 shades 資料宣告，不寫死在 foes.js */
class Eve extends BossLook {
	walks = true
	rooted = true
	lunge = 1.6
	gap = 2.2
	rise = 1500
	linger = 2400
	/** 換位置時熄一下，從別處再亮起來 */
	blinks = true
	model = 'boss_eve.glb'
	height = 4.0
	walk = { clip: 'Walk', length: 1.2, stride: 2.0, speed: 2.2, beats: [0, 0.5] }
	chest = 2.5
	tagY = 4.3
	heart = [0, 1.38, 0.08]
	gaze = { ...GAZE, yaw: 0.55, down: 0.25, up: 0.25, wander: 0.25 }
	ink = { flat: 0.12, sat: 0.55, gain: 1.05, brush: 6, rim: 0.8, glow: 3 }
	anyWave = []
	temper = new Vigil()
	stances = [
		{ phase: 1, clip: 'IdleRage', length: 2.4 },
		{ phase: 2, clip: 'IdleBroken', length: 3.0 },
	]
	// 頭巾在第二階段落下；裙襬慢半拍；燈自己垂著
	trappings = [
		(a) => new Worn(a, { mesh: 'hood_up', to: 1 }),
		(a) => new Worn(a, { mesh: 'hood_down', from: 1 }),
		(a) =>
			new Train(a, {
				bones: [
					{ bone: 'Hem', sway: 1 },
					{ bone: 'Skirt', sway: 0.45 },
				],
			}),
		(a) => new Dangle(a, { bone: 'Lantern' }),
	]
	arms = { knock: 'Knock', lantern: 'Lantern', gather: 'Gather', hush: 'Hush', cling: 'Gather' }
	/** 頭巾落下之後動作放開來 */
	wide = ['Lantern', 'Gather']
	arm(move, _hit, phase = 0) {
		const arm = this.arms[move] || ''
		return phase >= 1 && this.wide.includes(arm) ? arm + 'Wide' : arm
	}
	transitions = {
		down: { clip: 'Down', length: 1.0 },
	}
	// 真身有影、顯示 handprints 子網格；分身沒有影子、隱藏 handprints、輪廓光略弱
	shades = {
		real: { castShadow: true, hide: [], rim: 1.0 },
		decoy: { castShadow: false, hide: ['handprints'], rim: 0.78 },
	}
	win = '伊芙放下了燈'
	again = '再入坑道'
	sinkAt() {
		return 0
	}
}

/** 計時者：第 18～22 層議會石造執行者；三階轉換，第三階段剝落外殼與胸口鉛錘（Shell0..Shell15） */
class Timekeeper extends BossLook {
	walks = true
	rooted = true
	lunge = 1.6
	gap = 2.4
	rise = 1500
	linger = 2600
	model = 'boss_timekeeper.glb'
	height = 3.4
	walk = { clip: 'Walk', length: 1.4, stride: 2.15, speed: 1.8, beats: [0, 0.5] }
	heft = { windup: 700, stick: 110, tail: 750 }
	force = { toll: 1.25, fall: 1.35, sweep: 0.9, seal: 1.1 }
	chest = 2.2
	tagY = 3.7
	heart = [0, 1.38, 0.08]
	gaze = { ...GAZE, yaw: 0.45, down: 0.2, up: 0.2, wander: 0.1 }
	ink = { flat: 0.28, sat: 0.3, gain: 0.72, brush: 6, rim: 1.1, glow: 3 }
	anyWave = []
	temper = new Vigil()
	// 第三階段（phase >= 2）：剝落 16 塊外殼石甲與胸口鉛錘，改用抽動的 IdleRage
	sheds = [{ phase: 2, takes: plates(0, 16) }]
	stances = [{ phase: 2, clip: 'IdleRage', length: 2.4 }]
	arms = { toll: 'Toll', fall: 'Fall', sweep: 'Sweep', seal: 'Seal' }
	transitions = {
		feignDown: { clip: 'FeignDown', length: 2.0 },
		wound: { clip: 'Wound', length: 3.0 },
		riseAlone: { clip: 'RiseAlone', length: 3.5 },
		down: { clip: 'Down', length: 1.0 },
	}
	win = '計時者停下了'
	again = '再入封道'
	sinkAt() {
		return 0
	}
}

/** 砌石像：第 18～22 層伏地爬行巨人；背被坑頂磨平，以雙前臂與膝蓋四點爬行 */
class Mason extends BossLook {
	walks = true
	rooted = true
	lunge = 1.4
	gap = 3.2
	rise = 1500
	linger = 2600
	model = 'boss_mason.glb'
	height = 4.0
	walk = { clip: 'Crawl', length: 2.0, stride: 1.98, speed: 1.4, beats: [0, 0.25, 0.5, 0.75] }
	heft = { windup: 900, stick: 140, tail: 900 }
	force = { lay: 1.15, push: 1.35, rake: 0.9, breath: 0.35 }
	chest = 2.6
	tagY = 4.4
	heart = [0, 1.38, 0.25]
	gaze = { ...GAZE, yaw: 0.35, down: 0.2, up: 0.15, wander: 0.15 }
	ink = { flat: 0.3, sat: 0.25, gain: 0.72, brush: 5, rim: 1.05, glow: 3 }
	anyWave = []
	temper = new Vigil()
	stances = [{ phase: 1, clip: 'IdleRage', length: 2.4 }]
	arms = { lay: 'Lay', push: 'Push', rake: 'Rake', breath: 'Breath' }
	transitions = {
		burst: { clip: 'Burst', length: 3.0 },
		rewind: { clip: 'Rewind', length: 3.0 },
		down: { clip: 'Down', length: 1.0 },
	}
	win = '砌石像垮下了'
	again = '再入封道'
	sinkAt() {
		return 0
	}
}

/** 槍口：右手握骨座標（模型單位） */
const LONG_MUZZLE = { bone: 'HandR', at: [0.008, -0.965, 0.215] }
/** 守弦槍手：把自己當成錨座的人。左手的鉤掛在弦上，槍一直很穩 */
class Stringer extends BossLook {
	model = 'boss_stringer.glb'
	walks = true
	rooted = true
	height = 2.9
	chest = 1.9
	tagY = 3.2
	jump = 1.9
	gap = 1.9
	rise = 1500
	linger = 2800
	heart = [0, 1.35, 0.12]
	gaze = { ...GAZE, yaw: 0.5, down: 0.3, wander: 0.18 }
	ink = { flat: 0.25, sat: 0.8, gain: 1.35, brush: 7, rim: 1.3, glow: 5 }
	anyWave = []
	temper = new Vigil()
	heft = { windup: 750, stick: 90, tail: 700 }
	force = { along: 0.4, chord: 0.4, scatter: 0.3, drop: 1.3 }
	walk = { clip: 'Walk', length: 1.3, stride: 1.55, speed: 2.4, beats: [0, 0.5] }
	swings = { clip: 'Shift', length: 1.2, up: 1.3, from: 0.2, to: 0.8 }
	// 第二階段：弦纏上前臂，整個人被往上吊著
	stances = [{ phase: 1, clip: 'IdleBound', length: 2.4 }]
	sheds = [
		{ phase: 1, whole: true, takes: (bone) => bone === 'Lid' || bone === 'Plate' },
		// 倒下才第一次看到臉，左手也終於鬆開
		{ phase: FALLEN, whole: true, takes: (bone) => bone === 'Mask' || bone === 'Hook' },
	]
	rocky = false
	trappings = [
		(a) => new Grown(a, { bone: 'Coil', phase: 1 }),
		(a) =>
			new Tether(a, {
				from: { bone: 'Chest', at: [0.15, 0.3, -0.32] },
				via: { bone: 'Hook', at: [0.02, 0, 0.27] },
			}),
	]
	reaches = Object.fromEntries(
		['along', 'chord', 'scatter'].map((id) => [id, (a) => new Fired(a, { muzzle: LONG_MUZZLE })]),
	)
	win = '守弦槍手鬆手了'
	again = '再下豎井'
	arm(move, i) {
		if (move === 'chord') return i % 2 ? 'ChordWide' : 'Chord'
		if (move === 'scatter') return i % 2 ? 'ScatterBack' : 'Scatter'
		if (move === 'drop') return i ? 'Rake' : 'Hook'
		return ''
	}
	sinkAt() {
		return 0
	}
}

/** 舊地城的哥布林：本來就住在牆縫裡的人。倒下是跪坐縮起來，不沉進地裡 */
class Goblin extends Digger {
	ink = { flat: 0.2, sat: 0.85, gain: 1.3, brush: 7, rim: 1.3, glow: 5 }
	temper = new Vigil()
	win = '街上靜下來了'
	again = '再走一次舊地城'
}
/** 小的那一種身體：耳朵寬、頭低，步子又碎又快 */
class SmallGoblin extends Goblin {
	height = 1.5
	chest = 0.95
	gap = 1.2
	tagY = 1.75
	heart = [0, 0.8, 0]
	gaze = { ...GAZE, yaw: 0.7, wander: 0.35 }
}
class Scrapper extends SmallGoblin {
	model = 'foe_scrapper.glb'
	jump = 1.1
	lunge = 0.5
	arms = { pot: 'Pot', tug: 'Tug' }
	force = { pot: 0, tug: 0 }
	walk = { clip: 'Walk', length: 0.42, stride: 1.32, speed: 3.4, beats: [0, 0.5] }
	reaches = { pot: (a) => new Hurled(a, { part: 'pot', turns: 1 }) }
	// 兩隻站在一起時分得出來
	shades = { left: {}, right: { size: 1.05, gain: 0.86 } }
}
/** 弩口：右手握骨座標（模型單位） */
const BOLT_MUZZLE = { bone: 'HandR', at: [0, -0.46, 0.26] }
class Bolter extends SmallGoblin {
	model = 'foe_bolter.glb'
	height = 1.62
	arms = { butt: 'Butt' }
	force = { bolt: 0 }
	walk = { clip: 'Walk', length: 0.5, stride: 1.25, speed: 2.6, beats: [0, 0.5] }
	reaches = { bolt: (a) => new Loosed(a, { muzzle: BOLT_MUZZLE, scale: 1.2 }) }
}
/** 鏈主：管絞盤的。鏈頭是吊架上拆下來的配重石 */
class Chief extends Goblin {
	model = 'foe_chief.glb'
	height = 2.2
	chest = 1.45
	gap = 1.9
	tagY = 2.5
	linger = 2400
	heart = [0, 0.95, 0.05]
	heft = { windup: 620, stick: 80, tail: 560 }
	force = { whirl: 0.5, smash: 1.5, haul: 0.5 }
	stances = [{ phase: 1, clip: 'IdleWild', length: 1.6 }]
	walk = { clip: 'Walk', length: 0.95, stride: 1.7, speed: 2.3, beats: [0, 0.5] }
	trappings = [
		(a) =>
			new Lash(a, {
				hand: { bone: 'HandR', at: [0.005, -0.115, 0.03] },
				off: { bone: 'HandL', at: [-0.005, -0.115, 0.03] },
				head: 'Weight',
				ring: 0.3,
				half: 0.23,
				long: 2.1,
				swings: { whirl: new Orbit(), smash: new Overhead(), haul: new Cast() },
			}),
	]
	win = '鏈主坐下了'
	arm(move, i) {
		if (move === 'whirl') return i ? 'WhirlOn' : 'Whirl'
		return move === 'haul' ? 'Haul' : ''
	}
}

/** 照 shades 的一份資料改造載入好的模型。只在建立時做一次：執行中切換投影會重編著色器 */
export function dressShade(root, { castShadow = true, hide = [] }) {
	root.traverse((o) => {
		if (!o.isMesh) return
		o.castShadow = castShadow
		if (hide.includes(o.name)) o.visible = false
	})
}

const LOOKS = {
	bolter: new Bolter(),
	blackwing: new BlackWing(),
	brann: new Brann(),
	chief: new Chief(),
	eve: new Eve(),
	front: new FrontOfLine(),
	gaffer: new Gaffer(),
	guard: new Guard(),
	hauler: new Hauler(),
	herlan: new Herlan(),
	horse: new PitHorse(),
	mason: new Mason(),
	miner: new Miner(),
	post: new Quintain(),
	rigged: new RiggedQuintain(),
	scrapper: new Scrapper(),
	sentinel: new Sentinel(),
	stringer: new Stringer(),
	timekeeper: new Timekeeper(),
	waiting: new Waiting(),
	warden: new Warden(),
}
/** kind：敵人的種類（FoeDef.id） */
export const lookOf = (kind) => LOOKS[kind] || LOOKS.herlan
