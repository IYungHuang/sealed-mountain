// 對戰主體：狀態同步、輸入判定、場景與每幀更新。規則直接用 src/rules/battle.ts 的同一份程式
import { BossCine } from './core.js'
import './stage.js'
import './terrain.js'
import { VesselKit, VESSELS } from './vessels.js'
import { dressShade, lookOf } from './bosses.js'
import { CoatLayer } from './coats.js'
import { Troupe } from './decoys.js'
import { GearPicker, picOf, titleOf } from './gearPick.js'
import { discard, frameHero } from './wear/index.js'
import { animRig } from './animRig.js'
import { ITEM_ACTS, ItemKit } from './itemActs/index.js'
import { makeHero } from './heroBody.js'
import { actorFor } from './foes.js'
import { HookShot, Lifeline, Plunge, Skid } from './buffet.js'
import { place } from './setpieces.js'
import { APRON, Tallies } from './errands.js'
import { COMBO_LOOKS } from './comboLooks.js'
import { InterludePlayer } from './interlude.js'
import { CarriedLamp } from './lantern.js'
import { castFrom } from '../gfx/cast.js'
import { interludeOf } from './interludes.js'
import { Speech } from './voice.js'
import { VOICES } from './voices.js'
import { createGround, ELEMENT_COLOR } from './ground.js'
import { SLACK } from '../../src/rules/fieldLessons.ts'
import { GuardCoach, KEY_CAP, strikeCoach } from './lesson.js'
import { fusesOf, mostUrgent } from './fuses.js'
import { CssFuse } from './fuseViews.js'
import { spreadTags } from './tags.js'
import { boneEyes, makeLids } from '../gfx/eyeshine.js'
import { Glower } from './glower.js'
import { Heartbeat, Inhale, Menace } from './menace.js'
import { BossRing } from './ring.js'
import { createMusic, createSampler, RECIPES } from './sound.js'
import { layoutsOf } from '../../src/rules/layout.ts'
import { FoeSounds, StageAudio } from './audio/index.ts'
import { inkModel, makeEmber, makeSmolder, makeHitLight, toInk } from '../gfx/ink.js'
import {
	GATE_LIGHT,
	grainwise,
	matterOf,
	skinsReady,
	splitOf,
	useLight,
} from '../gfx/matter/index.js'
import { inclinesOf } from './incline.js'
import { laddersOf } from './ladder.js'
import { BasketRide } from './ride.js'
import { RubblePool } from './rubble.js'
import { Scars } from './scars.js'
import { ShorePool, Stays } from './stays.js'
import { Boom, CameraRattle, GroundBurst, ImpactField, SetTremor, Shock } from './impact.js'
import { onFloor } from '../../src/rules/arena.ts'
import { closest } from '../../src/rules/outline.ts'
import { ruleOf } from '../../src/rules/reactions.ts'
import { gripOf } from '../../src/rules/soak.ts'
import { ITEMS, itemsOf, packed } from '../../src/rules/items.ts'
import { ITEM_LOOKS } from './itemLooks.js'
import { createPost } from '../gfx/post.js'
import { openWorld } from '../world/index.js'
import { CameraDirector } from './camera/director.js'
import { CutIn } from './camera/cutIn.js'
import {
	ClimbLayer,
	FarewellLayer,
	FieldLayer,
	LeadLayer,
	MenuLayer,
	ObserveLayer,
	WatchLayer,
} from './camera/layers.js'
import { NearWalls } from './camera/nearWalls.js'
import { Orbit } from './camera/orbit.js'
import { Clearance } from './camera/clearance.js'
import { space, useSpace } from './camera/space.js'
import { ChangeCue, CueLayer } from './camera/cue.js'
import { Carrier, deviceOf } from '../../src/rules/devices.ts'
import { viewOf } from './views.js'
import { flames } from '../world/world.js'
import {
	allowed,
	BOSS_FEINT_LEAD_MS,
	canCast,
	canKindle,
	canUse,
	patientsFor,
	throughGuard,
	COST,
	coverAt,
	damageFrom,
	guardHelps,
	wearOf,
	AIM_SLACK,
	aimNear,
	changeOf,
	defOf,
	groundKey,
	ENCOUNTERS,
	facingOf,
	foeById,
	foresee,
	hitsAt,
	leapOf,
	discerns,
	nearestFoe,
	campOf,
	nextStop,
	bearerOf,
	CARRIED,
	roomLights,
	trueSelf,
	reelOf,
	kindOf,
	COUNTER_SHOW_MS,
	livingFoes,
	soakedOf,
	judgeDefense,
	lessonOf,
	moveOf,
	oddsOfFirst,
	propNear,
	sourceFor,
	reachOf,
	planDevice,
	planMove,
	planGust,
	planWind,
	devicesIn,
	trapWaits,
	planTopple,
	threatened,
	TOUCH,
} from '../../src/rules/battle.ts'
import { HEROES as HERO_RULES, heroOf, sourcesOf } from '../../src/rules/heroes.ts'
import { loadoutOf } from '../../src/rules/loadout.ts'
import { propOf } from '../../src/rules/props.ts'
import { CAST_COST } from '../../src/rules/sources.ts'
import { COMBOS } from '../../src/rules/combos.ts'
import { edgeOn, hasStatus, slackWith, soiled, STATUSES } from '../../src/rules/status.ts'
import { BLAST_REACH, SURFACE_R } from '../../src/rules/surfaces.ts'
import { targetOf } from '../../src/rules/targets.ts'

export const ready = (async () => {
	'use strict'
	const api = window.__ARCADE_BRIDGE__
	if (!api) return
	const $ = (id) => document.getElementById(id)
	const stageEl = $('boss-stage')
	const cv = $('boss-cv')
	if (!stageEl || !cv) return

	// ── 招式：名稱與分類，點數與傷害看規則 ──
	const CARDS = [
		{ id: 'steady', name: '疾風連斬', cat: 'basic' },
		{ id: 'power', name: '全力重擊', cat: 'phys' },
		{ id: 'smash', name: '破盾重錘', cat: 'phys' },
		{ id: 'guard', name: '守護姿態', cat: 'skill' },
		{ id: 'rally', name: '戰吼', cat: 'skill' },
	]
	const ELEMENTS = { fire: '火', water: '水', oil: '油', ice: '冰', wood: '木' }
	// 四個角色：名稱、代表色、普攻名稱與按法（判定規則在 BossCine.PATTERNS）
	const HEROES = [
		{
			name: '騎士',
			color: '#c9dcf0',
			basic: '疾風連斬',
			// 專屬招式：look＝判定圈外觀
			acts: {
				power: {
					name: '斷空斬',
					look: 'cut',
				},
				smash: { name: '旋身碎擊' },
				guard: { name: '鐵壁' },
				rally: {
					name: '戰吼',
					look: 'roar',
				},
			},
		},
		{
			name: '法師',
			color: '#aaa6f7',
			basic: '星火',
			acts: {
				power: {
					name: '指星',
					look: 'star',
				},
				smash: { name: '天墜' },
				guard: { name: '冰霜緩刀' },
				rally: { name: '祈喚' },
			},
		},
		{
			name: '弓手',
			color: '#bcd98f',
			basic: '三連矢',
			acts: {
				power: {
					name: '滿弦',
					look: '',
				},
				smash: { name: '連珠箭' },
				guard: { name: '煙幕' },
				rally: { name: '信號箭' },
			},
			// 換了拿法的武器，招式跟著換名字
			held: {
				gun: {
					steady: '三連發',
					power: '屏息',
					smash: '連珠彈',
					rally: '信號彈',
				},
			},
		},
		{
			name: '聖騎士',
			color: '#ffcf70',
			basic: '掃盾',
			acts: {
				power: {
					name: '審判',
					look: '',
				},
				smash: { name: '天槌' },
				guard: {
					name: '聖盾',
					look: '',
				},
				rally: { name: '聖誓' },
			},
		},
	]
	/** 這個角色的這一招叫什麼；沒有專屬設計的用共用卡名。how：手上的武器怎麼拿 */
	function actOf(kind, card, how = null) {
		const h = HEROES[kind],
			held = h.held?.[how]?.[card]
		if (held) return { look: '', ...h.acts[card], name: held }
		if (card === 'steady') return { name: h.basic, look: '' }
		return (
			(h.acts && h.acts[card]) || {
				name: CARD_MAP[card] ? CARD_MAP[card].name : '',
				look: '',
			}
		)
	}
	const CARD_MAP = {}
	for (const c of CARDS) CARD_MAP[c.id] = c
	const RING_LEAD_MS = 400 // 紅圈出現得比抬手晚：快慢刀要看魔王動作，不能只看圈
	let S = null
	let myUid = ''
	// 輪到自己時的兩種畫面：field 俯視走位、menu 選招環
	let mode = 'field',
		selected = 'steady'
	const remembered = (key) => {
		try {
			return localStorage.getItem(key) === 'off'
		} catch {
			return false
		}
	}
	const remember = (key, off) => {
		try {
			localStorage.setItem(key, off ? 'off' : 'on')
		} catch {}
	}
	// 按鍵提示只教一次：成功做到過的就不再顯示，畫面留給戰鬥
	let learned
	try {
		learned = new Set(JSON.parse(localStorage.getItem('learned') || '[]'))
	} catch {
		learned = new Set()
	}
	function learn(key) {
		if (learned.has(key)) return
		learned.add(key)
		try {
			localStorage.setItem('learned', JSON.stringify([...learned]))
		} catch {}
	}
	let muted = remembered('sfx')
	let musicOff = remembered('music')
	let resolving = false
	let resolveStart = 0
	let resolveAct = null
	let resolveShown = false
	let lastActionSeq = 0
	let lastDefenseSeq = 0
	let castInFlight = false
	let held = [] // 魔王揮空的那一段還在演，先收著後面的狀態
	/** 每個座位排隊等著演的走位與出招 */
	const todo = [[], [], [], []]
	/** 正要放的元素；null 是在走位。畫面、鏡頭與按鈕都跟走位相同，只有點下去做的事不一樣 */
	let pouring = null
	/** 拿著哪一種藥，等著選要給誰 */
	let passing = null
	function letGo() {
		pouring = passing = null
	}
	let lastSpillSeq = 0
	/** 飛在半空、還沒落地的那幾次施放 */
	let airborne = []
	let seenSteps = {}
	let qteActive = null
	let defSession = null
	let assetsLoaded = 0
	const assetsTotal = 6
	let stage3d = null
	/** 場景還沒載入完 */
	let building = true
	let serverOffsetMs = 0
	let shownBossHp = null
	let resultHold = false
	let resultTimer = 0
	let gateTimer = 0
	const cutIn = new CutIn()
	/** 元素按鈕的按鍵，由左到右 */
	const OFFER_KEYS = ['KeyQ', 'KeyW', 'KeyF', 'KeyT', 'KeyG']
	const PAN_KEYS = {
		ArrowLeft: [-1, 0],
		ArrowRight: [1, 0],
		ArrowUp: [0, -1],
		ArrowDown: [0, 1],
	}
	const panKeys = new Set()
	let defended = 0 // 已送出防守回報的那一次出手：等伺服器確認期間，隊友的廣播不可重開防守

	// ── 時間來源：平時就是 performance.now()；開發除錯可切成手動時鐘逐格截圖 ──
	let manualNow = null
	function nowMs() {
		return manualNow === null ? performance.now() : manualNow
	}

	try {
		myUid = (api.getMe && api.getMe() && api.getMe().uid) || ''
	} catch {
		myUid = ''
	}

	function serverNow() {
		return Date.now() + serverOffsetMs
	}
	function esc(x) {
		return String(x).replace(
			/[&<>"']/g,
			(c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
		)
	}
	function clamp(v, lo, hi) {
		return Math.max(lo, Math.min(hi, v))
	}
	function sfxOk() {
		return !muted && (api.sfxOn ? api.sfxOn() : true)
	}
	function prefersReducedMotion() {
		try {
			return window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches
		} catch {
			return false
		}
	}

	let audioCtx = null,
		masterGain = null
	function ensureAudio() {
		if (audioCtx) {
			if (audioCtx.state === 'suspended') audioCtx.resume().catch(() => {})
			return audioCtx
		}
		let ctx = null
		if (api.getAudioCtx) {
			try {
				ctx = api.getAudioCtx()
			} catch {
				ctx = null
			}
		}
		if (!ctx) {
			const AC = window.AudioContext || window.webkitAudioContext
			if (!AC) return null
			ctx = new AC()
		}
		if (ctx.state === 'suspended') ctx.resume().catch(() => {})
		audioCtx = ctx
		masterGain = audioCtx.createGain()
		masterGain.gain.value = 1.06
		masterGain.connect(audioCtx.destination)
		return audioCtx
	}
	let noiseBuf = null
	/** 雜訊過濾波器：水花、油、蒸汽 */
	function hiss(dur, gain, type, from, to, q, when) {
		if (!sfxOk()) return
		const ctx = ensureAudio()
		if (!ctx || !masterGain) return
		if (!noiseBuf) {
			noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
			const d = noiseBuf.getChannelData(0)
			for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
		}
		const t0 = ctx.currentTime + (when || 0),
			src = ctx.createBufferSource(),
			f = ctx.createBiquadFilter(),
			g = ctx.createGain()
		src.buffer = noiseBuf
		f.type = type
		f.Q.value = q
		f.frequency.setValueAtTime(from, t0)
		f.frequency.exponentialRampToValueAtTime(to, t0 + dur)
		g.gain.setValueAtTime(0.0001, t0)
		g.gain.exponentialRampToValueAtTime(gain, t0 + 0.02)
		g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
		src.connect(f)
		f.connect(g)
		g.connect(masterGain)
		src.start(t0, Math.random())
		src.stop(t0 + dur + 0.05)
	}
	function tone(freq, dur, gain, type, slideTo, when) {
		if (!sfxOk()) return
		const ctx = ensureAudio()
		if (!ctx || !masterGain) return
		const t0 = ctx.currentTime + (when || 0)
		const osc = ctx.createOscillator(),
			g = ctx.createGain()
		osc.type = type || 'sine'
		osc.frequency.setValueAtTime(freq, t0)
		if (slideTo) osc.frequency.exponentialRampToValueAtTime(Math.max(30, slideTo), t0 + dur)
		g.gain.setValueAtTime(0.0001, t0)
		g.gain.exponentialRampToValueAtTime(gain || 0.12, t0 + 0.012)
		g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
		osc.connect(g)
		g.connect(masterGain)
		osc.start(t0)
		osc.stop(t0 + dur + 0.05)
	}
	const sfx = {
		pour_water() {
			hiss(0.34, 0.3, 'bandpass', 900, 420, 0.9)
			hiss(0.5, 0.12, 'highpass', 2600, 1800, 0.4, 0.05)
			tone(320, 0.12, 0.08, 'sine', 620, 0.06)
			tone(260, 0.12, 0.06, 'sine', 540, 0.16)
		},
		pour_poison() {
			hiss(0.9, 0.3, 'bandpass', 520, 1300, 0.8)
			tone(120, 0.3, 0.07, 'sine', 190, 0.05)
			tone(150, 0.2, 0.05, 'sine', 230, 0.24)
		},
		pour_oil() {
			hiss(0.42, 0.34, 'lowpass', 620, 190, 1.2)
			tone(170, 0.16, 0.1, 'sine', 300, 0.05)
			tone(140, 0.18, 0.08, 'sine', 250, 0.17)
		},
		ward() {
			tone(520, 0.24, 0.14, 'triangle', 260)
			tone(110, 0.3, 0.16, 'sine', 60, 0.02)
		},
		flare() {
			hiss(0.9, 0.42, 'lowpass', 500, 2600, 0.7)
			tone(70, 0.5, 0.16, 'sine', 120)
		},
		/** 一群翅膀：一下下短促的風聲疊在一起，越多隻越密 */
		flutter(count = 12) {
			const n = Math.min(18, 5 + Math.round(count * 0.7))
			for (let i = 0; i < n; i++)
				hiss(0.07, 0.13, 'bandpass', 620 + (i % 5) * 130, 300, 0.9, i * 0.062 + (i % 3) * 0.017)
		},
		gust() {
			hiss(1.5, 0.34, 'bandpass', 260, 900, 0.7)
			hiss(1.1, 0.16, 'highpass', 1400, 2600, 0.4, 0.12)
		},
		/** 三張弩一起放：弦響、箭掠過、釘進石頭 */
		volley() {
			for (let i = 0; i < 3; i++) {
				const at = i * 0.045
				tone(170 - i * 14, 0.12, 0.26, 'triangle', 62, at)
				hiss(0.05, 0.3, 'bandpass', 2100, 700, 1.2, at)
				hiss(0.24, 0.13, 'bandpass', 2600, 1200, 1.6, at + 0.03)
				hiss(0.05, 0.2, 'bandpass', 900 + i * 160, 380, 1.3, at + 0.3)
			}
		},
		/** 繩子一下子繃緊 */
		taut() {
			tone(190, 0.22, 0.2, 'triangle', 90)
			hiss(0.16, 0.24, 'bandpass', 1500, 600, 1.4)
			tone(64, 0.3, 0.2, 'sine', 40, 0.02)
		},
		steam() {
			hiss(1.3, 0.24, 'highpass', 1500, 3600, 0.5)
			hiss(0.5, 0.2, 'bandpass', 700, 1500, 0.6)
		},
		omen() {
			tone(88, 0.5, 0.24, 'sawtooth', 60)
			tone(660, 0.34, 0.08, 'triangle', 990, 0.04)
		},
		gleam() {
			tone(2300, 0.09, 0.07, 'triangle', 3100)
		},
		/** 車在軌道上滾 */
		trundle() {
			hiss(0.7, 0.3, 'bandpass', 220, 420, 0.9)
			for (let i = 0; i < 5; i++) tone(92, 0.09, 0.16, 'triangle', 60, i * 0.12)
		},
		/** 車撞停 */
		buffer() {
			tone(80, 0.4, 0.26, 'sawtooth', 34)
			hiss(0.3, 0.26, 'bandpass', 900, 300, 1.1)
		},
		crumble() {
			tone(120, 0.4, 0.2, 'sawtooth', 48)
			tone(210, 0.22, 0.12, 'triangle', 70, 0.05)
		},
		collapse() {
			tone(70, 1.1, 0.26, 'sawtooth', 28)
			tone(110, 0.7, 0.16, 'triangle', 34, 0.12)
		},
		select() {
			tone(600, 0.05, 0.08, 'triangle', 740)
			tone(1500, 0.16, 0.03, 'sine', 2100, 0.03)
		},
		deal(n, gap) {
			for (let i = 0; i < n; i++)
				tone(420 + i * 70, 0.06, 0.05, 'triangle', 900 + i * 90, (i * gap) / 1000 + 0.12)
		},
		focus(up) {
			tone(up ? 840 : 520, 0.06, 0.09, 'sine', up ? 1080 : 420)
		},
		launch() {
			tone(300, 0.14, 0.12, 'sawtooth', 760)
		},
		flipFocus() {
			tone(1046, 0.12, 0.15, 'sine', 1568)
			tone(1318, 0.14, 0.09, 'triangle', null, 0.025)
		},
		flipHit() {
			tone(784, 0.1, 0.12, 'triangle', 988)
		},
		flipMiss() {
			tone(155, 0.13, 0.11, 'sawtooth', 92)
		},
		parry() {
			tone(740, 0.1, 0.18, 'triangle', 1480)
			tone(1180, 0.18, 0.14, 'sine', 1760, 0.03)
		},
		dodge() {
			tone(420, 0.14, 0.11, 'sine', 180)
		},
		windup() {
			tone(520, 0.12, 0.09, 'triangle', 880)
		},
		slam() {
			tone(85, 0.45, 0.25, 'sawtooth', 36)
			tone(58, 0.55, 0.18, 'sine', 28, 0.05)
		},
		clash() {
			tone(140, 0.2, 0.17, 'sawtooth', 62)
			tone(260, 0.14, 0.1, 'triangle', 100, 0.02)
		},
		slash() {
			tone(1900, 0.16, 0.09, 'sawtooth', 260)
			tone(3200, 0.1, 0.05, 'triangle', 900, 0.01)
		},
		beam() {
			tone(1250, 0.3, 0.1, 'sawtooth', 320)
			tone(2100, 0.24, 0.06, 'sine', 640, 0.02)
		},
		counter() {
			tone(70, 0.7, 0.16, 'sine', 210)
			tone(140, 0.62, 0.08, 'sawtooth', 560, 0.1)
		},
		win() {
			;[523, 659, 784, 1047, 1319, 1568].forEach((f, i) =>
				tone(f, 0.22, 0.16, 'triangle', null, i * 0.1),
			)
		},
		lose() {
			;[392, 330, 262, 196].forEach((f, i) => tone(f, 0.24, 0.13, 'sine', null, i * 0.12))
		},
	}

	// ── 取樣混音蓋在合成音上面：素材沒載到就退回原本的合成音 ──
	const sampler = createSampler({
		getCtx: ensureAudio,
		enabled: sfxOk,
		fetch: (u) => fetch(u),
	})
	for (const name in RECIPES) {
		const synth = sfx[name]
		sfx[name] = (mix) => {
			if (!sampler.play(name, mix) && synth) synth()
		}
	}
	sampler.load()
	const musicCtx = ensureAudio()
	const stageAudio = new StageAudio({
		getCtx: () => audioCtx,
		enabled: sfxOk,
		fetch: (u) => fetch(u),
		doc: document,
	})
	const kindOfFoe = (id) => S && defOf(S).foes.find((f) => f.id === id)?.foe.id
	const foeSounds = new FoeSounds(stageAudio, kindOfFoe)
	/** 場景現在的樣子：風多大、哪一個階段。還沒換過就是第一種 */
	const airOf = (s, def) => ({
		wind: s?.gust?.force || 0,
		stage: s?.layout || layoutsOf(def)[0]?.id,
		idle: s?.still || [],
	})
	const music =
		musicCtx &&
		createMusic({
			ctx: musicCtx,
			doc: document,
			makeAudio: () => new Audio(),
			fetch: (u) => fetch(u),
			toUrl: (blob) => URL.createObjectURL(blob),
		})
	if (music) {
		music.setOn(!musicOff)
		// 不等 3D 場景載完，先知道要放哪一首
		music.setMood(moodNow())
		music.load('theme', '/bgm/theme.m4a')
		music.load('boss', '/bgm/boss.m4a')
	}
	function moodNow() {
		if (!S || S.status === 'lobby') return 'lobby'
		if (defSession) return 'defend'
		if (interlude.before.size) return 'hush'
		return S.status === 'finished' && !resultHold ? 'end' : 'fight'
	}

	/** 我正在走位或選招：隊友的演出讓到一邊 */
	const choosing = () => !!stage3d && (stage3d.menuOpen() || (isMyTurnReady() && mode === 'field'))
	/** 自己的最清楚；我在走位時，隊友的只當背景 */
	const loud = (p) => (p.own ? 1 : choosing() ? 0.4 : 0.8)
	/** 揮擊的風聲在命中之前就到 */
	function swingSound(p, i) {
		if (p.style !== 'melee') return
		const heft = BossCine.heftOf(p, i),
			mix = { gain: loud(p) * (0.75 + heft * 0.5), rate: 1.12 - heft * 0.35 }
		if (BossCine.kindOf(p) === 3) sfx.swoosh(mix)
		else sfx.swish(mix)
	}
	/** 第 i 拍命中的聲音，依英雄與招式分開：法師、弓手不該有刀劍聲。越重越低沉 */
	function strikeSound(p, i) {
		const kind = BossCine.kindOf(p),
			grade = BossCine.gradeAt(p, i),
			hit = grade !== 'miss',
			heft = BossCine.heftOf(p, i),
			vol = loud(p),
			mix = { gain: vol * (0.8 + heft * 0.45), rate: 1.1 - heft * 0.28 }
		if (hit && heft > 0.45) sfx.heavy({ gain: vol * heft, rate: 1.15 - heft * 0.25 })
		if (hit && heft && grade === 'perfect') sfx.crit({ gain: vol })
		if (p.own && heft && api.haptic) api.haptic(12 + heft * 40, 0.3 + heft * 0.5, 0.3)
		if (p.style === 'support') {
			if (kind === 1 && p.card === 'guard') sfx.frost({ gain: vol })
			else sfx.rally({ gain: vol })
		} else if (p.style === 'shove') sfx.slam({ gain: vol })
		else if (kind === 1) {
			sfx.beam(mix)
			if (hit) sfx.blast(mix)
		} else if (kind === 2) {
			looseSound(p.hero, mix)
			if (hit) sfx.arrowHit(mix)
		} else if (hit) {
			if (kind === 3) sfx.crush(mix)
			else sfx.cut(mix)
		}
	}
	/** 弓手離手的聲音：弓是弦響，槍是槍響 */
	const looseSound = (seat, mix) =>
		stage3d?.handling(seat) === 'gun' ? sfx.gunshot(mix) : sfx.arrow(mix)
	const speech = new Speech($('boss-speech'), VOICES)
	/** 沒有躲、全部擋下來的人，才聽得到他說話 */
	function hearFoe() {
		const foe = S?.lastDefense?.counterTriggered && foeById(S, S.lastDefense.foe)
		if (!foe || S.status !== 'playing') return
		const uid = S.seatOrder[stage3d ? stage3d.cine.lead() : seatOf(myUid)]
		speech.say(foe.id, shownStage?.[foe.id] ?? foe.stage, heroOf(S.players[uid]).id)
	}
	/** 反擊畫面的主角決定用哪種聲音 */
	const counterKind = () => kindOfSeat(stage3d ? stage3d.cine.lead() : seatOf(myUid))

	// ── 電影化演出佇列（時間軸與規則見 core.js）──
	const director = BossCine.createDirector({
		kind: kindOfSeat,
		reduced: () => reducedMotion(),
		busy: choosing,
		onSwing: swingSound,
		onImpact(p, act) {
			if (p) {
				if (stage3d) stage3d.cine.onImpact(p)
				clangShield(p)
				if (p.style === 'shove' && stage3d && p.post) shoved(p)
				strikeSound(p, 0)
			}
			if (act) jolt(act)
			if (act) flourish(act)
			if (act) syncBossHp()
		},
		onBeat(p, i) {
			if (stage3d) stage3d.cine.onBeat(p, i)
			strikeSound(p, i)
		},
		onCounterStart() {
			sfx.counter()
			flashQuality('反擊', 'boss-q-perfect')
		},
		onCounterHit() {
			if (stage3d) stage3d.cine.onCounterHit()
			const k = counterKind()
			if (k === 1) sfx.blast()
			else if (k === 2) sfx.arrowHit()
			else sfx.slash()
			sfx.slam()
			if (api.haptic) api.haptic(60, 0.7, 0.5)
			if (S && S.lastDefense && S.lastDefense.counterTriggered)
				flashQuality('反擊 -' + Math.round(S.lastDefense.counterDamage), 'boss-q-perfect')
			hearFoe()
			syncBossHp()
		},
		counterBeats() {
			return BossCine.COUNTERS[kindOfSeat(stage3d ? stage3d.cine.lead() : seatOf(myUid))].beats
		},
		onCounterBeat(i) {
			if (stage3d) stage3d.cine.onCounterBeat(i)
			const k = counterKind()
			sfx.slam()
			if (k === 1) sfx.beam()
			else if (k === 2) looseSound(stage3d.cine.lead())
			else sfx.clash()
			if (api.haptic) api.haptic(40, 0.6, 0.5)
		},
		onIdle() {
			renderHud()
		},
	})
	/** 換幕：規則換好了，畫面還沒揭開的先照舊，見 interlude.js */
	const interlude = new InterludePlayer({
		ready: () => !director.pendingImpact() && !acting(),
		perform(id, clip, hold) {
			const now = foeById(S, id)
			if (stage3d)
				stage3d
					.actor(id)
					.perform(clip, { hold, to: interlude.hides(id) ? null : { x: now.x, z: now.z } })
			if (shownStage) shownStage[id] = now.stage
			syncBossHp()
		},
		stand(id, mark) {
			if (stage3d) stage3d.actor(id).stand(mark)
		},
		rap(id) {
			if (stage3d) stage3d.actor(id).rap()
		},
		shift() {
			if (stage3d) stage3d.settleLayout(S)
		},
		look(view) {
			if (stage3d) stage3d.lookAt(view)
		},
		sound: (name, mix) => sfx[name](mix),
		quake(at, power) {
			if (stage3d) stage3d.quake(at, power)
			if (power >= 1 && api.haptic) api.haptic(90, 0.9, 0.3)
		},
	})
	/** 已經為哪一次換幕開演過 */
	let playedCurtain = 0
	function raiseCurtain(was) {
		if (!S.curtain || S.curtain === playedCurtain) return
		playedCurtain = S.curtain
		if (S.status !== 'playing' || serverNow() >= S.curtain) return
		const def = defOf(S),
			act = def.acts[S.act]
		interlude.begin(act, interludeOf(def.id, act.id), was, S.curtain)
		mode = 'field'
		menuNext = null
		letGo()
		stageEl.classList.add('hush')
		speech.hush()
	}
	function stepCurtain() {
		if (!interlude.on) return
		interlude.step(serverNow())
		if (interlude.on) return
		// 鏡頭切回來、血條重新對好位置才露出來
		setTimeout(() => interlude.on || stageEl.classList.remove('hush'), 160)
		syncBossHp()
		renderHud()
	}
	let shownStage = null
	const hpOf = (s) => Object.fromEntries(s.foes.map((x) => [x.id, interlude.mask(x).hp]))
	/** 畫面上看到的血量：打到的那一下演完才扣 */
	const seenHp = (x) => (shownBossHp ? shownBossHp[x.id] : interlude.mask(x).hp)
	/** 血條等畫面真的打到才扣 */
	function syncBossHp() {
		if (!S || director.pendingImpact() || acting()) return
		shownBossHp = hpOf(S)
		renderBossHp()
		// 血量跨過門檻：打到的那一刻才怒吼。剛連上或重開不演
		const was = shownStage
		shownStage = Object.fromEntries(S.foes.map((x) => [x.id, interlude.mask(x).stage]))
		for (const { id, stage, hp } of S.foes.map((x) => interlude.mask(x))) {
			if (!was || !(stage > was[id]) || hp <= 0) continue
			if (!foeSounds.event(id, 'phase')) sfx.roar()
			if (stage3d) stage3d.cine.onStage(stage, id)
			if (api.haptic) api.haptic(90, 0.9, 0.3)
		}
	}
	const foeTag = (x) => 'foe-' + x.id
	function renderBossHp() {
		if (S)
			for (const x of S.foes) {
				if (x.absent || interlude.hides(x.id)) continue
				// 分身顯示本尊的血，才不會露餡
				const real = trueSelf(S, x)
				fillTag(foeTag(x), seenHp(real), real.maxHp)
			}
	}
	// ── 隨身血條 ──  跟著本人走，畫面角落不留任何血量。marks：身上的狀態，一字一個
	const tags = {}
	function tagOf(id) {
		if (!tags[id]) {
			const el = document.createElement('div')
			el.className = 'boss-tag' + (id.startsWith('foe-') ? ' foe' : id === myUid ? ' me' : '')
			el.innerHTML = '<b></b><i><s></s><u></u></i><span></span><em></em>'
			$('boss-tags').appendChild(el)
			const [name, bar, num, marks] = el.children
			tags[id] = { el, name, drain: bar.children[0], fill: bar.children[1], num, marks, at: 0 }
		}
		return tags[id]
	}
	function fillTag(id, hp, max) {
		const t = tagOf(id),
			v = Math.ceil(hp)
		if (t.hp === v && t.max === max) return
		if (t.hp !== undefined && t.max === max) t.at = nowMs()
		t.hp = v
		t.max = max
		t.fill.style.width = t.drain.style.width = clamp((hp / max) * 100, 0, 100) + '%'
		t.num.textContent = v
	}
	function renderTags() {
		renderBossHp()
		const aim = hover && (hover.pour || hover.tread || hover.gust || hover.device),
			live = new Set(S.seatOrder)
		for (const b of S.foes) {
			// 還沒進場的不透露名字
			if (interlude.mask(b).absent) continue
			const id = foeTag(b),
				foe = tagOf(id),
				kind = kindOf(S, b)
			live.add(id)
			foe.minor = !!kind.body
			foe.el.classList.toggle('minor', foe.minor)
			// 一群人裡只有提燈的與正要動手的才顯示
			foe.el.classList.toggle(
				'quiet',
				!!S.relay && bearerOf(S) !== b && !(b.candidates && b.candidates[0].length),
			)
			foe.el.classList.toggle('pick', !!passing && !!canUse(S, myUid, passing, b.id))
			foe.name.textContent = kind.name
			foe.marks.innerHTML =
				S.status === 'playing'
					? '<span>' +
						(b.candidates && b.candidates[0].length ? moveOf(S, b).name : '') +
						'</span>' +
						marksOf(b, aim && aim.statuses[b.id]) +
						(aim && aim.foes[b.id] ? '<q class="burn">−' + Math.round(aim.foes[b.id]) + '</q>' : '')
					: ''
		}
		for (const id in tags)
			if (!live.has(id)) {
				tags[id].el.remove()
				delete tags[id]
			}
		for (const uid of S.seatOrder) {
			const p = S.players[uid]
			if (!p) continue
			fillTag(uid, Math.min(p.maxHp, p.hp + unseen(uid)), p.maxHp)
			const t = tagOf(uid)
			t.name.textContent = uid === myUid || p.bot ? '' : p.name
			t.el.classList.toggle('down', !!p.downed && !unseen(uid))
			t.el.classList.toggle('pick', !!passing && !!canUse(S, myUid, passing, uid))
			t.marks.innerHTML =
				(S.status === 'playing' ? marksOf(p, aim && aim.heroes[uid]) : '') +
				(aim && aim.hurt[uid] ? '<q class="burn">−' + Math.round(aim.hurt[uid]) + '</q>' : '')
		}
	}
	/** 身上的狀態一種一個字。next：預覽中會變成的樣子，淡淡地顯示 */
	const marksOf = (x, next) =>
		(next || wornBy(x))
			.map(
				(s) =>
					`<q class="${s.id}${next ? ' next' : ''}">${STATUSES[s.id].mark}${s.stack > 1 ? `<i>${s.stack}</i>` : ''}</q>`,
			)
			.join('')
	function reducedMotion() {
		return prefersReducedMotion() || !!(api.reducedMotion && api.reducedMotion())
	}
	function seatOf(uid) {
		return S && S.seatOrder ? Math.max(0, S.seatOrder.indexOf(uid)) : 0
	}
	/** 座位上的角色：0 騎士、1 法師、2 弓手、3 聖騎士 */
	function kindOfSeat(seat) {
		const p = S && S.players[S.seatOrder[seat]]
		return p && p.hero >= 0 ? p.hero : seat
	}
	function hideQteUi() {
		const qw = $('boss-qte-wrap'),
			db = $('boss-defend-bar')
		if (qw) qw.className = 'boss-qte-wrap'
		if (db) db.className = 'boss-defend-bar'
		stageEl.classList.remove('boss-qte-on')
	}
	function cancelCinematics() {
		director.cancelAll()
		clearTimeout(gateTimer)
		clearTimeout(resultTimer)
		resultHold = false
		shownBossHp = null
		defended = 0
		resolving = false
		resolveAct = null
		qteActive = null
		defSession = null
		castInFlight = false
		menuNext = null
		mode = 'field'
		held = []
		letGo()
		airborne = []
		interlude.stop()
		speech.hush()
		stageEl.classList.remove('hush')
		for (const q of todo) q.length = 0
		hideQteUi()
		if (stage3d) stage3d.cine.cancel()
	}
	// ── 走位與出招依序演：先跑到位，才看得到從那裡出手 ──
	/** 還有沒演完的走位或排隊中的出招 */
	function acting() {
		return airborne.length > 0 || todo.some((q) => q.some((x) => x.act || x.spill))
	}
	function seatBusy(i) {
		return (
			(stage3d && (stage3d.cine.walking(i) || stage3d.cine.tossing(i))) ||
			// 等著被推倒那一下帶出來的不算，不然那一下永遠輪不到
			airborne.some((x) => x.seat === i && !x.shoved) ||
			!!director.counter() ||
			director.perfs().some((p) => p.hero === i && !p.abort)
		)
	}
	function moving() {
		return (
			!!stage3d &&
			(airborne.length > 0 || todo.some((q, i) => q.length > 0 || stage3d.cine.walking(i)))
		)
	}
	// ── 敵人等不及：告訴伺服器我在想、在選招還是在演出，鐘才走得公道 ──
	function paceNow() {
		if (building) return 'load'
		if (document.hidden) return 'away'
		// 畫面還沒讓我動手（別人的刀、反擊、走位、鏡頭還在拉回來），就不算我在想
		if (!isMyTurnReady() || seatBusy(seatOf(myUid))) return 'act'
		if (mode === 'menu') return 'browse'
		return stage3d && !stage3d.settled() ? 'act' : 'think'
	}
	let paceAt = -1e9,
		paceSent = ''
	/** 以伺服器記得的為準：重連之後會自己補送；同一句話還沒回音就不重複講 */
	function reportPace() {
		if (!S || S.status !== 'playing' || S.lesson || S.calm || !getMe()) return
		const as = paceNow(),
			known = S.paces[myUid] ? S.paces[myUid].as : 'think'
		if (as === known || (as === paceSent && performance.now() - paceAt < 250)) return
		paceAt = performance.now()
		paceSent = as
		sendBossPayload({ kind: 'pace', pace: as })
	}
	document.addEventListener('visibilitychange', reportPace)
	const menace = new Menace([
		new Heartbeat((mix) => {
			sfx.heart(mix)
			thump = 1
			if (api.haptic) api.haptic(12, 0.25, 0.1)
		}),
		new Inhale(() => sfx.inhale()),
	])
	/** 這一幀每個敵人的引信，見 fuses.js */
	let fuses = []
	/** 剛跳的那一下心跳；最後一段四周變暗的程度 */
	let thump = 0,
		edge = 0
	const barFuse = new CssFuse($('boss-turnbar'))
	/** 每幀：每個敵人蓄到哪了 */
	function stepMenace(dt) {
		fuses = S && S.status === 'playing' ? fusesOf(S, serverNow()) : []
		// 防守與反擊時不催人，但敵人身上的那一段留著
		const on = !defSession && !director.counter()
		menace.step(dt, on ? fuses : [], !on || !!director.own())
		thump *= Math.exp(-dt * 0.005)
		const urgent = on ? mostUrgent(fuses) : null
		edge += ((urgent?.stage === 3 ? 0.6 : 0) - edge) * (1 - Math.exp(-dt * 0.005))
		barFuse.draw(urgent)
		for (const id in tags)
			if (id.startsWith('foe-'))
				(tags[id].fuse ||= new CssFuse(tags[id].el)).draw(
					on ? fuses.find((q) => q.id === id.slice(4)) : null,
				)
	}
	/** 推過去的東西、帶火的箭：那一下打出去之後才算。自己出的手，伺服器回覆時早就打到了 */
	function playFollowing() {
		for (const x of airborne.filter((q) => q.follows)) {
			const shove = x.spill.via === 'shove',
				p = director.perfs().find((q) => q.hero === x.seat && (q.style === 'shove') === shove)
			if ((p && p.impactT === null) || todo[x.seat].some((q) => q.act)) continue
			x.follows = false
			playSpill(x, x.seat, p && shove ? Math.max(0, FLING_MS - (p.t - p.impactT)) : 0)
		}
	}
	/** 正面砍在舉著的盾上：聽得出、看得出沒砍進去 */
	function clangShield(p) {
		const who = S.players[S.seatOrder[p.hero]],
			foe = foeById(S, p.foe)
		if (!stage3d || !who || !foe || p.style === 'support' || p.style === 'shove') return
		if (throughGuard(S, foe, who) > 0.85) return
		stage3d.cine.clang(foe.id, who)
		sfx.ward()
	}
	/** 用藥／用道具：交給 ItemStage 演出手持模型、肢體動作與特效 */
	function playItem({ item, target, foe }, seat) {
		const act = ITEM_ACTS[item]
		if (!act) return
		const toSeat = target ? seatOf(target) : seat
		if (stage3d.cine.useItem) stage3d.cine.useItem(seat, { item, target: toSeat, foe })
		else if (foe && ITEMS[item].force) stage3d.cine.gust(seat, foe, act)
		else if (foe) stage3d.cine.dust(seat, foe, act)
		else stage3d.cine.dose(seat, toSeat, act)
		sfx[act.sound]()
	}
	function playTodo() {
		playFollowing()
		todo.forEach((q, i) => {
			while (q.length && !seatBusy(i)) {
				const x = q.shift()
				if (x.blown) stage3d.blow(i, x.blown)
				else if (x.ride) stage3d.ride(i, x.ride)
				else if (x.path) stage3d.cine.walk(i, x.path)
				else if (x.spill) playSpill(x, i)
				else if (x.item) playItem(x.item, i)
				else playAction(x.act, i, false)
			}
		})
	}
	/** 不等了：全部站到定位，還沒演的出招直接結算 */
	function flushTodo() {
		for (const q of todo) q.length = 0
		airborne = []
		showGround()
		if (stage3d) stage3d.cine.settle()
		syncBossHp()
	}
	/** 還有元素沒落地：地面與立著的東西都先維持原樣 */
	const spilling = () => airborne.length > 0 || todo.some((q) => q.some((x) => x.spill))
	/** 第 i 個座位腰上該掛幾個瓶子：還沒輪到演的那幾次投擲，瓶子仍在腰上 */
	function carriedBy(i, kind) {
		const p = S && S.players[S.seatOrder[i]]
		if (!p || S.status === 'lobby' || p.hero < 0) return HERO_RULES[kind].flasks
		const out = { ...p.flasks }
		for (const { spill } of todo[i])
			if (spill && spill.via === 'throw') out[spill.element] = (out[spill.element] || 0) + 1
		return out
	}
	/** 沒有還沒演的施放，地面就直接照規則的現況 */
	function showGround(instant) {
		if (stage3d && !spilling()) stage3d.ground.set(S.surfaces, instant)
	}
	/** 推倒的東西飛到魔王腳邊的時間，與 terrain.js 的碎塊一致 */
	const FLING_MS = 520
	/** 元素落地才換地面、扣血；seat -1 是霸王留下的，不用拋 */
	/** 風從手上吹到地上那些東西，要多久 */
	const GUST_MS = 380
	function playSpill(x, seat, delay = 0) {
		const s = x.spill,
			last = s.reactions.length
		x.seat = seat
		if (!airborne.includes(x)) airborne.push(x)
		// 推倒的東西自己會飛，箭已經射到了，踩到的就在腳下，都不用從手上拋
		const thrown = s.via === 'throw' || s.via === 'spell'
		stage3d.cine.pour(
			{
				seat: thrown ? seat : -1,
				via: s.via,
				onRelease: () => sfx.toss(),
				delay: s.via === 'gust' ? GUST_MS : delay,
				x: s.x,
				z: s.z,
				foe: s.foe,
				// 起在人身上，不是地上
				body: !!s.mate || s.via === 'tread',
				element: s.element,
				color: ELEMENT_COLOR[s.element],
				reactions: s.reactions,
			},
			(step) => {
				if (!airborne.includes(x)) return
				if (!step) {
					stage3d.ground.set(x.surfaces)
					const crack = s.via === 'throw' && VESSELS[s.element]?.sound
					if (crack) sfx[crack]()
					if (s.via !== 'gust') sfx['pour_' + s.element]()
				} else {
					const r = s.reactions[step - 1]
					sfx[r.type]()
					for (const u in r.hurt) stage3d.cine.react(seatOf(u), 'Hit')
					for (const id in r.foes) stage3d.cine.jolt(id)
					if (ruleOf(r.type).hero && api.haptic) api.haptic(50, 0.7, 0.5)
				}
				// 有反應就等炸開那一下，東西才跟著碎
				if (step || !last) stage3d.terrain.sync({ ...S, props: x.props }, false)
				x.done = step
				if (step >= last) airborne = airborne.filter((q) => q !== x)
				showGround()
				syncBossHp()
				renderTags()
				stage3d.stand()
			},
		)
	}
	/** 身上看得到的狀態，敵我一樣：元素還在飛、人還在走，就先照之前的樣子 */
	const worn = {}
	/** 兵器上帶著元素的人 → 哪一種 */
	const embers = new Map()
	function wornBy(x) {
		const id = x.uid === undefined ? foeTag(x) : x.uid
		const due = spilling() || (x.uid !== undefined && treading(seatOf(x.uid)))
		if (!due || !worn[id]) worn[id] = x.statuses
		return worn[id]
	}
	/** 每一種咬得多緊：耐火的人火小，怕火的竄得高 */
	function gripsOf(x) {
		const who = soakedOf(S, x)
		return wornBy(x).map((s) => ({ id: s.id, grip: gripOf(who, s) }))
	}
	const treading = (i) => !!stage3d && (stage3d.cine.walking(i) || todo[i].some((x) => x.path))
	/** 已經算進血量、畫面上還沒炸到的傷害 */
	function unseen(uid) {
		let n = 0
		for (const x of [...airborne, ...todo.flat()])
			if (x.spill)
				x.spill.reactions.forEach((r, i) => {
					if (i >= (x.done || 0)) n += r.hurt[uid] || 0
				})
		return n
	}
	/** 弩線發射：畫面上的箭、聲音，中箭的人與敵人都有反應 */
	function playShot({ traps, hurt, foes }) {
		stage3d?.terrain.tell({ type: 'loose', traps })
		sfx.volley()
		for (const u in hurt) stage3d?.cine.react(seatOf(u), 'Hit')
		for (const id in foes) jolt({ foe: id, damage: foes[id] })
	}
	/** 他這一步是不是搭著載人的機關換了位置 */
	const rodeBy = (uid) => {
		const act = S.lastAction
		const spec = act?.uid === uid && devicesIn(S).find((d) => d.id === act.device)
		return !!spec && deviceOf(spec) instanceof Carrier
	}
	/** 操作機關：人留在原地出力，打人的是機關，所以不排出招 */
	function workDevice(act, seat) {
		const spec = devicesIn(S).find((d) => d.id === act.device),
			prey = foeById(S, act.foe)
		if (stage3d && spec && !rodeBy(act.uid)) stage3d.cine.heave(seat, prey || spec.hit || spec.at)
		if (act.shot) playShot(act.shot)
		if (act.damage > 0)
			flashQuality((act.shieldBroken ? '破盾 -' : '-') + act.damage, 'boss-q-perfect')
		syncBossHp()
	}
	function playAction(act, seat, mine) {
		resolving = true
		resolveStart = director.clock.vis
		resolveAct = act
		resolveShown = false
		const post = act.prop === undefined ? null : S.props[act.prop]
		// 車已經在新的位置了：人是在原來的地方推的
		const at = act.rolled ? stage3d?.terrain.pillars[act.prop] : post
		director.action(
			act,
			seat,
			mine,
			post && {
				x: at.x,
				z: at.z,
				i: act.prop,
				rolled: act.rolled && { to: act.rolled, foe: act.foe },
			},
		)
	}
	/** 沒打到自己的那一擊：照樣揮完給人看，只是不用按 */
	const watching = () => !!(defSession && defSession.watch)
	/** 正在出手的是第幾次：同一回合可能有好幾個敵人輪流出手 */
	const swingKey = () => (S && S.strike ? S.strike.seq : -1)
	/** 他要揮空，但還在等人走到定位。伺服器不等，這時收到的下一回合要先收著，否則這一刀就不見了 */
	const swingDue = () =>
		!!S &&
		S.phase === 'boss_turn' &&
		!defSession &&
		!myPending() &&
		director.gateKey() !== null &&
		director.gateKey() === swingKey()
	/** 魔王回合到了：等進攻與走位演完（最多 3 秒）才開始揮 */
	function myPending() {
		return S && S.pendingHits ? S.pendingHits[myUid] || null : null
	}
	/** 這一刀要我擋，正在等演出收尾或切鏡 */
	const awaited = () =>
		!!myPending() && S.phase === 'boss_turn' && director.gateKey() === swingKey()
	function pollDefenseGate() {
		const key = director.gateKey()
		// 打到一半重置、結束或換了下一刀：引導到一半的切鏡作廢
		if (cutIn.on && cutIn.key !== key) cutIn.clear()
		if (key === null) return
		const valid =
			S &&
			S.status === 'playing' &&
			S.phase === 'boss_turn' &&
			S.strike &&
			key === swingKey() &&
			defended !== key &&
			!defSession &&
			!S.defendedUids.includes(myUid)
		if (!valid) {
			director.clearGate()
			cutIn.clear()
			clearTimeout(gateTimer)
			return
		}
		// 上一個敵人剛揮完，還沒輪到這一個
		const early = S.phaseStartedAt - serverNow()
		if (early > 0) {
			clearTimeout(gateTimer)
			gateTimer = setTimeout(pollDefenseGate, early + 20)
			return
		}
		const now = nowMs()
		// 要我擋的才切鏡；沒被打的人留在原來的畫面
		if (myPending() && director.enabled && !reducedMotion()) {
			if (!cutIn.on) {
				if (!director.gateReady(now, moving(), CutIn.TOTAL)) return
				if (director.busy()) director.fastForward()
				flushTodo()
				cutIn.begin(key, now, stage3d.wide())
				if (!cutIn.cut(now)) stage3d.cine.onLead(S.strike.foe)
				// 視窗藏起來時沒有畫面更新，靠計時器接手
				clearTimeout(gateTimer)
				gateTimer = setTimeout(pollDefenseGate, cutIn.goAt - now + 5)
			}
			if (!cutIn.done(now)) return
			director.clearGate()
		} else if (!director.pollGate(now, moving())) return
		cutIn.clear()
		clearTimeout(gateTimer)
		flushTodo()
		startBossDefenseSession(S.strike)
		renderHud()
	}
	/** 倒下後還要看他多久 */
	const lingerOf = () => (S.winner === 'village' && lookOf(defOf(S).foes[0].foe.id).linger) || 0
	let watched = 0
	function lingered(ms) {
		watched += ms
		return watched >= lingerOf()
	}
	/** 勝負已定：等最後一段演出收尾才蓋上結算面板 */
	function releaseResult() {
		if (!resultHold) return
		resultHold = false
		clearTimeout(resultTimer)
		flushTodo()
		director.fastForward()
		shownBossHp = null
		if (S && S.status === 'finished') {
			if (S.winner === 'village') {
				if (S.lesson) learn(S.bossId)
				sfx.win()
			} else sfx.lose()
		}
		renderHud()
	}

	// ── 選單的項目 ──
	function downedMate() {
		const me = getMe()
		return (
			(me &&
				S.seatOrder.find((u) => {
					const p = S.players[u]
					return u !== myUid && p && p.downed && Math.hypot(p.x - me.x, p.z - me.z) <= TOUCH
				})) ||
			null
		)
	}
	const costOf = (n) => n + ' 點'
	function ringItems() {
		const me = getMe()
		if (!me || S.status !== 'playing') return []
		const out = [],
			add = (id, cat, name, ok) =>
				out.push({
					id,
					cat,
					name,
					sub: costOf(COST[id]),
					danger: me.ap < COST[id],
					ok: ok && me.ap >= COST[id],
				})
		for (const c of CARDS.filter((x) => allowed(S, 'attack', x.id)))
			add(
				c.id,
				c.cat,
				actOf(myKind(), c.id, stage3d?.handling(seatOf(myUid))).name,
				c.id === 'guard'
					? guardHelps(S, myUid)
					: c.cat === 'skill' || damageFrom(S, myUid, c.id, undefined, targetFoe()) > 0,
			)
		const post = propNear(S, me)
		if (post >= 0 && allowed(S, 'topple'))
			// 推不動的車（頂到底、前面有東西）按不下去
			add('topple', 'field', shoveVerb(post) + propOf(S.props[post]).name, !!shovePlan())
		if (downedMate() && allowed(S, 'rescue')) add('rescue', 'field', '救起隊友', true)
		return out
	}
	function ringSel() {
		const items = ringItems()
		return (
			items.find((x) => x.id === selected && x.ok) ||
			items.find((x) => x.ok) ||
			items[0] || { id: 'steady' }
		).id
	}
	const canAct = () => ringItems().some((x) => x.ok)
	/** 這一招對誰：點過的那一個，倒下了或沒點過就是最近的 */
	let target = null
	const targetFoe = () => {
		const it = target && foeById(S, target)
		return it && it.hp > 0 ? it : nearestFoe(S, getMe())
	}
	/** 換一個目標；選單開著時鏡頭跟過去 */
	function aimFoe(id) {
		if (target === id) return
		target = id
		sfx.select()
		hintKey = ''
		renderHud()
	}
	function nextFoe(d) {
		// 照左右排，不照編號：本尊永遠是第一個
		const list = livingFoes(S).sort((a, b) => a.x - b.x || a.z - b.z),
			i = list.indexOf(targetFoe())
		if (list.length > 1) aimFoe(list[(i + d + list.length) % list.length].id)
	}
	/** 選環上的項目；再選一次同一個就出擊 */
	function pickRing(id, castIfSame) {
		const it = ringItems().find((x) => x.id === id)
		if (!it || qteActive || defSession) return
		if (!it.ok) {
			sfx.focus(false)
			return
		}
		if (id === ringSel()) {
			if (castIfSame) strike()
			return
		}
		selected = id
		sfx.select()
		renderHud()
	}
	/** 滾動一格；不能用的跳過 */
	function rollRing(d) {
		const items = ringItems().filter((x) => x.ok)
		if (items.length) pickRing(BossRing.roll(items, ringSel(), d), false)
	}
	/** 點類別：已在該類別就不動 */
	function pickCat(cat) {
		const list = ringItems().filter((x) => x.cat === cat)
		if (list.some((x) => x.id === ringSel())) return
		const it = list.find((x) => x.ok) || list[0]
		if (it) pickRing(it.id, false)
	}
	/** id：點了哪一個敵人才打開的 */
	/** 我丟的東西還在手上或半空：出招會蓋掉投擲的動作，鏡頭也會離開落點 */
	function throwing() {
		const seat = seatOf(myUid)
		return castInFlight || todo[seat].length > 0 || (!!stage3d && stage3d.cine.aloft(seat))
	}
	/** 投擲途中按了出招：記著，落地就開選單 */
	let menuNext = null
	function openWaitingMenu() {
		if (!menuNext || (S && S.status === 'playing' && throwing())) return
		const { id } = menuNext
		menuNext = null
		openMenu(id)
	}
	function openMenu(id) {
		if (mode === 'menu') return
		if (S && S.status === 'playing' && S.phase === 'player_turn' && throwing()) {
			menuNext = { id }
			return
		}
		if (!isMyTurnReady()) return
		target = id || null
		if (!canAct()) return
		letGo()
		mode = 'menu'
		sfx.select()
		renderHud()
	}
	function closeMenu() {
		if (mode !== 'menu' || qteActive) return
		mode = 'field'
		sfx.focus(false)
		renderHud()
	}
	function strike(held) {
		if (mode !== 'menu' || !isMyTurnReady()) return
		const id = ringSel(),
			it = ringItems().find((x) => x.id === id)
		if (!it || !it.ok) return
		if (id === 'rescue') startRescue()
		else startAttackQte(id, held)
	}
	function endTurn() {
		if (!isMyTurnReady() || !allowed(S, 'end')) return
		menuNext = null
		sfx.select()
		mode = 'field'
		letGo()
		lockCast(600)
		sendBossPayload({ kind: 'end' })
	}
	/** 指著哪個機關 */
	const deviceAt = (at) =>
		devicesIn(S).find((d) =>
			deviceOf(d)
				.posts()
				.some((p) => Math.hypot(at.x - p.x, at.z - p.z) <= 0.8),
		)
	/** 點到操作點、自己也站得夠近，就用那個機關；用不了就當成要走過去 */
	function useDevice(at) {
		if (!S || !isMyTurnReady()) return false
		const spec = deviceAt(at)
		if (!spec || !allowed(S, 'device') || !planDevice(S, myUid, spec.id)) return false
		sfx.select()
		lockCast(500)
		sendBossPayload({ kind: 'device', device: spec.id })
		return true
	}
	/** 走過去：伺服器同意後才開始跑 */
	function moveTo(to) {
		if (!isMyTurnReady() || !allowed(S, 'move') || !planMove(S, myUid, to)) return
		sfx.select()
		lockCast(500)
		sendBossPayload({ kind: 'move', x: to.x, z: to.z })
	}
	const canPour = (e) => isMyTurnReady() && allowed(S, 'cast') && !!sourceFor(getMe(), e)
	/** 自己身上的元素來源，再加上能沾火的人的那一招；按鈕與按鍵都照這個順序 */
	function offers() {
		const me = getMe(),
			hero = me.hero < 0 ? myKind() : me.hero,
			// 開打前還沒發，先看這個角色會帶什麼
			p = S.status === 'playing' ? me : { hero, casts: 0, flasks: HERO_RULES[hero].flasks }
		const list = sourcesOf(p).map((s) => ({
			id: s.element,
			look: s.element,
			// 腰上的瓶子畫瓶子，一個一個排；施法只有字
			flask: s.delivery === 'throw',
			name: ELEMENTS[s.element],
			left: s.left(p),
			ready: canPour(s.element),
			on: pouring === s.element,
			use: () => takeElement(s.element),
		}))
		if (loadoutOf(p).kindles)
			list.push({
				id: 'kindle',
				look: 'fire',
				name: '沾火',
				mark: '沾',
				ready: isMyTurnReady() && allowed(S, 'kindle') && canKindle(S, myUid),
				on: hasStatus(me, 'kindled'),
				use: kindleArrow,
			})
		// 開打前先看這一關會發什麼
		const carried = {
			items:
				(S.status === 'playing' ? me.items : packed(defOf(S).packs?.[heroOf(p).id], bag)) || {},
		}
		for (const it of itemsOf(carried))
			list.push({
				id: it.id,
				look: it.id,
				pic: `/ui/item_${it.id}.png`,
				flask: true,
				name: it.name,
				left: carried.items[it.id],
				ready: isMyTurnReady() && allowed(S, 'item') && patients(it.id).length > 0,
				on: passing === it.id,
				use: () => takeItem(it.id),
			})
		return list
	}
	/** 這種藥現在能給誰；自己排第一個 */
	const patients = (id) =>
		patientsFor(S, ITEMS[id])
			.sort((a, b) => (b === myUid) - (a === myUid))
			.filter((u) => canUse(S, myUid, id, u))
	/** 只有一個人用得上就直接用；不只一個時先拿在手上，點人就給他，再按一次用在自己身上 */
	function takeItem(id) {
		const who = isMyTurnReady() && allowed(S, 'item') ? patients(id) : []
		if (!who.length) return
		if (mode === 'menu') closeMenu()
		// 會動到地面的先拿在手上，讓人看清楚吹過去會怎樣
		if (passing === id || (who.length === 1 && !ITEMS[id].force)) return give(id, who[0])
		letGo()
		passing = id
		sfx.focus(true)
		dropAim()
		renderTags()
	}
	function give(item, target) {
		letGo()
		lockCast(600)
		sendBossPayload({ kind: 'item', item, target })
		dropAim()
		renderTags()
	}
	/** 指著誰：名牌底下的人都算點到，不必點準腳邊 */
	function giveAt(x, y) {
		const off = (u) => {
			const t = tags[u] || tags[foeTag({ id: u })],
				r = t && t.el.getBoundingClientRect()
			if (!r || y < r.top - 24 || y > r.bottom + 130) return Infinity
			return Math.abs(x - r.left - r.width / 2)
		}
		const [u] = patients(passing).sort((a, b) => off(a) - off(b))
		if (u && off(u) < 56) give(passing, u)
		else sfx.focus(false)
	}
	/** 按鈕裡面：瓶子剩幾個就畫幾個，用完只剩字；太多就改寫數字 */
	function offerFace(o) {
		if (!o.flask)
			return (o.mark || o.name) + (o.left === undefined ? '' : `<small>${o.left}</small>`)
		const one = `<img src="${o.pic || `/ui/flask_${o.look}.png`}" alt="" draggable="false">`
		return o.left > 3
			? `${one}<small>${o.name}${o.left}</small>`
			: one.repeat(o.left) + `<small>${o.name}</small>`
	}
	const useOffer = (id) => {
		const o = getMe() && offers().find((q) => q.id === id)
		if (o) o.use()
	}
	/** 把箭尖探進身旁的火 */
	function kindleArrow() {
		if (!isMyTurnReady() || !allowed(S, 'kindle') || !canKindle(S, myUid)) return
		if (mode === 'menu') closeMenu()
		letGo()
		lockCast(700)
		sendBossPayload({ kind: 'kindle' })
		dropAim()
	}
	/** 拿起一種元素；再按一次同一個就放下 */
	function takeElement(e) {
		if (!e || !canPour(e)) return
		if (mode === 'menu') closeMenu()
		passing = null
		pouring = pouring === e ? null : e
		sfx.focus(!!pouring)
		dropAim()
	}
	function dropAim() {
		hover = null
		pipKey = ''
		if (stage3d) stage3d.resetAim()
		renderHud()
	}
	/** 指著敵人就是丟在牠身上，搆不到就不能放；指到懸空處或太遠，靠到最近能放的地面 */
	function nearestPour(q) {
		const at = (to) => canCast(S, myUid, pouring, to)
		if (q.foe) {
			const to = targetOf(S, q)
			return at(to) ? { ...to.at, foe: q.foe } : null
		}
		// 指著腳邊：身上沾了東西的自己人，就是丟在他身上
		const mate = S.seatOrder.find((u) => {
			const p = S.players[u]
			return !p.downed && soiled(p) && Math.hypot(p.x - q.x, p.z - q.z) < 0.6
		})
		if (mate) {
			const to = targetOf(S, { target: mate })
			if (at(to)) return { ...to.at, target: mate }
		}
		const def = defOf(S),
			me = getMe()
		const snap = (p) => {
			if (onFloor(def.floor, p)) return p
			let best = null,
				low = 1e9
			for (const r of def.floor) {
				const c = closest(r, p, 0.02),
					d = Math.hypot(c.x - p.x, c.z - p.z)
				if (d < low) {
					low = d
					best = c
				}
			}
			return best
		}
		let to = snap(q)
		const d = Math.hypot(to.x - me.x, to.z - me.z),
			source = sourceFor(me, pouring)
		if (!source) return null
		const far = source.range - 0.05
		if (d > far)
			to = snap({ x: me.x + ((to.x - me.x) * far) / d, z: me.z + ((to.z - me.z) * far) / d })
		to = { x: Math.round(to.x * 100) / 100, z: Math.round(to.z * 100) / 100 }
		return canCast(S, myUid, pouring, targetOf(S, to)) ? to : null
	}
	/** 拿著扇子：指著誰就預覽往誰那邊吹，沒指就是最近搆得到的 */
	function aimGust(q) {
		const own = patients(passing),
			id = own.includes(q?.foe) ? q.foe : own[0],
			foe = id && foeById(S, id)
		hover = foe
			? {
					foe: id,
					gust: {
						to: { x: foe.x, z: foe.z },
						...tallyOf(planGust(S, myUid, foe, ITEMS[passing].force)),
					},
				}
			: null
		renderTags()
	}
	/** 一份推算裡每個人各傷多少、身上變成什麼 */
	function tallyOf({ reactions, statuses, heroes }) {
		const hurt = {},
			foes = {}
		for (const e of reactions) {
			for (const id in e.foes) foes[id] = (foes[id] || 0) + e.foes[id]
			for (const u in e.hurt) hurt[u] = (hurt[u] || 0) + e.hurt[u]
		}
		return { hurt, foes, statuses, heroes }
	}
	/** 預覽：會變成什麼、傷到誰，與伺服器用同一份推算 */
	function aimPour(q) {
		const to = q && nearestPour(q)
		if (!to) hover = null
		else {
			const plan = targetOf(S, to).plan(myUid, pouring)
			hover = {
				...to,
				pour: {
					...to,
					r: to.target ? 0.7 : SURFACE_R,
					element: pouring,
					...tallyOf(plan),
					reactions: spreadOn(to.foe, plan.reactions),
				},
			}
		}
		renderTags()
	}
	/** 身上爆開的波及從身體邊緣量起，預覽圈要畫到那麼大 */
	const spreadOn = (id, reactions) => {
		if (!id) return reactions
		const { foot } = kindOf(S, foeById(S, id))
		return reactions.map((e) => ({ ...e, r: e.r + foot }))
	}
	/** 站在這裡推下去會怎樣 */
	const shovePlan = () => planTopple(S, myUid, undefined, targetFoe())
	/** 有輪子的是推，沒有的是推倒 */
	const shoveVerb = (i) => (propOf(S.props[i]).rolls ? '推' : '推倒')
	/** 推出去的那一下：車沿著軌道衝，其他的碎了飛過去 */
	function shoved({ post, foe }) {
		const { terrain, foeSpot } = stage3d
		if (post.rolled) terrain.roll(post.i, post.rolled.to, { hits: post.rolled.foe })
		else terrain.topple(post.i, foeSpot(foe))
	}
	/** 選單停在推車時，車會衝到哪；會撞到自己人就變紅 */
	function cartAhead() {
		if (mode !== 'menu' || qteActive || !isMyTurnReady() || ringSel() !== 'topple') return null
		const plan = shovePlan()
		if (!plan?.roll) return null
		const { x, z } = S.props[plan.prop]
		return { from: { x, z }, to: plan.roll.to, fell: !!plan.crushed, held: null, strong: true }
	}
	/** 選單停在「推倒」時，地上先畫出會潑成什麼樣子 */
	function shoveAim() {
		if (mode !== 'menu' || qteActive || !isMyTurnReady() || ringSel() !== 'topple') return null
		const plan = planTopple(S, myUid, undefined, targetFoe())
		return plan && plan.element
			? {
					...plan.at,
					foe: plan.foe,
					r: SURFACE_R,
					element: plan.element,
					reactions: spreadOn(plan.foe, plan.reactions),
				}
			: null
	}
	function pourAt(q) {
		if (!pouring || !canPour(pouring)) return
		aimPour(q)
		if (!hover) {
			sfx.focus(false)
			return
		}
		const { x, z, foe, target } = hover,
			element = pouring
		letGo()
		menuNext = null
		lockCast(700)
		sendBossPayload({ kind: 'cast', element, ...(foe ? { foe } : target ? { target } : { x, z }) })
		dropAim()
	}
	/** 送出後先鎖住，等伺服器回覆；沒回也會自己解開 */
	function lockCast(ms) {
		castInFlight = true
		clearTimeout(lockCast.t)
		lockCast.t = setTimeout(() => {
			castInFlight = false
			renderActionBar()
		}, ms)
		renderActionBar()
	}
	/** 目前選的招式要不要按住 */
	function needsHold() {
		const id = ringSel()
		return id !== 'rescue' && BossCine.patternOf(myKind(), id).type !== 'tap'
	}
	function startRescue() {
		const mate = downedMate()
		if (!mate) return
		mode = 'field'
		lockCast(600)
		sendBossPayload({ kind: 'rescue', target: mate })
	}
	/** 每個座位的陣位 */
	function goals() {
		if (!S) return []
		// 大廳還沒開打：排成一列，每個人都看得到
		if (S.status === 'lobby')
			return S.seatOrder.map((u, i, a) => ({
				x: (i - (a.length - 1) / 2) * 1.12,
				z: 1.6,
				y: 0,
				downed: false,
			}))
		return S.seatOrder.map((u) => {
			const p = S.players[u]
			return {
				x: p.x,
				z: p.z,
				y: stage3d ? stage3d.terrain.lift(p.x, p.z) : 0,
				downed: p.downed && !unseen(u),
			}
		})
	}
	function getMe() {
		return S && S.players ? S.players[myUid] || null : null
	}
	function isMyTurnReady() {
		if (!S || S.status !== 'playing' || S.phase !== 'player_turn' || !getMe() || getMe().downed)
			return false
		if (interlude.on) return false
		// 上一段出招還在演（含等待伺服器確認）時不可再開一段
		if (director.counter() || director.own() || defSession) return false
		const seat = seatOf(myUid)
		if (todo[seat].length || (stage3d && stage3d.cine.walking(seat))) return false
		return !(S.actedUids && S.actedUids.includes(myUid)) && !castInFlight && !qteActive
	}
	function sendBossPayload(payload) {
		if (api.sendWs && api.isWsOpen && api.isWsOpen()) {
			api.sendWs('tugboss/beat', payload)
		} else if (api.post) {
			api
				.post('tugboss/beat', payload)
				.then((d) => {
					if (d && d.serverNow) serverOffsetMs = d.serverNow - Date.now()
					if (d && d.tugBoss) applyState(d.tugBoss)
				})
				.catch(() => {
					castInFlight = false
					renderActionBar()
				})
		}
	}
	/** held：由按住的手勢直接開始（法師、弓手） */
	function startAttackQte(act, held) {
		const seat = seatOf(myUid),
			near = act === 'topple' ? propNear(S, getMe()) : -1,
			rolled = act === 'topple' && near >= 0 ? shovePlan()?.roll : null,
			post = near >= 0 ? { x: S.props[near].x, z: S.props[near].z, i: near, rolled } : null
		const kind = myKind(),
			foe = targetFoe().id,
			pat = BossCine.patternOf(kind, act)
		qteActive = {
			foe,
			card: act,
			kind,
			pat,
			hold: pat.type !== 'tap',
			waiting: pat.type !== 'tap' && !held,
			waitAt: nowMs(),
			released: null,
			presses: [],
			grades: [],
			startedAt: nowMs(),
			coach: coached() ? strikeCoach(S.lesson.guided, pat) : null,
		}
		stageEl.classList.add('boss-qte-on')
		if (kind === 1) sfx.cast()
		director.beginOwn(seat, act, post, foe)
		sfx.launch()
		const qw = $('boss-qte-wrap')
		if (qw) {
			qw.className = 'boss-qte-wrap show ' + pat.type + ' ' + (actOf(kind, act).look || '')
			qw.style.setProperty('--hc', HEROES[kind].color)
		}
		qteKey = ''
		renderActionBar()
	}
	function finishAttackQte(grade) {
		if (!qteActive) return
		const payload =
			qteActive.card === 'topple'
				? { kind: 'topple', qte: grade, foe: qteActive.foe }
				: { kind: 'attack', card: qteActive.card, qte: grade, foe: qteActive.foe }
		const live = director.own() && director.own().live
		qteActive = null
		stageEl.classList.remove('boss-qte-on')
		mode = 'field'
		if (live) director.finishOwn(grade)
		else director.impactOwn(grade)
		const qw = $('boss-qte-wrap')
		if (qw) qw.className = 'boss-qte-wrap'
		if (grade === 'perfect') {
			sfx.flipFocus()
			flashQuality('完美', 'boss-q-perfect')
		} else if (grade === 'good') {
			sfx.flipHit()
			flashQuality('命中', 'boss-q-good')
		} else {
			sfx.flipMiss()
			flashQuality('失手', 'boss-q-miss')
		}
		if (api.haptic) api.haptic(grade === 'perfect' ? 28 : 14, 0.35, 0.2)
		lockCast(350)
		sendBossPayload(payload)
	}
	/** 按下。單擊型立刻結算；連拍型記一拍；按住型開始蓄力 */
	function triggerAttackQteInput() {
		const q = qteActive
		if (!q) return false
		const el = nowMs() - q.startedAt
		if (q.coach && !q.coach.accepts(q.hold ? 'hold' : 'tap', el, q)) {
			sfx.focus(false)
			return true
		}
		if (q.hold) {
			if (q.waiting) {
				q.waiting = false
				q.startedAt = nowMs()
				// 示範時鐘從頭算，否則會把等待的時間也走掉
				q.el = 0
				q.seenAt = undefined
				sfx.windup()
			}
			return true
		}
		if (q.pat.beats.length === 1) {
			finishAttackQte(BossCine.judgeTaps(q.pat, [el])[0])
			return true
		}
		q.presses.push(el)
		const was = q.grades,
			now = BossCine.judgeTaps(q.pat, q.presses)
		now.forEach((g, i) => {
			if (g && !was[i]) {
				if (g === 'perfect') sfx.flipFocus()
				else if (g === 'good') sfx.flipHit()
				else sfx.flipMiss()
				if (stage3d) stage3d.cine.onTick(g)
				// 打到之後才按準：命中時還不知道是完美，這時補上
				const p = director.own()
				if (g === 'perfect' && p && p.impactT !== null && p.beatNo > i) {
					if (stage3d) stage3d.cine.onLate(p)
					sfx.crit()
				}
			}
		})
		q.grades = now
		director.gradeOwn(now)
		return true
	}
	/** 放開。太短當成誤觸，回到等待按住 */
	function releaseAttack() {
		const q = qteActive
		if (!q || !q.hold || q.waiting || q.released !== null) return
		const el = nowMs() - q.startedAt
		if (el < BossCine.HOLD_MIN || (q.coach && !q.coach.accepts('release', el, q))) {
			q.waiting = true
			q.waitAt = nowMs()
			return
		}
		looseAttack(el)
	}
	/** 一直沒按住：收招退回選單，這回合還沒出手 */
	function cancelAttack() {
		qteActive = null
		stageEl.classList.remove('boss-qte-on')
		director.abortOwn()
		const w = $('boss-qte-wrap')
		if (w) w.className = 'boss-qte-wrap'
		renderHud()
	}
	function looseAttack(el) {
		const q = qteActive
		q.released = el
		director.syncOwn(el)
		director.looseOwn()
		sfx.launch()
	}
	/** 示範中：把起點往後推，演出時間才會變慢或停住。t 是有 startedAt 的那一段，s 給教練看 */
	function keepTime(t, now, s) {
		if (!t.coach || !t.coach.guided) return
		const from = t.el || 0,
			real = Math.max(0, now - (t.seenAt === undefined ? t.startedAt : t.seenAt))
		t.el = t.coach.advance(from, real, s)
		t.seenAt = now
		t.startedAt = now - t.el
		if (real && t.el - from < real * 0.98)
			director.clock.slow(Math.max(0.06, (t.el - from) / real), 34)
	}
	let litKey = null
	/** 只亮出現在該按的那個鍵 */
	function lightKey(coach, el, s) {
		const key = (coach && coach.lit(el, s)) || null
		if (key === litKey) return
		litKey = key
		const cap = $('boss-key')
		cap.textContent = key ? KEY_CAP[key] : ''
		cap.classList.toggle('on', !!key)
		$('boss-btn-parry').classList.toggle('lit', key === 'parry')
		$('boss-btn-dodge').classList.toggle('lit', key === 'dodge')
	}
	/** 每幀推進進攻判定。回傳演出要用的經過時間 */
	function tickAttack(now) {
		const q = qteActive
		if (!q.waiting) keepTime(q, now, q)
		const el = q.waiting ? 0 : now - q.startedAt,
			pat = q.pat
		lightKey(q.coach, el, q)
		if (q.waiting && !q.coach && now - q.waitAt > 4000) {
			cancelAttack()
			return
		}
		director.syncOwn(el)
		if (q.hold) {
			if (q.released === null) {
				if (el >= pat.end) looseAttack(el)
			} else if (el >= q.released + pat.loose)
				finishAttackQte(
					q.released >= pat.end && pat.type === 'draw'
						? 'miss'
						: BossCine.judgeHold(pat, q.released),
				)
			return
		}
		if (pat.beats.length === 1) {
			if (el >= pat.end) finishAttackQte('miss')
			return
		}
		if (el >= pat.beats[0]) director.impactOwn(q.grades[0] || 'good', true)
		const done = pat.beats.every((b, i) => q.grades[i]) && el >= pat.beats[pat.beats.length - 1]
		if (done || el >= pat.end)
			finishAttackQte(BossCine.totalGrade(pat.beats.map((b, i) => q.grades[i] || 'miss')))
	}
	let qteKey = ''
	/** 判定提示：連拍收圈、三顆光點、拉弓雙線，各角色不同 */
	function drawQte(now) {
		const q = qteActive,
			el = q.waiting ? 0 : now - q.startedAt,
			pat = q.pat,
			ringEl = $('boss-qte-ring'),
			dots = $('boss-qte-dots'),
			wrap = $('boss-qte-wrap')
		const say = actOf(q.kind, q.card)
		let cls = 'boss-qte-wrap show ' + pat.type + ' ' + (say.look || ''),
			marks = []
		if (pat.type === 'tap') {
			let i = pat.beats.findIndex((b, n) => !q.grades[n] && el < b + pat.good)
			if (i < 0) i = pat.beats.length - 1
			const from = i ? pat.beats[i - 1] : 0,
				lead = pat.beats[i] - el
			if (ringEl)
				ringEl.style.transform =
					'scale(' + clamp(0.443 + (lead / (pat.beats[i] - from)) * 0.557, 0.3, 1).toFixed(3) + ')'
			if (pat.beats.length > 1)
				marks = pat.beats.map(
					(b, n) => q.grades[n] || (n === i ? 'next' : el > b + pat.good ? 'miss' : ''),
				)
		} else if (pat.type === 'charge') {
			const h = q.released === null ? el : q.released
			marks = pat.steps.map((s) => (h > pat.over ? 'hot' : h >= s ? 'lit' : ''))
			const full = h >= pat.steps[2]
			if (full) cls += h > pat.over ? ' hot' : ' ready'
			if (ringEl)
				ringEl.style.transform =
					'scale(' + (full ? 0.72 : 1 - (0.28 * h) / pat.steps[2]).toFixed(3) + ')'
		} else {
			const h = q.released === null ? el : q.released,
				gap =
					64 * Math.max(0, 1 - h / pat.full) +
					(h > pat.full + pat.perfect ? 3 * Math.sin(now * 0.09) : 0)
			if (wrap) wrap.style.setProperty('--gap', gap.toFixed(1) + 'px')
			if (Math.abs(h - pat.full) <= pat.perfect) cls += ' ready'
			else if (h > pat.full) cls += ' hot'
		}
		const key = cls + '|' + marks.join()
		if (key === qteKey) return
		qteKey = key
		if (wrap) wrap.className = cls
		if (dots) dots.innerHTML = marks.map((m) => '<i class="' + m + '"></i>').join('')
	}
	/** 斬波飛向誰：自己優先，其次是範圍裡的人，都沒有就飛向範圍中央 */
	function strikeAt(pat) {
		const foe = foeById(S, pat.foe),
			lift = (x, z) => (stage3d ? stage3d.terrain.lift(x, z) : 0),
			uid = S.pendingHits[myUid] ? myUid : Object.keys(S.pendingHits)[0],
			p = uid && S.players[uid]
		if (p) return { x: p.x, z: p.z, y: lift(p.x, p.z) }
		// 人藏在蒸汽裡：鎖鏈從身旁掃過，抓不到
		const veiled = S.seatOrder
			.map((u) => S.players[u])
			.find((q) => threatened(foe, pat.shapes, q, q.uid))
		if (veiled) return { x: veiled.x + 1.1, z: veiled.z + 0.5, y: 0 }
		return shapeAt(pat, foe)
	}
	/** 會走動的敵人往哪邊出手：範圍裡有人就朝他，都沒有就朝範圍。只吃餘波的人不算 */
	function faceAt(pat) {
		const foe = foeById(S, pat.foe),
			inside = [myUid, ...S.seatOrder]
				.map((u) => S.players[u])
				.find((q) => q && !q.downed && threatened(foe, pat.shapes, q, q.uid))
		return inside ? { x: inside.x, z: inside.z } : shapeAt(pat, foe)
	}
	/** 範圍的中央 */
	function shapeAt(pat, foe) {
		const s = pat.shapes[pat.shapes.length - 1]
		if (!s || s.type === 'mark') return { x: 0, z: 2, y: 0 }
		if (s.type === 'disc' || s.type === 'slab') return { x: s.x, z: s.z, y: 0 }
		const a = s.type === 'beam' ? s.angle : 0,
			d = s.type === 'beam' ? 7 : (s.from + Math.min(s.to, 12)) / 2 + 1
		return { x: foe.x + Math.sin(a) * d, z: foe.z + Math.cos(a) * d, y: 0 }
	}
	/** 自己人打出很重的一擊：場上的東西也會嚇到。power 1 是一口氣打掉一成血 */
	/** 這一下另外帶來的事：接成連續技、頂板塌下來 */
	function flourish(act) {
		if (!stage3d) return
		const look = COMBO_LOOKS[act.combo]
		if (look) {
			flashQuality(COMBOS.find((c) => c.id === act.combo).name, 'boss-q-perfect')
			stage3d.connect(look, act.foe)
			sfx[look.sound]()
		}
		if (!act.crushed) return
		// 被車撞到的：車到了才會倒
		if (act.rolled) {
			const ms = stage3d.terrain.trip(act.prop, act.rolled) * 0.6
			setTimeout(() => {
				for (const u in act.crushed) stage3d?.cine.react(seatOf(u), 'Hit')
			}, ms)
			return
		}
		stage3d.cavein(act.prop)
		sfx.cavein()
		for (const u in act.crushed) stage3d.cine.react(seatOf(u), 'Hit')
	}
	function jolt(act) {
		if (!stage3d || !act.foe || !act.damage) return
		const foe = interlude.mask(foeById(S, act.foe)),
			power = Math.min(1.6, act.damage / (foe.maxHp * 0.1)),
			body = { x: foe.x, y: stage3d.foeSpot(foe.id).y, z: foe.z }
		stage3d.terrain.tell({ type: 'struck', foe: foe.id, at: body, power })
		foeSounds.event(foe.id, foe.hp <= 0 ? 'down' : 'hurt')
		if (foe.hp <= 0) stage3d.terrain.tell({ type: 'fallen', foe: foe.id, at: body })
		if (power > 0.6)
			stage3d.terrain.tell({ type: 'shock', at: { x: foe.x, z: foe.z }, power, step: false })
	}
	/** 這一招是不是場上別的東西代打的 */
	const helped = ({ foe, id }) => {
		const kind = kindOfFoe(foe)
		return !!kind && lookOf(kind).helpers.includes(id)
	}
	/** 這一招是場上別的東西代打的：叫牠們照出手的時鐘去打範圍裡的人 */
	function callHelpers(pat, session) {
		if (!stage3d || !helped(pat)) return
		const foe = foeById(S, pat.foe),
			inside = S.seatOrder
				.map((u) => S.players[u])
				.filter((q) => q && !q.downed && threatened(foe, pat.shapes, q, q.uid))
		stage3d.terrain.tell({
			type: 'swarm',
			hits: pat.hits,
			preys: (inside.length ? inside : [session.to]).map(({ x, z }) => ({ x, z })),
			el: () => (defSession === session ? nowMs() - session.startedAt : null),
		})
	}
	/** 按鍵節奏只在第一關慢下來教；第二關教的是站位 */
	const coached = () => !!S.lesson && lessonOf(S).side !== 'field'
	function startBossDefenseSession(pat) {
		if (!pat) return
		const mine = myPending(),
			hits = mine ? mine.hits : [],
			all = pat.hits,
			covers = pat.breaks
		defSession = {
			pat,
			watch: !mine,
			hits,
			all,
			heavy: mine ? mine.heavy : [],
			reach: pat.shapes.length ? reachOf(S, foeById(S, pat.foe)) : 0,
			skip: all.length - hits.length, // 前幾段不是打我的（掩體擋下，或我不在範圍內）
			covers,
			to: strikeAt(pat),
			face: faceAt(pat),
			land: leapOf(S),
			bonus: getMe() ? slackWith(getMe()) : 0,
			startedAt: nowMs(),
			inputs: [],
			lastInputAt: -9999,
			results: hits.map(() => null),
			leads: hits.map(() => 0),
			warned: all.map(() => false),
			gleamed: all.map(() => false),
			landed: all.map(() => false),
			feinted: false,
			sent: false,
			feintAt: pat.feintAt,
			fooled: -1,
			coach: coached() && mine ? new GuardCoach(S.lesson.guided, lessonOf(S).modes) : null,
		}
		if (!foeSounds.charge(pat)) sfx.roar()
		callHelpers(pat, defSession)
		if (!mine) return
		const bar = $('boss-defend-bar')
		if (bar)
			bar.className =
				'boss-defend-bar show' + (learned.has('defend') && !S.lesson ? ' learned' : '')
		renderHitPips()
	}
	function renderHitPips() {
		const el = $('boss-hit-pips')
		if (!el || !defSession) return
		let html = ''
		for (let i = 0; i < defSession.results.length; i++) {
			const r = defSession.results[i]
			if (r === 'parry') html += '<span class="boss-hit-pip parry">★</span>'
			else if (r === 'dodge') html += '<span class="boss-hit-pip dodge">✓</span>'
			else if (r === 'hit') html += '<span class="boss-hit-pip hit">✕</span>'
			else html += '<span class="boss-hit-pip">◯</span>'
		}
		el.innerHTML = html
	}
	/** 依到目前為止的按鍵重算判定（與伺服器同一份規則），新結算的段才播回饋 */
	function evalDefense(el) {
		const ds = defSession,
			r = judgeDefense(ds.hits, ds.inputs, ds.bonus, el, ds.heavy, ds.feintAt)
		// 被假動作騙到要當場知道：這一刀格擋不了了
		if (r.fooled !== ds.fooled) {
			ds.fooled = r.fooled
			sfx.flipMiss()
			flashQuality('太早了！', 'boss-q-miss')
		}
		let changed = false
		for (let i = 0; i < ds.hits.length; i++) {
			if (r.results[i] === null || ds.results[i] !== null) continue
			ds.results[i] = r.results[i]
			ds.leads[i] = r.leads[i]
			changed = true
			if (r.results[i] === 'parry') {
				sfx.parry()
				stage3d?.braced(true)
				flashQuality('格擋！', 'boss-q-perfect')
				const last = i === ds.hits.length - 1
				director.clock.freeze(last ? BossCine.T.LAST_PARRY_FREEZE : BossCine.T.PARRY_FREEZE)
				if (last && !reducedMotion()) director.clock.slow(0.4, 260)
				if (stage3d) stage3d.cine.onParry(last)
			} else if (r.results[i] === 'dodge') {
				sfx.dodge()
				if (stage3d) stage3d.dodge(i)
				flashQuality('閃避！', 'boss-q-good')
			} else {
				sfx.hurt()
				if (api.haptic) api.haptic(70, 0.8, 0.4)
				if (stage3d) stage3d.cine.onHit()
				stage3d?.braced(false)
				// 重擊用閃的：時機沒錯，錯的是方法，別提示太早
				const dodged = ds.heavy[i] && ds.inputs.at(-1)?.mode === 'dodge'
				flashQuality(r.leads[i] > 0 && !dodged ? '太早了！' : '命中受擊', 'boss-q-miss')
			}
		}
		if (changed) renderHitPips()
	}
	function triggerDefenseInput(mode) {
		if (!defSession || defSession.sent || defSession.watch) return false
		const at = nowMs() - defSession.startedAt
		if (defSession.coach && !defSession.coach.accepts(mode, at, defSession)) {
			sfx.focus(false)
			return true
		}
		if (at - defSession.lastInputAt < BossCine.J.COOLDOWN) return true
		defSession.lastInputAt = at
		defSession.inputs.push({ at, mode })
		evalDefense(at)
		return true
	}
	function finishBossDefense() {
		if (!defSession || defSession.sent) return
		defended = defSession.pat.seq
		if (defSession.watch) {
			// 揮完了：把收著的狀態依序補上
			defSession = null
			const later = held
			held = []
			for (const x of later) applyState(x)
			return
		}
		defSession.sent = true
		const ds = defSession
		const qw = $('boss-qte-wrap'),
			bar = $('boss-defend-bar')
		if (qw) qw.className = 'boss-qte-wrap'
		if (bar) bar.className = 'boss-defend-bar'
		if (ds.results.every((x) => x !== 'hit')) learn('defend')
		sendBossPayload({ kind: 'defend', strike: ds.pat.seq, inputs: ds.inputs })
		defSession = null
	}

	function flashQuality(text, cls) {
		const el = $('boss-quality')
		if (!el) return
		el.textContent = text
		el.className = 'boss-quality ' + cls + ' boss-quality-show'
		clearTimeout(flashQuality.t)
		flashQuality.t = setTimeout(() => {
			el.className = 'boss-quality ' + cls
		}, 950)
	}
	let hintKey = '',
		pipKey = ''
	function renderActionBar() {
		const me = getMe(),
			ready = isMyTurnReady(),
			menu = ready && mode === 'menu',
			show = (id, on) => {
				const el = $(id)
				if (el) el.style.display = on ? '' : 'none'
				return el
			}
		show('boss-action-bar', menu)
		const hint = show('boss-sel-hint', menu)
		if (menu && hint) {
			const id = ringSel(),
				dmg = id === 'rescue' ? 0 : Math.round(damageFrom(S, myUid, id, undefined, targetFoe())),
				name = ringItems().find((x) => x.id === id)
			const html = '<b>' + (name ? name.name : '') + '</b>' + (dmg ? '<i>' + dmg + '</i>' : '')
			if (html !== hintKey) {
				hintKey = html
				hint.innerHTML = html
			}
		}
		const lb = $('boss-lock')
		if (lb) lb.textContent = needsHold() ? '按住' : '出擊'
		// 下緣：行動點與兩個按鈕
		const playing = !!(S && S.status === 'playing' && me && !me.downed),
			mine = playing && S.phase === 'player_turn' && !S.actedUids.includes(myUid)
		show(
			'boss-turnbar',
			mine && !qteActive && !director.own() && !director.counter() && !defSession,
		)
		$('boss-turnbar').classList.toggle('aside', menu)
		stageEl.classList.toggle('lesson', !!S.lesson)
		stageEl.classList.toggle('guided', !!S.lesson && S.lesson.guided)
		const field = !!S.lesson && lessonOf(S).side === 'field'
		stageEl.classList.toggle('field-lesson', field)
		stageEl.classList.toggle('no-act', field && !allowed(S, 'attack') && !allowed(S, 'rescue'))
		stageEl.classList.toggle('no-cast', field && !allowed(S, 'cast'))
		if (!mine) return
		if (pouring && (me.downed || !sourceFor(me, pouring))) letGo()
		if (passing && (me.downed || !me.items[passing])) letGo()
		const own = offers(),
			want = !ready
				? 0
				: pouring
					? CAST_COST
					: passing
						? ITEMS[passing].cost
						: ((hover?.plan || hover?.device)?.cost ?? 0),
			key = [me.ap, want, ready, mode, canAct(), me.hero, fieldCue()]
				.concat(own.map((o) => [o.id, o.left, o.ready, o.on]))
				.join('/')
		if (key === pipKey) return
		pipKey = key
		let html = ''
		for (let i = 0; i < Math.max(4, me.ap); i++)
			html += '<i class="' + (i >= me.ap ? '' : i >= me.ap - want ? 'use' : 'on') + '"></i>'
		$('boss-ap').innerHTML = html
		$('boss-elements').innerHTML = own
			.map(
				(o) =>
					`<button type="button" class="boss-element ${o.look}${o.flask ? ' flask' : ''}${o.flask && !o.left ? ' empty' : ''}${o.on ? ' on' : ''}" data-element="${o.id}" aria-label="${o.name}${o.left === undefined ? '' : '，剩 ' + o.left}" aria-pressed="${o.on}"${o.ready ? '' : ' disabled'}>${offerFace(o)}</button>`,
			)
			.join('')
		// 東西帶多了，這一排會碰到左下角的按鈕：真的碰到才往上讓
		const bar = $('boss-turnbar'),
			corner = document.querySelector('#party-bar .row')
		if (corner && !menu)
			bar.classList.toggle(
				'lift',
				bar.getBoundingClientRect().left < corner.getBoundingClientRect().right + 14,
			)
		$('boss-act').disabled = !ready || !canAct()
		$('boss-act').textContent = mode === 'menu' ? '走位' : '出招'
		$('boss-end').disabled = !ready
		const cue = fieldCue()
		$('boss-end').classList.toggle('lit', cue === 'end' || (!S.lesson && ready && !canAct()))
		$('boss-act').classList.toggle('lit', cue === 'act')
		for (const b of $('boss-elements').children)
			b.classList.toggle('lit', cue === b.dataset.element)
	}
	/** 走位課的示範：現在該按哪一個（end、act 或元素名）；還在路上就只看地上的落點 */
	function fieldCue() {
		const me = getMe()
		if (!me || !S.lesson || !isMyTurnReady()) return null
		const { finish } = lessonOf(S),
			{ goal, guided, cue } = S.lesson
		if (finish === 'cast') {
			if (pouring || goal) return null
			return cue || (guided ? 'end' : null)
		}
		if (!guided) return null
		return finish && goal && Math.hypot(goal.x - me.x, goal.z - me.z) <= SLACK ? finish : null
	}
	// ── 俯視走位：滑到哪裡就預覽哪裡 ──
	let hover = null // { x, z, plan, hot, gain }
	/** 指著用得了的機關：要花幾點、誰會受傷；要斷的那條弦先抖一下 */
	function aimDevice(p) {
		const spec = p && allowed(S, 'device') && deviceAt(p),
			plan = spec && planDevice(S, myUid, spec.id)
		if (!plan) return false
		if (hover?.device?.id !== spec.id && spec.string)
			stage3d?.terrain.tell({ type: 'pluck', string: spec.string, power: 0.6 })
		hover = { ...spec.at, plan: null, device: { id: spec.id, statuses: {}, heroes: {}, ...plan } }
		return true
	}
	function aimAt(p) {
		if (!p || !allowed(S, 'move')) {
			hover = null
			return
		}
		const raw = { x: Math.round(p.x * 100) / 100, z: Math.round(p.z * 100) / 100 },
			// 教學亮著的落點：點在圈裡就是點它
			lit = S.lesson?.goal,
			aim = lit && Math.hypot(lit.x - raw.x, lit.z - raw.z) <= AIM_SLACK ? lit : raw,
			to = aimNear(S, myUid, aim)
		if (!to) {
			hover = { ...raw, plan: null }
			return
		}
		const plan = planMove(S, myUid, to)
		const now = damageFrom(S, myUid, 'steady'),
			then = damageFrom(S, myUid, 'steady', to)
		const { hurt, tread } = foresee(S, myUid, to, plan.path)
		hover = {
			...to,
			plan,
			wind: planWind(S, myUid, to),
			tread: tread && tallyOf(tread),
			hot: livingFoes(S).some((f) => (f.candidates || []).some((c) => threatened(f, c, to, myUid))),
			graze: livingFoes(S).some((f) =>
				(f.candidates || []).some((c) => hitsAt(S, f, c, to, myUid).count > 0),
			),
			// 路上炸的，加上停在那裡等敵人出完手會燒掉的
			burn: hurt,
			gain: !then ? '✕' : !now ? '' : Math.round((then / now - 1) * 100),
		}
	}
	/** 這回合結束時，風會把自己從哪裡帶到哪裡：指著的地方，沒指就是站著的地方 */
	function windAhead() {
		if (hover?.gust)
			return { from: getMe(), to: hover.gust.to, fell: false, held: null, strong: true }
		if (!S?.gust || !isMyTurnReady()) return null
		const from = hover?.plan ? hover : getMe(),
			way = hover?.plan ? hover.wind : planWind(S, myUid, from)
		return way && { from, to: way.at, fell: way.fell, held: way.held }
	}
	let cursorKey = ''
	function drawCursor(x, y, on) {
		const el = $('boss-cursor')
		if (!el) return
		const plan = on && hover && (hover.plan || hover.device)
		el.style.display = plan ? '' : 'none'
		if (!plan) return
		el.style.transform = 'translate(' + Math.round(x + 18) + 'px,' + Math.round(y - 14) + 'px)'
		const g = hover.gain,
			key = plan.cost + '|' + g + hover.hot + hover.graze + hover.burn
		if (key === cursorKey) return
		cursorKey = key
		el.className = 'boss-cursor' + (hover.hot ? ' hot' : hover.graze ? ' graze' : '')
		el.innerHTML =
			'<span>' +
			'<i></i>'.repeat(plan.cost) +
			'</span>' +
			(g === '✕'
				? '<b class="down">✕</b>'
				: g
					? '<b class="' + (g > 0 ? 'up' : 'down') + '">' + (g > 0 ? '+' : '') + g + '%</b>'
					: '') +
			(hover.burn ? '<b class="burn">−' + Math.round(hover.burn) + '</b>' : '')
	}
	function renderHud() {
		if (!S) return
		const st = $('boss-st')
		if (st) {
			st.textContent = S.status === 'playing' && !getMe() ? '觀戰中' : ''
		}
		const rl = $('boss-round-lbl')
		if (rl) {
			rl.textContent = S.status === 'playing' && !S.lesson ? '第 ' + S.turnNo + ' 回合' : ''
		}
		renderTags()
		/** 半路上打起來的：贏了就只有繼續走，沒有再打一次這回事 */
		const onward =
			S.status === 'finished' && S.winner === 'village' && !!getMe() && !!api.getState().detour
		/** 全隊倒下，而來的路上有營火：回去是唯一的路 */
		const wake =
			S.status === 'finished' &&
			S.winner !== 'village' &&
			!!getMe() &&
			!api.getState().detour &&
			!!campOf(S.bossId)
		document.body.classList.toggle('boss-onward', onward || wake)
		const res = $('boss-result')
		if (res) {
			if (S.status === 'finished' && !resultHold) {
				const win = S.winner === 'village'
				let html =
					'<div class="boss-res-card"><div class="boss-res-title">' +
					(win ? lookOf(defOf(S).foes[0].foe.id).win : '全員倒下') +
					'</div>'
				if (!S.lesson)
					html +=
						'<div class="boss-res-score">第 ' +
						S.turnNo +
						' 回合・隊伍 HP ' +
						Math.ceil(S.partyHp) +
						'/' +
						S.partyMaxHp +
						'</div>'
				for (const o of found)
					html += `<div class="boss-res-found"><img src="${picOf(o.def)}" alt="" draggable="false">${titleOf(o)}</div>`
				for (const uid of S.lesson ? [] : S.seatOrder) {
					const p = S.players[uid]
					if (p)
						html +=
							'<div class="boss-res-row">' +
							esc(p.name) +
							'：傷害 ' +
							p.dealt +
							'・格擋 ' +
							p.parries +
							'・完美 ' +
							p.perfects +
							'</div>'
				}
				const up = win && !S.lesson && getMe() ? nextStop(S) : null
				html +=
					'<div class="boss-res-actions">' +
					doors() +
					(onward ? '<button class="btn pri sm" id="boss-climb">繼續走</button>' : '') +
					(up
						? `<button class="btn pri sm" id="boss-climb">${up.floor}・${ENCOUNTERS[up.stage].name}</button>`
						: '') +
					(onward
						? ''
						: '<button class="btn sm' +
							(S.lesson || up ? '' : ' pri') +
							'" id="boss-again">' +
							(wake ? '回到營火' : lookOf(defOf(S).foes[0].foe.id).again) +
							'</button>') +
					(onward || wake ? '' : '<button class="btn sm" id="boss-back">回大廳</button>') +
					'</div></div>'
				res.innerHTML = html
				res.classList.remove('hidden')
			} else {
				res.classList.add('hidden')
				res.innerHTML = ''
			}
		}
		renderStageLink()
		const calm = $('boss-calm')
		if (calm) {
			calm.textContent = S.calm ? '步調：從容' : '步調：緊迫'
			calm.style.display = S.lesson || S.hostUid !== myUid ? 'none' : ''
		}
		renderHeroPick()
		renderActionBar()
	}
	/** 教學結束後往哪走 */
	function doors() {
		if (!S.lesson) return ''
		const { next } = lookOf(defOf(S).foes[0].foe.id),
			door = (stage, text, pri) =>
				`<button class="btn${pri ? ' pri' : ''} sm" data-stage="${stage}">${text}</button>`
		return (next ? door(next.stage, next.text, true) : '') + door('', '上石階', !next)
	}
	/** 教學與本關之間的門：大廳進教學，教學裡隨時可以跳過 */
	function renderStageLink() {
		const b = $('boss-stage-link')
		if (!b) return
		b.hidden = !S.lesson && S.status !== 'lobby'
		// 學完第一關、還沒學第二關的人，直接接著學
		const step = learned.has('sentinel') && !learned.has('warden') ? 'warden' : 'sentinel'
		b.dataset.stage = S.lesson ? '' : step
		b.textContent = S.lesson ? '跳過教學' : '教學'
		// 沒學過的人，教學比開打醒目
		b.classList.toggle('pri', !S.lesson && !(learned.has('sentinel') && learned.has('warden')))
	}
	function myKind() {
		return kindOfSeat(seatOf(myUid))
	}
	let heroKey = ''
	const gearPick = new GearPicker()
	/** 我收藏的裝備；found：這一場剛拿到的 */
	let owned = [],
		/** 自己帶著的藥 */
		bag = {},
		found = []
	function takeOwned(list, status) {
		if (!list) return
		const had = owned
		owned = list
		if (status === 'finished') found.push(...list.filter((o) => !had.some((h) => h.def === o.def)))
		else found = []
	}
	function renderHeroPick() {
		const box = $('boss-heroes')
		if (!box) return
		const show = !!(S && S.status === 'lobby' && getMe()),
			bots = show ? S.seatOrder.filter((u) => S.players[u] && S.players[u].bot) : [],
			room = show && !S.lesson ? Math.min(3, 4 - humans()) : 0
		const key = show
			? 'k' +
				myKind() +
				'/' +
				room +
				'/' +
				bots.map((u) => S.players[u].hero).join('') +
				gearPick.key(HERO_RULES[myKind()].id, owned, getMe().gear, defOf(S).age)
			: ''
		if (key === heroKey) return
		heroKey = key
		box.style.display = show ? 'flex' : 'none'
		if (!show) return
		box.innerHTML =
			'<div role="radiogroup" aria-label="選擇角色" style="display:contents">' +
			HEROES.map((h, i) => {
				const on = i === myKind()
				return (
					'<button type="button" class="boss-hero' +
					(on ? ' on' : '') +
					'" role="radio" aria-checked="' +
					on +
					'" data-hero="' +
					i +
					'" style="--hc:' +
					h.color +
					'"><b>' +
					h.name +
					(bots.some((u) => S.players[u].hero === i) ? '<i>AI 隊友</i>' : '') +
					'</b><span>' +
					h.basic +
					'</span></button>'
				)
			}).join('') +
			'</div>' +
			(S.lesson
				? ''
				: gearPick.html(HERO_RULES[myKind()].id, owned, getMe().gear, defOf(S).age) +
					botPicker(bots.length, room))
	}
	const botPicker = (n0, room) =>
		'<div class="boss-bots" role="radiogroup" aria-label="AI 隊友人數"><span>AI 隊友</span>' +
		[0, 1, 2, 3]
			.map(
				(n) =>
					'<button type="button" role="radio" data-bots="' +
					n +
					'" aria-checked="' +
					(n === n0) +
					'" class="' +
					(n === n0 ? 'on' : '') +
					'"' +
					(n > room ? ' disabled' : '') +
					'>' +
					n +
					'</button>',
			)
			.join('') +
		'</div>'
	function pickHero(i) {
		if (!S || S.status !== 'lobby' || !HEROES[i] || i === myKind()) return
		sfx.select()
		api
			.post('tugboss/hero', { hero: i })
			.then((d) => {
				if (d && !d.ok) api.toast(d.error || '換角色失敗')
			})
			.catch(() => api.toast('換角色失敗'))
	}

	/** 真人數：滿房時 AI 會讓位，能不能加入只看真人 */
	function humans() {
		return S.seatOrder.filter((u) => S.players[u] && !S.players[u].bot).length
	}
	function setBots(n) {
		sfx.select()
		api
			.post('tugboss/bots', { count: n })
			.then((d) => {
				if (d && !d.ok) api.toast(d.error || '調整 AI 隊友失敗')
			})
			.catch(() => api.toast('調整 AI 隊友失敗'))
	}
	let joinInFlight = false
	function ensureJoin() {
		if (!S || !myUid || joinInFlight) return
		if (S.status !== 'playing' && !S.players[myUid] && humans() < 4) {
			joinInFlight = true
			api
				.post('tugboss/join')
				.catch(() => {})
				.then(() => {
					joinInFlight = false
				})
		}
	}
	/** 進行中（含剛分出勝負的那一包）的新出招／防守結果 → 演出與閘門 */
	function applyCombat(prevBossHp) {
		// 演出層認得的是「這一招、按得多準」
		const last = S.lastAction,
			act = last && { ...last, roll: { card: last.card, qte: last.qte } },
			df = S.lastDefense,
			ended = S.status === 'finished'
		const newAct = act && act.seq > lastActionSeq,
			newDef = df && df.seq > lastDefenseSeq
		const mine = newAct && act.uid === myUid
		// 我的 QTE 還開著，但伺服器已代打、換階段或分出勝負
		if (qteActive && (mine || ended || S.phase !== 'player_turn')) {
			qteActive = null
			hideQteUi()
			if (!mine) director.abortOwn()
		}
		// 伺服器已經替我結算，或換下一個敵人出手了
		const stale = defSession && !defSession.watch && defSession.pat.seq !== swingKey()
		if (defSession && (ended || S.phase === 'player_turn' || stale)) {
			defSession = null
			hideQteUi()
		}
		if (shownBossHp === null) shownBossHp = prevBossHp
		if (newDef) {
			lastDefenseSeq = df.seq
			if (df.counterTriggered)
				director.startCounter(df.foe, COUNTER_SHOW_MS / reelOf(S, foeById(S, df.foe)))
			// 隊友挨打或擋下，畫面上也要有反應
			if (stage3d)
				for (const u of df.struck)
					if (u !== myUid) stage3d.cine.react(seatOf(u), df.damageBy[u] ? 'Hit' : 'Parry')
		}
		// 有人剛把箭尖點著
		for (const u of S.seatOrder) {
			const edge = S.players[u] && edgeOn(S.players[u])?.edge
			if (edge && embers.get(u) !== edge && stage3d) {
				stage3d.cine.ember(seatOf(u), ELEMENT_COLOR[edge])
				sfx['pour_' + edge]()
			}
			if (edge) embers.set(u, edge)
			else embers.delete(u)
		}
		const spill = S.spill && S.spill.seq > lastSpillSeq ? S.spill : null
		if (spill) {
			lastSpillSeq = spill.seq
			const x = { spill, surfaces: S.surfaces, props: S.props, fresh: S }
			if (spill.by === myUid) castInFlight = false
			if (!stage3d) airborne = []
			else if (['shove', 'arrow', 'blade'].includes(spill.via)) {
				// 等那一下打出去才算
				x.seat = seatOf(spill.by)
				x.follows = true
				airborne.push(x)
			} else if (spill.by) {
				// 先搧，東西才被捲走
				if (spill.via === 'gust' && newAct && act.item) todo[seatOf(spill.by)].push({ item: act })
				todo[seatOf(spill.by)].push(x)
			} else playSpill(x, -1)
		}
		if (newDef && stage3d) {
			for (const w of df.warded) stage3d.cine.ward(seatOf(w.by), seatOf(w.mate))
			if (df.warded.length) sfx.ward()
			if (df.shot) playShot(df.shot)
			for (const u in df.burned) stage3d.cine.react(seatOf(u), 'Hit')
			if (df.spread) sfx.flare()
			else if (Object.keys(df.burnedFoes).length || Object.keys(df.burned).length) sfx.burn()
		}
		if (newAct) {
			lastActionSeq = act.seq
			const seat = seatOf(act.uid)
			if (mine) castInFlight = false
			if (act.item) {
				if (spill?.via !== 'gust') todo[seat].push({ item: act })
			} else if (act.card === 'device') workDevice(act, seat)
			else if (mine || !stage3d) playAction(act, seat, mine)
			else todo[seat].push({ act })
		}
		if (!director.pendingImpact() && !acting()) shownBossHp = null
		if (ended) {
			castInFlight = false
			director.clearGate()
			clearTimeout(gateTimer)
			if (!resultHold) {
				const least = director.enabled ? (spill || acting() ? 1900 : 700) : 0
				resultHold = { until: nowMs() + least }
				watched = 0
				resultTimer = setTimeout(releaseResult, director.enabled ? 4600 + lingerOf() : 0)
			}
		} else if (
			S.phase === 'boss_turn' &&
			S.strike &&
			!defSession &&
			defended !== swingKey() &&
			!S.defendedUids.includes(myUid)
		) {
			if (director.gateKey() !== swingKey()) {
				director.armGate(swingKey(), nowMs())
				clearTimeout(gateTimer)
				gateTimer = setTimeout(pollDefenseGate, director.enabled ? BossCine.T.DEFENSE_CAP + 20 : 0)
			}
		} else director.clearGate()
	}
	/** 場景是照哪一關搭的；隊伍去了別的關就整頁重來 */
	let builtFor = null
	function applyState(s) {
		if (!s) return
		builtFor ??= s.bossId
		// 倒下之後在營火醒來：前面還是同一場，但人已經回到路上
		if (s.bossId !== builtFor || api.getState().walk) return api.followStage(s.bossId)
		if ((watching() || swingDue()) && s.status !== 'lobby') {
			held.push(s)
			return
		}
		const prevStatus = S ? S.status : null
		const prevBossHp = S ? hpOf(S) : null
		const prevPhase = S ? S.phase : null,
			prevFoes = S && prevStatus === 'playing' ? S.foes : []
		S = s
		ensureJoin()
		if (S.status === 'playing' && prevStatus !== 'playing') {
			cancelCinematics()
			speech.reset()
			if (stage3d) stage3d.orbit.reset()
			selected = 'steady'
			seenSteps = {}
			for (const u of S.seatOrder) seenSteps[u] = S.players[u].steps
			lastActionSeq = S.actionSeq || 0
			lastDefenseSeq = S.defenseSeq || 0
			lastSpillSeq = S.spill ? S.spill.seq : 0
			if (S.phase === 'boss_turn') {
				director.armGate(swingKey(), nowMs())
				gateTimer = setTimeout(pollDefenseGate, 50)
			}
		} else if (S.status === 'playing' || (S.status === 'finished' && prevStatus === 'playing')) {
			applyCombat(prevBossHp)
		} else if (S.status === 'lobby' || prevStatus !== 'finished') {
			cancelCinematics()
		}
		raiseCurtain(prevFoes)
		// 誰走動了：排進他自己的演出順序。被拉走的不用跑，由舞台滑過去
		const pulled = (S.lastDefense && S.lastDefense.pulled) || []
		if (S.status !== 'lobby')
			S.seatOrder.forEach((u, i) => {
				const p = S.players[u]
				if (p.steps === seenSteps[u]) return
				const dragged = S.phase === 'player_turn' && prevPhase === 'boss_turn' && pulled.includes(u)
				const blown =
					S.phase === 'player_turn' && prevPhase === 'boss_turn' && S.lastDefense?.blown?.[u]
				if (stage3d && seenSteps[u] !== undefined && blown)
					todo[i].push({ blown: { ...blown, back: { x: p.x, z: p.z } } })
				else if (stage3d && seenSteps[u] !== undefined && rodeBy(u))
					todo[i].push({ ride: { id: S.lastAction.device, to: { x: p.x, z: p.z } } })
				else if (stage3d && seenSteps[u] !== undefined && !dragged) {
					// 走過去才踩到：先演走路
					const last = todo[i].at(-1),
						// 這一步踩到的，不是前面排著還沒演的
						trod = last && last.fresh === s && last.spill.via === 'tread'
					todo[i].splice(trod ? -1 : todo[i].length, 0, { path: p.path })
				}
				if (u === myUid) castInFlight = false
				seenSteps[u] = p.steps
			})
		if (S.phase !== 'player_turn') {
			// 敵人搶先出手時，送出去還沒回音的動作已經作廢
			castInFlight = false
			mode = 'field'
			letGo()
		}
		hover = null
		showGround(prevStatus !== 'playing')
		pipKey = ''
		renderHud()
		if (stage3d) stage3d.onState(S, prevStatus !== 'playing' && S.status !== 'finished')
	}

	// ── 程序化貼圖工廠（暮藍大氣層、石橋法線、體積迷霧、卡牌銘牌）──
	function makeShadowCanvas() {
		const c = document.createElement('canvas')
		c.width = 64
		c.height = 64
		const g = c.getContext('2d')
		const r = g.createRadialGradient(32, 32, 2, 32, 32, 30)
		r.addColorStop(0, 'rgba(0,0,0,0.48)')
		r.addColorStop(0.55, 'rgba(0,0,0,0.18)')
		r.addColorStop(1, 'rgba(0,0,0,0)')
		g.fillStyle = r
		g.fillRect(0, 0, 64, 64)
		return c
	}

	// 透明卡牌銘牌覆蓋層（搭配 GLSL 視差深淵窗與實體 3D GLB 聖物）
	async function buildThree() {
		let THREE, GLTFLoader
		try {
			THREE = await import('three/webgpu')
			const mod = await import('three/examples/jsm/loaders/GLTFLoader.js')
			GLTFLoader = mod.GLTFLoader || mod.default
		} catch {
			return null
		}
		let renderer
		try {
			// 不支援 WebGPU 的瀏覽器會自動退回 WebGL 2
			renderer = new THREE.WebGPURenderer({ canvas: cv, powerPreference: 'high-performance' })
			await renderer.init()
		} catch {
			return null
		}
		renderer.setClearColor(0x000000, 0)
		renderer.shadowMap.enabled = true
		renderer.shadowMap.type = THREE.PCFShadowMap
		const maxAniso = Math.min(8, renderer.getMaxAnisotropy())

		stageEl.classList.add('boss-3d-on')
		const scene = new THREE.Scene()
		const CAM_FOV = 62
		const camera = new THREE.PerspectiveCamera(CAM_FOV, 16 / 9, 0.1, 130)
		camera.position.set(0, 2.05, 8.4)
		camera.lookAt(0, 3.85, -6.2)
		scene.add(camera)

		// 介面層（選招選單）另外算圖，不吃場景的光、霧與調色
		const uiScene = new THREE.Scene()
		uiScene.add(new THREE.HemisphereLight(0xffffff, 0x8890a8, 3))

		const stageRig = new THREE.Group()
		stageRig.position.y = 0.45
		scene.add(stageRig)

		// GLB 載入與正規化工具（防暗金屬吃光）
		const loader = new GLTFLoader()
		const mixers = []
		/** 裝上動作，並排進每幀要更新的那一串 */
		function attachAnimRig(root, animations) {
			const rig = animRig(root, animations)
			if (rig) mixers.push(rig.mixer)
			return rig
		}
		const pending = []
		function loadGlb(file) {
			const got = new Promise((resolve) => {
				loader.load(
					'/models/' + file,
					(gltf) => {
						assetsLoaded++
						resolve({ scene: gltf.scene, animations: gltf.animations || [] })
					},
					undefined,
					() => {
						assetsLoaded++
						resolve(null)
					},
				)
			})
			pending.push(got)
			return got
		}

		/** 敵人的模型：同一種只載入一次，之後的每一個是共用網格與貼圖的複本 */
		const loadCast = castFrom(loadGlb)

		const { attribute } = await import('three/tsl')
		const def = defOf(S || (await stateReady))
		const view = viewOf(def.id)
		// 建模好的石橋是直橋站位的地基；灰盒場地不靠它
		const causeway = view.causeway ? await loadGlb('causeway.glb') : { scene: new THREE.Group() }
		if (!causeway) return null
		useSpace(new view.space({ zones: def.zones }))
		useLight(view.light || GATE_LIGHT)
		const stonework = matterOf(view.stone?.floor || 'flagstone').ground(attribute('color')),
			masonry = matterOf(view.stone?.wall || 'masonry').ground(attribute('color'))
		const plank = matterOf('timber').ground(attribute('color'))
		const glower = new Glower()
		const terrain = BossCine.createTerrain(THREE, {
			glower,
			stageRig,
			causeway: causeway.scene,
			set: view.set,
			looks: view.looks,
			stone: stonework,
			masonry,
			earth: matterOf('earth').ground(attribute('color')),
			plank,
			cloth: matterOf('cloth').mesh(),
			dyed: matterOf('dyed').mesh(),
			hung: matterOf('hung').mesh(),
			paper: matterOf('paper').mesh(),
			feather: (m) => toInk(m, { flat: 0.2, sat: 0.55, gain: 2.1, brush: 5, rim: 1.8 }),
			def,
			load: loadGlb,
			flames,
			props: {
				// 可互動的石柱：比岩壁亮，一眼分得出來
				rock(o) {
					matterOf('pillar').paint(o)
					return this.unit(o)
				},
				/** 人砌的：跟地板同一種石頭 */
				masonry(o) {
					o.traverse((m) => m.isMesh && (m.material = masonry))
					return this.unit(o)
				},
				unit(o) {
					const unit = new THREE.Group(),
						inner = frameHero(THREE, o, {}, 6.2)
					inner.scale.setScalar(1 / 6.2)
					unit.add(inner)
					return unit
				},
				wood: (o) => matterOf('timber').paint(o),
				/** 活的植物：照頂點色，不換成木料 */
				living: (o) => inkModel(o, { brush: 7, rim: 1.4 }),
				/** 麻布、草繩：頂點色加上算出來的織紋 */
				woven: (o) => matterOf('sacking').paint(o),
				/** 布景自己調材質時用的底 */
				matters: { masonry, stone: stonework, plank },
			},
			ink: (o, wood) => matterOf(wood ? 'ladder' : 'bridgeRock').paint(o),
			hooks: {
				sparks: (o) => cine.sparks(o),
				smoke: (o) => cine.smoke(o),
				sound: (n, ...more) => sfx[n](...more),
				/** 看不見的龐然大物踏了一步，整條街跟著晃 */
				loom: (at, power) => impacts.strike(new Shock({ at, power, kind: 'step' })),
				/** 不下場的東西出聲，見 set/lurker.js */
				heard: (id, act, mix) => stageAudio.voiceOf(id)?.release(act, mix),
				onRubble: (big, id) => {
					cine.onRubble(big, id)
					sfx.slam()
				},
				/** 車撞停了：hits 是撞在誰身上 */
				onCrash: (at, hits) => {
					sfx.buffer()
					impacts.strike(new Shock({ at, power: hits ? 0.8 : 0.35, kind: 'blow' }))
					if (hits) cine.jolt(hits)
				},
			},
		})
		const ground = createGround(THREE, { stageRig, lift: terrain.lift, floor: def.floor, flames })
		const tallies = new Tallies({ stageRig, lift: terrain.lift })
		const snared = (x) => wornBy(x).some((s) => STATUSES[s.id].binds)
		/** 此刻被根鬚纏住的人與敵人，畫在他們現在的位置 */
		const boundNow = () =>
			!S || S.status !== 'playing'
				? []
				: [
						...S.foes
							.filter((x) => x.hp > 0 && !x.y && snared(x))
							.map((x) => {
								const { foot } = kindOf(S, x)
								return {
									key: x.id,
									x: x.x,
									z: x.z,
									r: Math.max(0.5, foot * 0.8),
									h: 0.8 + foot * 0.6,
								}
							}),
						...S.seatOrder.flatMap((u, i) => {
							const v = villagers[i]
							if (!v?.group.visible || !snared(S.players[u])) return []
							const { x, z } = v.group.position
							return [{ key: u, x, z, r: 0.34, h: 0.7 }]
						}),
					]
		for (const piece of view.setpieces)
			place({ parent: stageRig, load: loadGlb, stone: stonework, ink: inkModel }, piece)
		const ladders = laddersOf(def.floor, terrain.lift)
		const inclines = inclinesOf(def.floor, terrain.lift)

		const gate = openWorld(def.id, { scene, load: loadGlb, masonry, plank, above: terrain.above })
		const clearance = new Clearance({ terrain, gate })
		const post = createPost(renderer, { scene, camera, uiScene, sun: gate.lights.fire })

		pending.push(
			terrain.ready.then(() => {
				buildShieldRing()
				if (S) terrain.sync(S, true)
			}),
		)

		const shadowTex = new THREE.CanvasTexture(makeShadowCanvas())
		const shadowMat = new THREE.MeshBasicMaterial({
			map: shadowTex,
			transparent: true,
			fog: false,
			depthWrite: false,
		})
		const shadowGeo = new THREE.PlaneGeometry(1.55, 1.55)

		// 4 位真實雕塑 CC0 GLB 英雄（已於 Blender 物理移除騎士圓盤並綁定骨架動畫）
		const villagers = []
		for (let i = 0; i < 4; i++) {
			const g = new THREE.Group()
			const sh = new THREE.Mesh(shadowGeo, shadowMat)
			sh.rotation.x = -Math.PI / 2
			sh.position.y = 0.02
			g.add(sh)
			g.position.set(0, 0.35, 1.6)
			const yaw = Math.PI
			g.rotation.order = 'YXZ'
			g.rotation.y = yaw
			stageRig.add(g)
			const vEntry = {
				group: g,
				kind: i,
				body: null,
				rig: null,
				load: 0,
				phase: i * 1.1,
				anim: null,
				home: { x: 0, y: 0, z: 1.6 },
				yaw,
				shadow: sh,
				skinned: null,
				mats: [],
				seen: 1,
			}
			villagers.push(vEntry)
		}
		// 瓶罐：腰上掛的、手上丟的、碎掉的都從這裡來
		const vessels = new VesselKit({
			stageRig,
			lift: terrain.lift,
			onFloor: (p) => onFloor((S ? defOf(S) : def).floor, p),
			fx: { sparks: (o) => cine.sparks(o), smoke: (o) => cine.smoke(o) },
		})
		loadGlb('flasks.glb').then((res) => vessels.load(res && res.scene))
		const troupe = new Troupe({
			parent: stageRig,
			lift: terrain.lift,
			fx: { sparks: (o) => cine.sparks(o), smoke: (o) => cine.smoke(o) },
			bodyOf: (uid) => villagers[seatOf(uid)],
		})
		/** 把某個座位換成指定角色。每個座位各自解析一份模型，骨架才不會共用 */
		function setHero(i, kind, gear) {
			const vEntry = villagers[i],
				ticket = ++vEntry.load
			vEntry.kind = kind
			vEntry.dresser?.retire()
			const making = makeHero(kind, gear, {
				load: loadGlb,
				vessels,
				climbing: () => climbing(vEntry.climb),
				itemHand: () => vEntry.itemHand || null,
				bearing: () => vEntry.bearing || 0,
			})
			vEntry.dresser = making.dresser
			making.ready.then((build) => {
				// 還沒載完又換了人：舊的作廢
				if (!build || ticket !== vEntry.load) return
				if (vEntry.body) {
					cine.dropHero(i)
					vEntry.belt.dispose()
					vEntry.group.remove(vEntry.body)
					mixers.splice(mixers.indexOf(vEntry.anim.mixer), 1)
					discard(vEntry.body)
				}
				Object.assign(vEntry, build())
				vEntry.group.add(vEntry.body)
				mixers.push(vEntry.anim.mixer)
				cine.addHero(i)
				// 載入期間裝備又變了的話，現在補上
				syncHeroes(S)
			})
		}
		/** 爬到這一刻，手腳該在世界的哪裡 */
		function climbing(c) {
			if (!c) return null
			const { ladder, at } = c,
				world = (p) => stageRig.localToWorld(new THREE.Vector3(p.x, p.y + 0.35, p.z)),
				ankle = (side) => {
					const p = ladder.ankle(at, side),
						d = p.out || 0
					return world({ x: p.x + ladder.out.x * d, y: p.y, z: p.z + ladder.out.z * d })
				},
				rail = world({ ...ladder.off(ladder.face(1)), y: 1 }).sub(
					world({ ...ladder.off(ladder.face(0)), y: 0 }),
				)
			// 面向梯子時，side 為正的那一邊在他的左手
			return {
				share: ladder.share(at),
				hold: ladder.hold(at),
				hands: [world(ladder.grip(at, 1)), world(ladder.grip(at, -1))],
				feet: [ankle(1), ankle(-1)],
				rail,
			}
		}
		function syncHeroes(s) {
			for (let i = 0; i < 4; i++) {
				const p = s && s.players[s.seatOrder[i]],
					kind = p && p.hero >= 0 ? p.hero : i
				const v = villagers[i]
				if (v.load === 0 || v.kind !== kind) setHero(i, kind, p?.gear)
				else
					void v.dresser.sync(p?.gear, {
						// 殘影照著身上的東西做，換裝前後要重做
						before: () => cine.dropHero(i),
						after: () => cine.addHero(i),
					})
			}
		}
		syncHeroes(S)

		// ── 真實雕塑 CC0 GLB 巨型霸王（已綁定骨架動畫・僅見上半身自深淵探出）──
		const rubble = new RubblePool({
			THREE,
			parent: stageRig,
			material: matterOf(view.stone?.rubble || 'gravel').mesh(),
			floorAt: (x, z) =>
				onFloor((S ? defOf(S) : def).floor, { x, z }) ? 0.35 + terrain.lift(x, z) : null,
			onLand: (at, size) =>
				cine.smoke({
					x: at.x,
					y: at.y,
					z: at.z,
					size: size * 3,
					color: 0x77706a,
					vy: 0.4,
					life: 600,
				}),
		})
		/** 守護：每個人腳邊長出施放者的東西 */
		const shores = new ShorePool({
			parent: stageRig,
			material: splitOf(view.stone?.floor)(attribute('color')),
		})
		pending.push(loadGlb('shores.glb').then((res) => res && shores.load(res.scene)))
		const stays = new Stays({
			shores,
			chips: (at, size, toward) => rubble.drop({ ...at, y: at.y + 0.05 }, size, 0.7, toward),
			dust: (at, k) =>
				cine.smoke({
					x: at.x,
					y: at.y + 0.1,
					z: at.z,
					vy: 0.3,
					size: 0.5 + 0.4 * k,
					color: 0x77706a,
					life: 500 + 300 * k,
				}),
		})
		/** 打在地上留下的裂痕；裂縫頭跑過去時揚起一線灰 */
		const scars = new Scars({
			onRun: (at) =>
				cine.smoke({
					x: at.x,
					y: at.y + 0.42,
					z: at.z,
					vy: 0.5,
					size: 0.34,
					color: 0x77706a,
					life: 420,
				}),
		})
		const stayAt = new THREE.Vector3()
		/** 每個座位站在哪、有沒有被守護；倒下、看不到的人不長 */
		function stayPeople() {
			const casting = director.perfs().filter((q) => q.card === 'guard' && !q.abort && !q.confirmed)
			return villagers.map((v, i) => {
				const hero = S?.players[S.seatOrder[i]],
					held =
						S?.status === 'playing' && hero && !v.downed
							? hero.statuses.find((x) => x.id === 'guarded')
							: null,
					giver = held ? seatOf(held.by ?? S.seatOrder[i]) : -1,
					from = villagers[Math.max(0, giver)],
					at = v.group.position
				return {
					post: {
						x: at.x,
						y: at.y,
						z: at.z,
						yaw: v.group.rotation.y,
						shown: v.group.visible,
						far: BossCine.smooth(
							5,
							11,
							v.group.getWorldPosition(stayAt).distanceTo(camera.position),
						),
					},
					by: held && {
						kind: kindOfSeat(Math.max(0, giver)),
						at: from.group.position,
						waiting: casting.some((q) => q.hero === giver),
					},
				}
			})
		}
		void stageAudio.enter({
			stageId: def.id,
			foeIds: [...def.foes.map(({ foe }) => foe.id), ...terrain.lurkers()],
			initialSignals: airOf(S, def),
		})
		const foes = def.foes.map(({ id, foe, at, shade, echo }) => {
			const look = lookOf(foe.id),
				worn = look.shadeOf(shade),
				hit = makeHitLight(),
				ember = makeEmber(look.heart),
				actor = new (actorFor(look))({
					THREE,
					id,
					echo,
					look,
					at,
					parent: stageRig,
					hit,
					ember,
					onStir(_id, stage) {
						// 最後一段由吸氣聲負責
						if (stage < 3 && !director.own())
							sfx.stir({ gain: 0.6 + 0.4 * stage, rate: 0.9 + 0.15 * stage })
					},
					lift: terrain.lift,
					under: terrain.under,
					carts: {
						at: (i) => terrain.pillars[i].group.position,
						trip: terrain.trip,
						roll: terrain.roll,
					},
					rubble,
					onImpact: (shock) => impacts.strike(new Shock(shock)),
					fx: {
						sparks: (o) => cine.sparks(o),
						smoke: (o) => cine.smoke(o),
						sound: (name) => sfx[name]?.(),
					},
					wires: terrain.wires,
					tell: terrain.tell,
					sight: { crowd: crowding, clear: (pos, to) => terrain.relief.clear(pos, to) },
				})
			loadCast(look.model).then((res) => {
				if (!res || !res.scene) return
				inkModel(res.scene, {
					...look.ink,
					rim: (look.ink.rim ?? 1) * (worn?.rim ?? 1),
					gain: (look.ink.gain ?? 1) * (worn?.gain ?? 1),
					hit,
					ember,
				})
				const m = frameHero(
					THREE,
					res.scene,
					{ keepOrigin: look.rooted },
					look.height * (worn?.size ?? 1),
				)
				if (worn) dressShade(res.scene, worn)
				if (look.walks)
					// 會擋鏡頭的敵人要能淡出；載入時就開，之後不重編著色器
					res.scene.traverse((o) => {
						if (o.isMesh)
							for (const q of [].concat(o.material)) {
								q.alphaHash = true
								actor.mats.push(q)
							}
					})
				actor.dress(m, attachAnimRig(res.scene, res.animations))
				if (look.eyes && actor === foes[0])
					boneEyes(res.scene, look.eyes, {
						shine: glower.shine,
						lids: makeLids(),
						near: [0.6, 1.4],
					})
			})
			const { buttress } = actor
			if (buttress)
				loadGlb(buttress.look.model).then((res) => {
					if (!res || !res.scene) return
					// 跟魔王一起燒，熱從手掌按的地方傳過來
					const heat = { ...ember, origin: makeEmber(buttress.look.heart).origin }
					const { look } = buttress
					const smolder = look.smolder && makeSmolder(look.smolder.color, look.heart)
					inkModel(res.scene, { ...look.ink, hit: makeHitLight(), ember: heat, smolder })
					buttress.dress(res.scene, smolder)
				})
			return actor
		})
		const ear = () => villagers[Math.max(0, seatOf(myUid))].home
		const rattle = new CameraRattle({ ear, strain: () => Math.max(...foes.map((a) => a.strain)) })
		/** 重的東西落地，鏡頭、地面、布景與聲音一起回應 */
		const impacts = new ImpactField([
			rattle,
			new GroundBurst({
				fx: { smoke: (o) => cine.smoke(o) },
				rubble,
				floorAt: rubble.env.floorAt,
			}),
			new SetTremor((e) => terrain.tell(e)),
			new Boom((o) => sfx.slam(o), ear),
		])
		/** 每個人腰上的繩，掉下去過才有 */
		const lines = []
		/** 機關的鏡頭要框住哪裡：砸下去的看落點，把敵人扯下來的看兩頭中間 */
		const reachOf = ({ at, hit }, prey) => {
			if (!prey) return { at: hit || at, r: hit?.r || 1.8 }
			const far = Math.hypot(prey.x - at.x, prey.z - at.z)
			return {
				at: { x: (at.x + prey.x) / 2, y: 2, z: (at.z + prey.z) / 2 },
				r: 2 + far * 0.4,
			}
		}
		/** 射出去、還沒收回來的鉤索 */
		let hooks = []
		/** 群眾輪流提著的那盞燈 */
		let lamp = null
		if (def.throng)
			loadGlb('mess.glb').then((res) => {
				const model = res && res.scene.getObjectByName('lamp')
				if (!model) return
				inkModel(model, { flat: 0.4, sat: 0.7, gain: 1.5, brush: 7, rim: 0.9 })
				lamp = new CarriedLamp({
					parent: stageRig,
					model,
					floorAt: (x, z) => 0.35 + terrain.lift(x, z),
				})
			})
		const actorOf = (id) => foes.find((a) => a.id === id) || foes[0]
		/** 鏡頭放在這裡有多擠：岩壁、巨像、石柱與站著的人 */
		function crowding(x, z) {
			let n = space().crowd({ x, z })
			for (const q of terrain.standing()) if (Math.hypot(q.x - x, q.z - z) < 1.9) n += 0.7
			for (const v of villagers)
				if (v.group.visible && Math.hypot(v.home.x - x, v.home.z - z) < 1) n += 0.4
			for (const a of foes)
				if (a.look.walks && a.sink < 0.5 && Math.hypot(a.at.x - x, a.at.z - z) < 2) n += 0.7
			return n
		}

		const shieldRing = new THREE.Group()
		shieldRing.position.set(0, 7.6, 0.8)
		// 岩甲＝石柱模型切出的岩片，貼身環繞；模型載入後才有
		function buildShieldRing() {
			const src = terrain.shards()
			if (!src.length || shieldRing.children.length) return
			const mat = src[0].material.clone()
			mat.emissive = new THREE.Color(0x2c86c4)
			mat.emissiveMap = null
			mat.emissiveIntensity = 0.16
			for (let i = 0; i < 8; i++) {
				const plate = new THREE.Mesh(src[i % src.length].geometry, mat),
					a = (i / 8) * Math.PI * 2
				plate.position.set(Math.cos(a) * 3.5, Math.sin(a * 2) * 1.1, Math.sin(a) * 2.3)
				plate.rotation.set(a, a * 2, 0)
				plate.scale.setScalar(0.72)
				shieldRing.add(plate)
			}
		}
		shieldRing.visible = false
		foes[0].group.add(shieldRing)

		const uiRig = new THREE.Group()
		uiScene.add(uiRig)

		const cine = BossCine.createStage(THREE, {
			scene,
			camera,
			stageRig,
			heroes: villagers,
			foes,
			overlay: post.uniforms,
			lift: terrain.lift,
			under: terrain.under,
			rattle,
			room: roomFrom,
			ladders,
			inclines,
			chain: gate.drag,
			vessels,
			itemKit: ItemKit.forLoader(loadGlb),
			waiting: (i) => todo[i].length > 0,
			own: () => director.own(),
			scars,
			chips: (at, size, toward) => rubble.drop({ ...at, y: at.y + 0.06 }, size, 0.5, toward, true),
			counter: () => director.counter(),
			mySeat: () => seatOf(myUid),
			reduced: reducedMotion,
		})

		/** 把血條釘在本人頭上。特寫時頭常在畫面外，就沿著邊緣停住；只留這個鏡頭裡用得到的 */
		const TAG_SHOW = 1700 // 特寫裡霸王扣血後，血條亮多久
		function pin(t, x, y) {
			t.el.style.transform =
				'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px) translate(-50%,-100%)'
		}
		function placeTags() {
			const on = !!S && S.status === 'playing',
				W = cv.clientWidth,
				H = cv.clientHeight,
				view = cine.shot ? 'shot' : cine.guard ? 'guard' : menuCam.leads ? 'menu' : 'field',
				now = nowMs(),
				crowd = []
			for (const id in tags) {
				const t = tags[id],
					foe = id.startsWith('foe-'),
					actor = foe ? actorOf(id.slice(4)) : null,
					v = foe ? null : villagers[S.seatOrder.indexOf(id)],
					hurt = t.at && now - t.at < TAG_SHOW
				let show = on && (foe ? actor.sink < 0.15 && actor.veil > 0.5 : v && v.group.visible)
				if (view === 'shot') show = show && foe && hurt
				else if (view === 'guard') show = show && id === myUid
				else if (view === 'menu') show = show && (foe ? actor.id === targetFoe().id : id === myUid)
				if (show) {
					if (foe) tmpV.copy(actor.tagAt())
					else tmpV.copy(v.group.position).setY(v.group.position.y + (v.downed ? 0.9 : 2.15))
					stageRig.localToWorld(tmpV).project(camera)
					show = tmpV.z < 1
				}
				t.el.classList.toggle('on', !!show)
				if (!show) continue
				t.el.classList.toggle('bare', view === 'shot')
				const half = !foe ? 34 : t.minor ? 50 : 70,
					x = clamp(((tmpV.x + 1) / 2) * W, half + 14, W - half - 14),
					y = clamp(((1 - tmpV.y) / 2) * H, foe ? 28 : 34, H - 70)
				// 魔王的名牌釘在上緣，其他人讓牠
				if (foe && !t.minor) pin(t, x, y)
				else crowd.push({ t, x, y, w: foe ? 104 : 62, h: foe ? 32 : 26 })
			}
			for (const a of spreadTags(crowd)) pin(a.t, a.x, a.y)
		}

		// ── 選招選單，見 ring.js ──
		let seenState = false,
			lastClose = '',
			lastSubject = null
		const watchCam = new WatchLayer(CAM_FOV),
			orbit = new Orbit(space().orbit),
			observeCam = new ObserveLayer(orbit),
			fieldCam = new FieldLayer(orbit),
			climbCam = new ClimbLayer(def.floor),
			menuCam = new MenuLayer(),
			cueCam = new CueLayer(),
			cams = new CameraDirector([
				watchCam,
				observeCam,
				fieldCam,
				climbCam,
				menuCam,
				new LeadLayer(),
				...cine.layers,
				new FarewellLayer(),
				cueCam,
			])
		/** 場地換成規則現在的樣子 */
		function settleLayout(s) {
			const now = groundKey(s)
			if (!now || now === seenLayout) return
			if (seenLayout && terrain.reshape) terrain.reshape(defOf(s))
			seenLayout = now
		}
		/** 場地剛換成哪一種；沒換是空的 */
		const changed = (s) => (groundKey(s) !== seenLayout ? changeOf(s) : '')
		/** 有東西快垮了：告訴場上的零件是誰在拉。剛開始的那一次回傳要看的鏡頭 */
		function tellLoom(s) {
			const now = s.looming?.layout ?? ''
			if (now === seenLoom) return ''
			seenLoom = now
			const by = s.looming?.by
			terrain.tell({ type: 'loom', layout: now, grip: now ? () => actorOf(by).coatAt() : null })
			return now && `loom-${now}`
		}
		let seenLayout = '',
			seenLoom = '',
			seenDevice = 0,
			seenSpent = null
		/** 哪些機關用過了：告訴場上的零件。搭人的那一趟由 ride 自己說；剛進房就直接就位 */
		function tellSpent(s) {
			const snap = !seenSpent || s.status === 'lobby'
			if (snap) scars.drop()
			for (const { id, wild } of defOf(s).powers || [])
				terrain.tell({ type: 'power', id, on: !s.still?.includes(id), wild, snap })
			const was = seenSpent ?? {}
			seenSpent = { ...s.spent }
			for (const spec of devicesIn(s)) {
				const { id } = spec,
					times = seenSpent[id] ?? 0
				if (!snap && times === (was[id] ?? 0)) continue
				terrain.tell({ type: 'spent', id, times, snap })
				const it = deviceOf(spec)
				if (it instanceof Carrier && (snap || !rodeBy(s.lastAction?.uid)))
					terrain.tell({ type: 'carrier', id, up: it.berth(times) !== it.at, snap })
			}
		}
		let lastItems = [],
			regain = false,
			wasInside = false,
			walls = null
		const tmpV = new THREE.Vector3(),
			ringAt = new THREE.Vector3(),
			starAt = new THREE.Vector3(),
			starSide = new THREE.Vector3()
		const ring = BossRing.create(THREE, {
			scene: uiScene,
			camera,
			maxAniso,
			sfx,
			prewarm: () => post.render(),
		})

		let ptrX = 0,
			ptrY = 0,
			ptrPx = 0,
			ptrPy = 0
		function locate(e) {
			const rect = stageEl.getBoundingClientRect(),
				k = stageEl.clientWidth / Math.max(1, rect.width)
			ptrPx = (e.clientX - rect.left) * k
			ptrPy = (e.clientY - rect.top) * k
			ptrX = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 2 - 1
			ptrY = 1 - ((e.clientY - rect.top) / Math.max(1, rect.height)) * 2
		}
		const onUi = (e) =>
			e.target.closest('button') ||
			e.target.closest('.ftk-action-bar') ||
			e.target.closest('.boss-defend-bar') ||
			e.target.closest('.boss-turnbar')
		// 環：點選、拖曳滾動、滾輪滾動
		let drag = null,
			wheelAcc = 0,
			wheelAt = 0
		stageEl.addEventListener('pointermove', (e) => {
			locate(e)
			inside = true
			overBar = !!onUi(e)
			if (turning && turning.id === e.pointerId) {
				const dx = e.clientX - turning.x,
					dy = e.clientY - turning.y
				if (!turning.moved && Math.hypot(dx, dy) < 5) return
				turning.moved = true
				turning.x = e.clientX
				turning.y = e.clientY
				orbit.turn(-dx * 0.005, dy * 0.004)
				stageEl.style.cursor = 'grabbing'
			} else if (drag && drag.id === e.pointerId) {
				const d = ptrPy - drag.y
				if (Math.abs(d) > 38) {
					drag.moved = true
					drag.y = ptrPy
					rollRing(d < 0 ? 1 : -1)
				}
			} else if (mode === 'menu')
				stageEl.style.cursor = ring.hoverAt(ptrPx, ptrPy) ? 'pointer' : 'default'
		})
		// ── 俯視走位：游標落在哪塊地上 ──
		const ray = new THREE.Raycaster(),
			rayAt = new THREE.Vector3(),
			rayTo = new THREE.Vector3(),
			levels = [...new Set([0, ...def.zones.map((q) => q.y || 0)])].sort((a, b) => b - a)
		/** 指著哪一個站在地上的敵人 */
		let pointed = null
		function pickFoe() {
			let best = null,
				low = 1e9
			for (const a of foes) {
				if (!a.look.walks || a.sink > 0.1) continue
				const x = a.at.x - rayAt.x,
					z = a.at.z - rayAt.z,
					k = (x * rayTo.x + z * rayTo.z) / (rayTo.x ** 2 + rayTo.z ** 2),
					y = rayAt.y + rayTo.y * k - a.group.position.y
				if (k < 0 || k > low || y < 0 || y > a.look.height + 0.2) continue
				if (Math.hypot(rayTo.x * k - x, rayTo.z * k - z) > a.look.height * 0.3) continue
				low = k
				best = a.id
			}
			return best && { foe: best }
		}
		/** 站在場外的巨人：拿一塊正對鏡頭的板子當他的身體，從哪個角度點都一樣大 */
		function pickGiant() {
			const f = S.foes[0]
			if (actorOf(f.id).look.walks || f.hp <= 0) return null
			const z0 = f.z + 1,
				nx = rayAt.x - f.x,
				nz = rayAt.z - z0,
				far = Math.hypot(nx, nz),
				k = -(nx * nx + nz * nz) / (rayTo.x * nx + rayTo.z * nz),
				y = rayAt.y + rayTo.y * k,
				side = ((rayAt.x + rayTo.x * k - f.x) * nz - (rayAt.z + rayTo.z * k - z0) * nx) / far
			return k > 0 && Math.abs(side) < 3 && y > -2 && y < 9 ? { foe: f.id } : null
		}
		/** 回傳地上的點；指著敵人回傳 { foe }；都不是回傳 null */
		function pick(nx, ny) {
			ray.setFromCamera(new THREE.Vector2(nx, ny), camera)
			stageRig.updateWorldMatrix(true, false)
			rayAt.copy(ray.ray.origin)
			rayTo.copy(ray.ray.origin).add(ray.ray.direction)
			stageRig.worldToLocal(rayAt)
			stageRig.worldToLocal(rayTo).sub(rayAt)
			const on = pickFoe()
			if (on) return on
			if (rayTo.y > -0.01) return null
			for (const y of levels) {
				const k = (0.35 + y - rayAt.y) / rayTo.y,
					q = { x: rayAt.x + rayTo.x * k, z: rayAt.z + rayTo.z * k }
				if (onFloor((S ? defOf(S) : def).floor, q) && terrain.lift(q.x, q.z) === y) return q
			}
			return pickGiant()
		}
		/** 放元素用：懸空處取橋面高度的落點；指著敵人回傳 { foe } */
		function pickPour(nx, ny) {
			const q = pick(nx, ny)
			if (q || rayTo.y > -0.01) return q
			const k = (0.35 - rayAt.y) / rayTo.y
			return { x: rayAt.x + rayTo.x * k, z: rayAt.z + rayTo.z * k }
		}
		/** 右鍵拖著轉視角 */
		let turning = null
		function stopTurning() {
			turning = null
			orbit.release()
			stageEl.style.cursor = 'default'
			aimKey = ''
		}
		function cancelPick() {
			if (pouring) takeElement(pouring)
			if (passing) {
				letGo()
				dropAim()
				renderTags()
			}
			closeMenu()
		}
		/** 看得到全場、玩家能自己轉的鏡頭 */
		const wide = () =>
			!!S && S.status === 'playing' && ['observe', 'field', 'climb'].includes(cams.lead)
		let aimKey = '',
			inside = false
		stageEl.addEventListener('pointerenter', () => (inside = true))
		/** 每幀：鏡頭到位後才算，畫面還在移動時不預覽 */
		function stepAim() {
			const on =
				inside && mode === 'field' && isMyTurnReady() && fieldCam.settled && !overBar && !turning
			if (!on) {
				const marked = hover && (hover.pour || hover.tread || hover.gust || hover.device)
				hover = null
				pointed = null
				aimKey = ''
				if (marked) renderTags()
			} else {
				const key = [ptrPx, ptrPy, passing, S.players[myUid].steps, S.actionSeq, orbit.key].join(
					'|',
				)
				if (key !== aimKey) {
					aimKey = key
					const q = pouring ? pickPour(ptrX, ptrY) : pick(ptrX, ptrY)
					if (pouring) aimPour(q)
					else if (passing && ITEMS[passing].force) aimGust(q)
					else {
						const shown = () => hover && (hover.tread || hover.device),
							was = shown(),
							to = q && q.foe ? null : q
						if (!aimDevice(to)) aimAt(to)
						if (was || shown()) renderTags()
					}
					pointed = (q && q.foe) || null
					if (pouring) stageEl.style.cursor = hover ? 'crosshair' : 'default'
					else
						stageEl.style.cursor =
							q && q.foe
								? canAct()
									? 'pointer'
									: 'default'
								: hover && hover.device
									? 'pointer'
									: hover && hover.plan
										? 'crosshair'
										: 'default'
				}
			}
			drawCursor(ptrPx, ptrPy, on)
		}
		let overBar = false
		stageEl.addEventListener('pointerleave', () => {
			inside = false
			ptrX = 0
			ptrY = 0
			ring.leave()
			stageEl.style.cursor = 'default'
		})
		stageEl.addEventListener('pointerdown', (e) => {
			if (onUi(e)) return
			if (qteActive) {
				e.preventDefault()
				triggerAttackQteInput()
				return
			}
			locate(e)
			if (e.button === 2) {
				if (wide()) {
					turning = { id: e.pointerId, x: e.clientX, y: e.clientY, moved: false }
					stageEl.setPointerCapture(e.pointerId)
				} else cancelPick()
				return
			}
			if (mode === 'field') {
				if (e.button || !isMyTurnReady() || !fieldCam.settled) return
				if (pouring) {
					pourAt(pickPour(ptrX, ptrY))
					return
				}
				if (passing) {
					giveAt(e.clientX, e.clientY)
					return
				}
				const q = pick(ptrX, ptrY)
				if (q && q.foe) openMenu(q.foe)
				else if (q && useDevice(q)) {
					/* 點到機關就操作，不走路 */
				} else if (q) {
					aimAt(q)
					if (hover && hover.plan) moveTo(hover)
					else sfx.focus(false)
				}
				return
			}
			if (!ring.over(ptrPx, ptrPy)) {
				const q = pick(ptrX, ptrY)
				if (q && q.foe) aimFoe(q.foe)
			}
			drag = ring.over(ptrPx, ptrPy) ? { id: e.pointerId, y: ptrPy, moved: false } : null
		})
		window.addEventListener('pointerup', (e) => {
			releaseAttack()
			if (turning && turning.id === e.pointerId) {
				// 沒拖動就是原來的「右鍵取消」
				if (!turning.moved) cancelPick()
				stopTurning()
				return
			}
			const d = drag
			drag = null
			if (!d || d.id !== e.pointerId || d.moved) return
			locate(e)
			const s = ring.hit(ptrPx, ptrPy)
			if (!s) return
			if (s.id) pickRing(s.id, true)
			else pickCat(s.cat)
			spDolly.vel += 0.4
		})
		window.addEventListener('pointercancel', () => {
			drag = null
			stopTurning()
			releaseAttack()
		})
		window.addEventListener('blur', () => {
			stopTurning()
			panKeys.clear()
			pushPan()
			releaseAttack()
		})
		// 長按時不可跳出選單、捲動或選字
		stageEl.addEventListener('contextmenu', (e) => {
			if (S && S.status === 'playing') e.preventDefault()
		})
		// 只在環上攔截，環外照常捲動頁面
		stageEl.addEventListener(
			'touchmove',
			(e) => {
				if ((drag || qteActive) && e.cancelable) e.preventDefault()
			},
			{ passive: false },
		)
		stageEl.addEventListener(
			'wheel',
			(e) => {
				const rect = stageEl.getBoundingClientRect()
				if (!ring.over(e.clientX - rect.left, e.clientY - rect.top)) {
					if (!wide() || onUi(e)) return
					e.preventDefault()
					orbit.zoom(Math.exp(clamp(e.deltaMode ? e.deltaY * 30 : e.deltaY, -120, 120) * 0.0014))
					return
				}
				e.preventDefault()
				const now = performance.now()
				if (now - wheelAt > 250) wheelAcc = 0
				wheelAt = now
				wheelAcc += e.deltaMode ? e.deltaY * 30 : e.deltaY
				if (Math.abs(wheelAcc) > 40) {
					rollRing(Math.sign(wheelAcc))
					wheelAcc = 0
				}
			},
			{ passive: false },
		)

		const spYaw = { pos: 0, vel: 0 },
			spPitch = { pos: 0, vel: 0 },
			spRoll = { pos: 0, vel: 0 },
			spDolly = { pos: 0, vel: 0 }
		function stepSpring(sp, dt) {
			sp.vel += (-68 * sp.pos - 10.5 * sp.vel) * dt
			sp.pos += sp.vel * dt
		}

		function resize() {
			const w = stageEl.clientWidth || 640,
				h = stageEl.clientHeight || 460
			// 特效與後期吃像素：內部解析度封頂在約 210 萬像素，再由瀏覽器放大
			renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(2.1e6 / (w * h))))
			renderer.setSize(w, h, false)
			camera.aspect = w / h
			camera.updateProjectionMatrix()
			ring.resize(w, h)
		}
		resize()
		const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(resize) : null
		if (ro) ro.observe(stageEl)
		else window.addEventListener('resize', resize)

		// 說明與出擊鈕貼在選中的扇區外側；窄螢幕改為底部橫條
		const panelEl = $('boss-ring-panel')
		let panelKey = ''
		function placePanel() {
			if (!panelEl) return
			const on = ring.open,
				m = ring.metrics
			let key = on ? (m.compact ? 'strip' : 'side') : S && S.status === 'lobby' ? 'off' : 'idle' // 大廳沒有出招可調，不擋選角與 AI 人數
			if (on && !m.compact) {
				const w = panelEl.offsetWidth || 220,
					h = panelEl.offsetHeight || 150,
					e = ring.edge
				key +=
					'|' +
					Math.round(clamp(e.dir > 0 ? e.x : e.x - w, 8, stageEl.clientWidth - w - 8)) +
					'|' +
					Math.round(clamp(e.y - h / 2, 70, stageEl.clientHeight - h - 8))
			}
			if (key === panelKey) return
			panelKey = key
			const a = key.split('|')
			panelEl.className = 'boss-ring-panel ' + a[0]
			panelEl.style.transform = a.length > 1 ? 'translate(' + a[1] + 'px,' + a[2] + 'px)' : ''
		}
		let rafId = 0,
			lastT = nowMs()
		/** 正在出手的是誰、會躍到哪裡；同一次出手只算一次 */
		let swing = null
		function attacker() {
			if (!S || !S.strike) return null
			const { seq, foe: id } = S.strike
			if (!swing || swing.seq !== seq)
				swing = { id, seq, land: leapOf(S), helped: helped({ foe: id, id: S.strike.id }) }
			return swing
		}
		/** 每個敵人現在站哪、朝哪、倒下了沒 */
		function foeViews(won) {
			const o = {}
			if (S)
				for (const real of S.foes) {
					const x = interlude.mask(real)
					o[x.id] = {
						absent: !!x.absent,
						spot: { x: x.x, z: x.z },
						y: x.y || 0,
						dazed: !!x.stunned,
						facing: S.status === 'playing' ? facingOf(S, x) : 0,
						stage: fuses.find((q) => q.id === x.id)?.stage || 0,
						// 分身照本尊的階段換樣子；晚一步換就等於招認誰是真的
						phase: trueSelf(S, x).stage,
						wear: wearOf(S, trueSelf(S, real)),
						watch: watchedBy(x),
						coats: S.status === 'playing' ? gripsOf(x) : [],
						move: x.move,
						path: x.path,
						steps: x.steps || 0,
						// 最後一擊的特寫演完才一起倒；其他的打到當下就倒
						down:
							won ||
							(x.hp <= 0 && (S.status === 'playing' ? seenHp(x) <= 0 : actorOf(x.id).sink > 0)),
					}
				}
			// 這一場沒來的：人數不夠時少幾個分身
			for (const a of foes) o[a.id] ??= { spot: { ...a.at }, facing: 0, absent: true }
			return o
		}
		/** 這個敵人盯著誰：預告的範圍跟著哪個人就是他，不然是最近的；每個人的畫面都一樣 */
		function watchedBy(x) {
			const up = S.seatOrder.filter((u) => !S.players[u].downed),
				named = (x.candidates || []).flat().find((s) => up.includes(s.uid)),
				far = (u) => Math.hypot(S.players[u].x - x.x, S.players[u].z - x.z),
				uid = named ? named.uid : up.reduce((a, b) => (a && far(a) <= far(b) ? a : b), null)
			if (!uid) return null
			const p = villagers[S.seatOrder.indexOf(uid)].group.position
			return { x: p.x, y: p.y + 1.5, z: p.z }
		}
		/** uid → 目前畫面上的位置 */
		function heroSpots() {
			const o = {}
			if (S) S.seatOrder.forEach((u, i) => (o[u] = villagers[i].home))
			return o
		}
		/** 從 at 往 dir（單位向量）最多能退多遠：不掉下去、不撞上石柱 */
		function roomFrom(at, dir) {
			const STEP = 0.1,
				y = terrain.lift(at.x, at.z),
				gap = (q, p) => Math.hypot(q.x - p.x, q.z - p.z)
			let free = 0
			for (let d = STEP; d <= 1.2; d += STEP) {
				const p = { x: at.x + dir.x * d, z: at.z + dir.z * d }
				if (!onFloor(defOf(S).floor, p) || terrain.lift(p.x, p.z) !== y) break
				if (terrain.standing().some((q) => gap(q, p) < 1.05 && gap(q, p) < gap(q, at))) break
				free = d
			}
			return free
		}
		/** 會擋到這個位置的石柱 */
		function postNear(p) {
			let best = null,
				low = 3.4
			for (const q of terrain.standing()) {
				const d = Math.hypot(q.x - p.x, q.z - p.z)
				if (d < low) {
					low = d
					best = { x: q.x, z: q.z }
				}
			}
			return best
		}
		/** 還輪到自己（含自己正在走位） */
		function isPlanning() {
			const me = getMe()
			return (
				S.phase === 'player_turn' &&
				!!me &&
				!me.downed &&
				!S.actedUids.includes(myUid) &&
				!director.counter() &&
				!director.own() &&
				!qteActive &&
				!defSession
			)
		}
		const chargeEl = $('boss-charge-fill')
		const qteWrapEl = $('boss-qte-wrap'),
			qteRingEl = $('boss-qte-ring')
		function frame() {
			rafId = requestAnimationFrame(frame)
			if (manualNow === null) {
				step(performance.now())
				draw()
			}
		}
		function step(now) {
			const realDt = Math.min(100, Math.max(0, now - lastT))
			lastT = now
			// 進攻 QTE 期間衝刺跟著真實時間走，光環縮到底的瞬間就是揮擊接觸點
			if (qteActive) tickAttack(now)
			playTodo()
			director.step(realDt)
			pollDefenseGate()
			reportPace()
			stepMenace(realDt)
			if (
				resultHold &&
				now >= resultHold.until &&
				!director.busy() &&
				!moving() &&
				(S.winner !== 'village' || (cine.sunk() && lingered(realDt)))
			)
				releaseResult()
			// rdt：判定回饋與選招選單；dt／t：會被頓幀與慢動作影響的畫面時間
			const rdt = Math.min(0.05, realDt / 1000),
				dt = Math.min(0.05, director.clock.dVis / 1000)
			const t = director.clock.vis / 1000,
				reduced = reducedMotion()

			const isRaged = !!(S && S.foes.some((x) => x.raged && x.hp > 0))

			// ── 33 號遠征隊式：進攻 QTE 收縮光環 ──
			if (qteActive) {
				drawQte(now)
			}

			if (music) music.setMood(moodNow())

			// ── 33 號遠征隊式：霸王連擊前搖與格擋／閃避紅圈（只看真實時間；揮擊姿勢與斬波由 cine 依同一個 lead 推算）──
			if (defSession && !defSession.sent) {
				keepTime(defSession, now, defSession)
				const el = now - defSession.startedAt
				const ds = defSession
				evalDefense(el)
				if (ds.coach) lightKey(ds.coach, el, ds)
				for (let i = 0; i < ds.all.length; i++) {
					const lead = ds.all[i] - el
					if (lead <= 560 && !ds.warned[i]) {
						ds.warned[i] = true
						sfx.windup()
						foeSounds.release(ds.pat, i)
						if (ds.pat.heavy[i]) {
							sfx.omen()
							cine.onHeavy(ds.pat.foe)
						}
					}
					if (lead <= BossCine.T.GLEAM_LEAD && !ds.gleamed[i]) {
						ds.gleamed[i] = true
						sfx.gleam()
						cine.onGleam(i, ds.pat.foe)
					}
					if (lead <= 0 && !ds.landed[i]) {
						ds.landed[i] = true
						for (const b of ds.covers) if (b.at === i) terrain.breakPillar(b.prop)
						if (!i && ds.land?.prop >= 0) terrain.breakPillar(ds.land.prop)
						cine.onLand(ds.pat.shapes, foeById(S, ds.pat.foe), heroSpots())
						if (i >= ds.all.length - ds.reach) cine.onSweep(foeById(S, ds.pat.foe))
						const heard = foeSounds.land(ds.pat, i, i >= ds.skip)
						if (i < ds.skip) {
							if (!heard) sfx.slam()
							spPitch.vel += 0.25
						}
					}
				}
				// 假動作也有抬手聲，但沒有刀光
				if (ds.pat.feintAt && !ds.feinted && el >= ds.pat.feintAt - BOSS_FEINT_LEAD_MS) {
					ds.feinted = true
					sfx.windup()
					foeSounds.release(ds.pat, ds.warned.indexOf(false))
				}
				const activeIdx = ds.results.findIndex(
					(r, i) => r === null && ds.hits[i] - el <= RING_LEAD_MS,
				)
				if (activeIdx >= 0) {
					const ratio = clamp(0.44 + ((ds.hits[activeIdx] - el) / RING_LEAD_MS) * 0.62, 0.34, 1.1)
					if (qteWrapEl)
						qteWrapEl.className = 'boss-qte-wrap boss show' + (ds.heavy[activeIdx] ? ' heavy' : '')
					if (qteRingEl) qteRingEl.style.transform = 'scale(' + ratio.toFixed(3) + ')'
				} else if (qteWrapEl) qteWrapEl.className = 'boss-qte-wrap boss'
				const dodgeBtn = $('boss-btn-dodge')
				if (dodgeBtn)
					dodgeBtn.classList.toggle(
						'off',
						(activeIdx >= 0 && ds.heavy[activeIdx]) || !!(ds.coach && !ds.coach.knows('dodge')),
					)
				if (btnParry)
					btnParry.classList.toggle(
						'off',
						(ds.fooled >= 0 && ds.results[ds.fooled] === null) ||
							!!(ds.coach && !ds.coach.knows('parry')),
					)
				if (el >= ds.all[ds.all.length - 1] + 420) finishBossDefense()
			} else if (!qteActive && qteWrapEl && qteWrapEl.classList.contains('show')) {
				qteWrapEl.className = 'boss-qte-wrap'
			}
			if (resolving && resolveAct) {
				const el = (director.clock.vis - resolveStart) / 1000
				// 隊友的多段招式：結果字樣等最後一下打到才出現（自己的結果本來就在最後一拍之後才回來）
				const lag =
					director.enabled && resolveAct.uid !== myUid
						? BossCine.lastBeat({
								hero: kindOfSeat(seatOf(resolveAct.uid)),
								card: resolveAct.roll.card,
							}) / 1000
						: 0
				if (el >= 0.3 + lag && !resolveShown) {
					resolveShown = true
					const who = S.players[resolveAct.uid],
						card = resolveAct.card
					if (resolveAct.damage > 0)
						flashQuality(
							(resolveAct.shieldBroken ? '破盾 -' : '-') + resolveAct.damage,
							'boss-q-perfect',
						)
					else
						flashQuality(
							card === 'rescue'
								? '救起'
								: actOf(who ? who.hero : 0, card, stage3d?.handling(seatOf(resolveAct.uid))).name,
							'boss-q-good',
						)
				}
				if (el >= 1.15 + lag) {
					resolving = false
					resolveAct = null
				}
			}

			const seatCount = S ? Math.max(1, S.seatOrder.length) : 2
			for (let i = 0; i < villagers.length; i++) villagers[i].group.visible = i < seatCount
			const mine = villagers[Math.max(0, seatOf(myUid))]

			const ds = defSession && !defSession.sent ? defSession : null,
				won = !!(
					S &&
					S.status === 'finished' &&
					S.winner === 'village' &&
					director.settled() &&
					!acting()
				)
			cine.update({
				dDir: director.clock.dDir,
				dVis: director.clock.dVis,
				realDt,
				director,
				reduced,
				def: ds
					? {
							id: ds.pat.id,
							foe: ds.pat.foe,
							land: ds.land,
							aim: ds.face,
							to: ds.to,
							shapes: ds.pat.shapes,
							rolled: ds.pat.rolled,
							hits: ds.all,
							feintAt: ds.pat.feintAt,
							heavy: ds.pat.heavy,
							results: ds.all.map((_, i) => (i < ds.skip ? 'pass' : ds.results[i - ds.skip])),
							at: ds.all.map((_, i) => (i < ds.skip ? 0 : ds.leads[i - ds.skip])),
						}
					: null,
				foes: foeViews(won),
				gaze:
					S && S.status === 'playing'
						? S.strike && S.phase === 'boss_turn'
							? S.strike.foe
							: mode === 'menu'
								? targetFoe().id
								: null
						: null,
				attacker: attacker(),
				defElapsed: ds ? now - ds.startedAt : 0,
				defending: !!(
					S &&
					S.status === 'playing' &&
					S.phase === 'boss_turn' &&
					myPending() &&
					!director.busy() &&
					// 切鏡的那一刻才進格擋鏡頭；上一個敵人剛揮完就留在裡面等下一個
					(cutIn.on ? cutIn.cut(nowMs()) : !awaited() || cine.guard)
				),
				narrow: camera.aspect < 1.05,
				menuOpen: choosing(),
				menace: menace.level,
				edge: edge * (reducedMotion() ? 1 : 0.65 + 0.6 * thump),
				postNear,
				stance(i) {
					if (!S || S.status !== 'playing') return null
					const uid = S.seatOrder[i]
					if (S.phase !== 'player_turn' || S.actedUids.includes(uid)) return 'defend'
					return uid === myUid &&
						mode === 'menu' &&
						ringSel() !== 'topple' &&
						ringSel() !== 'rescue'
						? ringSel()
						: 'steady'
				},
				won,
			})
			stepCurtain()
			if (S && interlude.shifted && !director.pendingImpact() && !qteActive && !spilling()) {
				terrain.sync(S, false)
				troupe.sync(S.status === 'playing' ? S.decoys : [])
			}
			troupe.step(director.clock.dVis)
			const fighting = !!(S && S.status === 'playing'),
				/** 主角：提燈的，沒有就是第一個 */
				chief = S && (bearerOf(S) || S.foes[0]),
				// 換幕時敵人還沒準備好，什麼都先不預告
				open = fighting && !interlude.on,
				told = open && !defSession && defended !== swingKey() ? chief.candidates : null,
				waiting = (x) =>
					x.hp > 0 &&
					x.candidates &&
					!S.swung.some((q) => q.foe === x.id) &&
					!(S.strike && S.strike.foe === x.id),
				burntOf = (x) => fuses.find((q) => q.id === x.id)?.k || 0,
				rest = open ? S.foes.filter((x) => x !== chief && !x.echo && waiting(x)) : [],
				// 還分不出真假的分身：和本尊畫得一模一樣
				ghosts =
					(told || defSession) && open
						? S.foes
								.filter((x) => x.echo && x.hp > 0 && x.candidates && !discerns(S, x))
								.map((x) => ({
									id: x.id,
									x: x.x,
									z: x.z,
									a: x.candidates[defSession ? S.strike?.pick || 0 : 0],
									b: defSession ? null : x.candidates[1],
								}))
						: []
			impacts.step(realDt)
			rubble.step(director.clock.dVis / 1000, !!(cine.shot || cine.guard))
			stays.step(director.clock.dVis / 1000, stayPeople())
			scars.step(director.clock.dVis)
			villagers.forEach((v, i) => {
				const act = director.perfs().find((q) => q.hero === i && !q.abort)
				// 演別的招、爬梯、倒下時姿勢歸那邊管；守護落劍之後就把重量壓上去
				const braced = act?.card === 'guard' && act.impactT !== null
				v.bearing = (act && !braced) || v.climb || v.downed ? 0 : stays.bearing(i)
				v.cloth?.hush?.(act?.card === 'guard' && act.impactT === null ? 0.75 : 0)
			})
			glower.step(realDt, {
				stage: fighting ? foes[0].feeling.stage : 0,
				late: !!S && chief.stage > 0,
				over: !!S && chief.hp <= 0,
			})
			terrain.update({
				dv: director.clock.dVis,
				close: !!(cine.shot || cine.guard),
				move: fighting ? defSession?.pat.id || chief.move : null,
				a: defSession ? defSession.pat.shapes : told && told[0],
				b: told && told[1],
				later: told && chief.agenda ? chief.agenda.slice(2).flatMap((e) => e.shapes) : null,
				burn: fighting ? burntOf(chief) : 0,
				ghosts,
				// 提著走的那盞照畫面上的位置，不是規則說的終點
				lights: S
					? roomLights(S).map((l) => (l.id === CARRIED && lamp ? { ...l, ...lamp.spot } : l))
					: [],
				at: (defSession && foeById(S, S.strike?.foe)) || chief,
				rivals: rest.map((x) => ({
					id: x.id,
					x: x.x,
					z: x.z,
					a: x.candidates[0],
					b: x.candidates[1],
					burn: burntOf(x),
					odds: oddsOfFirst(S, x),
				})),
				odds: told ? oddsOfFirst(S, chief) : 0.5,
				hot: !!defSession,
				menace: menace.of[chief?.id] || 0,
				restless: Math.max(
					0,
					...(S
						? S.foes.filter((x) => x !== chief).map((x) => (x.echo ? 0 : menace.of[x.id] || 0))
						: []),
				),
				heroes: heroSpots(),
				plan: hover && hover.plan ? { from: S.players[myUid], path: hover.plan.path } : null,
				gust: cartAhead() || windAhead(),
				me: fighting && fieldCam.leads && !mine.walk ? mine.home : null,
				goal:
					fighting && fieldCam.leads && S.phase === 'player_turn' && S.lesson
						? S.lesson.goal
						: null,
			})
			ground.update(director.clock.dVis, !!(cine.shot || cine.guard || menuCam.leads), boundNow())
			// 等著出手的敵人身上的節拍；換幕與出招時停下來
			foeSounds.step(
				rdt * 1000,
				told && !cine.shot && !cine.guard
					? S.foes.filter(waiting).map((x) => ({ foe: x.id, stage: x.stage, burn: burntOf(x) }))
					: [],
			)
			tallies.step(
				director.clock.dVis,
				told && !cine.shot && !cine.guard && chief.agenda ? chief : null,
				fighting ? burntOf(chief) : 0,
				S ? S.props : [],
				Math.max(...(S ? defOf(S) : def).floor.map((r) => r.z1)) - APRON,
			)
			const spot = (hover && hover.pour) || shoveAim(),
				// 示範時手上拿著元素，就讓該丟的對象自己亮
				show = spot ? spot.foe : pouring && S.lesson ? chief.id : null
			ground.preview(spot, BLAST_REACH)
			for (const a of foes)
				a.aimed = a.id === show ? ELEMENT_COLOR[spot ? spot.element : pouring] : null
			for (const v of villagers) if (v.anim) v.anim.blend(rdt)
			for (const a of foes) if (a.anim) a.anim.blend(rdt)
			for (const v of [...villagers, ...foes]) if (v.pose) v.pose.restore()
			for (let mi = 0; mi < mixers.length; mi++) mixers[mi].update(dt)
			for (const v of villagers)
				if (v.pose && v.group.visible)
					v.pose.step({
						dt: director.clock.dVis / 1000,
						captured: v.anim ? v.anim.share(BossCine.CAPTURED) : 0,
						aim: v.aim,
						floorY: v.group.parent.position.y + 0.35 + v.home.y,
					})
			for (const a of foes)
				if (a.pose && a.group.visible)
					a.pose.step({
						dt: director.clock.dVis / 1000,
						floorY: a.group.parent.position.y + 0.35 + terrain.lift(a.at.x, a.at.z),
					})
			// 手臂擺好了才掛燈，不然燈會跟著還沒舉起來的手
			lamp?.step(
				(S?.relay &&
					S.status === 'playing' &&
					!interlude.hides(S.relay.bearer) &&
					foes.find((a) => a.id === S.relay.bearer)) ||
					null,
				(a) => a.sink > 0.05,
				director.clock.dVis / 1000,
			)
			if (lamp) gate.carry(lamp.flameAt(), lamp.level)
			villagers.forEach((v, i) => {
				if (v.belt) v.belt.set(carriedBy(i, v.kind))
			})
			cine.carry(director.clock.dVis)
			hooks = hooks.filter((h) => h.step(director.clock.dVis))
			villagers.forEach(
				(v, i) => v.worn && v.worn.step(director.clock.dVis, cine.beatOf(i, director.perfs())),
			)
			openWaitingMenu()
			if (S)
				S.seatOrder.forEach((u, i) => {
					const v = villagers[i],
						worn = S.status === 'playing' ? gripsOf(S.players[u]) : []
					if (!worn.length || !v.group.visible) return
					v.coats ||= new CoatLayer({
						sparks: (o) => cine.sparks(o),
						smoke: (o) => cine.smoke(o),
					})
					const { x, z } = v.group.position
					v.coats.step(director.clock.dVis, worn, { x, y: 1.1, z, w: 0.6, h: 1.2 })
				})
			if (S)
				for (const [u, edge] of embers) {
					const i = S.seatOrder.indexOf(u),
						// 沾一次的火隨箭出去；塗在兵器上的一直都在
						shot =
							hasStatus(S.players[u] || { statuses: [] }, 'kindled') &&
							director.perfs().some((p) => p.hero === i && p.impactT !== null)
					if (i >= 0 && !shot) cine.brand(i, director.clock.dVis, edge)
				}
			gate.flicker(t, (isRaged ? 0.9 : 0) + Math.abs(cine.rear || 0) + menace.level * 0.8)
			shieldRing.visible = !!(S && S.foes[0].shieldActive)
			if (shieldRing.visible)
				shieldRing.children.forEach((m, i) => {
					const a = t * 0.8 + (i / 8) * Math.PI * 2
					m.position.set(Math.cos(a) * 3.5, Math.sin(a * 2 + i) * 1.0, Math.sin(a) * 2.3)
					m.rotation.y = -a
				})

			// 強化 pseudo-3d-camera-craft 錨點軌道呼吸與雙向反向視差
			stepSpring(spYaw, dt)
			stepSpring(spPitch, dt)
			stepSpring(spRoll, dt)
			stepSpring(spDolly, dt)
			const sway = reduced ? 0 : cine.sway * (1 - menuCam.w * 0.7) * (1 - fieldCam.w)
			const oYaw = sway * (Math.sin(t * 0.78) * 0.04 + Math.sin(t * 0.34) * 0.02 + spYaw.pos)
			const oPitch = sway * (Math.cos(t * 0.62) * 0.02 + spPitch.pos)
			const oRoll = sway * (Math.sin(t * 0.49 + 0.7) * 0.009 + spRoll.pos)
			stageRig.rotation.set(oPitch, oYaw, oRoll)
			gate.root.position.set(-oYaw * 2.0, oPitch * 1.0, 0)
			// 輪到自己時升上去俯視；點數剛好用完也等人走到定位才落下
			const mv = villagers[Math.max(0, seatOf(myUid))],
				walk = mv?.walk
			const field =
				(fighting &&
					!defSession &&
					((isPlanning() && mode === 'field') || !!(walk && fieldCam.w))) ||
				// 有人要揮我：俯視停在原地等切鏡，不先降下來
				(fighting && !!fieldCam.w && !defSession && awaited() && !director.busy()) ||
				// 致命的那一炸：留在俯視看完
				(!!resultHold && fieldCam.w > 0 && nowMs() < resultHold.until && director.settled())
			orbit.step(rdt, reduced)
			const swinger = cutIn.on && S && S.strike && foeById(S, S.strike.foe)
			cine.camera(
				cams.step({
					dt,
					rdt,
					reduced,
					fighting,
					field,
					ladder: (field && walk && walk.ladderWithin(1.6)) || null,
					hero: mv ? mv.home : { x: 0, z: 0 },
					// 規則說牠要飛多高，不看飛到哪了：鏡頭跟牠一起到
					// 飛在天上的，或大到站著也高過鏡頭的
					aloft: Math.max(0, ...foes.map((a) => (a.sink < 0.5 && a.veil > 0 ? a.towers : 0))),
					lead: swinger ? cutIn.lead(nowMs()) : 0,
					leadTo: swinger ? { x: swinger.x, y: 2, z: swinger.z } : null,
					camX: cine.camX,
					push: spDolly.pos,
					mouse: { x: ptrX, y: ptrY },
					// 選招時不跟滑鼠，選項才不會在游標下移動
					lean: reduced ? 0 : cine.sway * (1 - menuCam.w) * (1 - fieldCam.w),
					sway: cine.sway,
					cut: cine.cut,
					aspect: camera.aspect,
					lift: stageRig.position.y,
					now: nowMs(),
					fallen:
						won && lingerOf()
							? {
									...actorOf(S.foes[0].id).mourned(),
									blocks: [
										...villagers.map((v) => v.home),
										...S.props.filter((c) => c.standing),
										// 一起倒下的也會擋在前面，身子越長離得越遠
										...foes
											.filter((a) => a.look.walks && a.id !== S.foes[0].id)
											.map((a) => ({ ...a.at, r: a.look.gap + 0.6 })),
									],
								}
							: null,
					menu: {
						open: ring.open,
						home: mv && mv.home,
						foe: ring.open ? targetFoe().id : null,
						frameFor: (home) => actorOf(targetFoe().id).frameFor(home),
					},
				}),
			)
			stepAim()
			placeTags()
			// 特寫或選招時，擋在鏡頭與主角之間的隊友淡出；切鏡當下直接換，不留殘影
			const close = cine.shot || (cine.guard ? 'guard' : menuCam.leads ? 'menu' : ''),
				star = villagers[cine.shot ? cine.star : Math.max(0, seatOf(myUid))]
			tmpV.copy(camera.position)
			stageRig.worldToLocal(tmpV)
			// 這個鏡頭裡的對手：擋在他前面的東西也要讓開
			const foe = actorOf(cine.shot || cine.guard ? cine.foe : ring.open ? targetFoe().id : null),
				head = foe.look.walks ? foe.at : BossCine.HEAD,
				aim = star && foe.ahead(star.home)
			const cutNow =
				(close !== lastClose && !!(cine.shot || cine.guard)) || cueCam.subject !== lastSubject
			const onStage = director.perfs()
			for (const v of villagers) {
				const block =
					close &&
					star &&
					v !== star &&
					((cine.shot && (!cine.party || onStage.some((p) => villagers[p.hero] === v))) ||
						(!cine.party && Math.abs(v.home.x - star.home.x) < 1.4) ||
						BossCine.segDist(tmpV, star.group.position, v.group.position) < 0.7 ||
						Math.hypot(tmpV.x - v.group.position.x, tmpV.z - v.group.position.z) < 1.5 ||
						(close !== 'guard' &&
							!cine.shot &&
							BossCine.segDist(tmpV, head, v.group.position) < 1.1) ||
						(close === 'guard' &&
							(BossCine.segDist(tmpV, head, v.group.position) < 1.1 ||
								BossCine.segDist(tmpV, aim, v.group.position) < 1)))
				const to = block ? 0 : 1
				v.seen = cutNow ? to : v.seen + (to - v.seen) * (1 - Math.exp(-rdt * 12))
				if (Math.abs(v.seen - to) < 0.01) v.seen = to
				const shown = v.seen * (v.ghosted === undefined ? 1 : v.ghosted)
				for (const m of v.mats) m.opacity = shown
				v.dresser?.fade(shown)
				if (v.belt) v.belt.fade(shown)
			}
			for (const a of foes) {
				if (!a.look.walks) continue
				const g = a.group.position,
					block =
						close &&
						star &&
						a !== foe &&
						(BossCine.segDist(tmpV, star.group.position, g) < 1.35 ||
							BossCine.segDist(tmpV, head, g) < 1.35 ||
							// 演招時英雄會衝到他旁邊，別讓他跟人疊在一起
							(cine.shot &&
								Math.hypot(star.group.position.x - g.x, star.group.position.z - g.z) < 1.5) ||
							Math.hypot(tmpV.x - g.x, tmpV.z - g.z) < 1.8),
					to = block ? 0 : 1
				a.seen = cutNow ? to : a.seen + (to - a.seen) * (1 - Math.exp(-rdt * 12))
				for (const m of a.mats) m.opacity = a.seen * a.veil
			}
			// 石柱、斷牆、上空鎖鏈、右側岩塊：淡出只在 Clearance 決定
			const held = director.perfs().find((p) => p.style === 'shove' && p.post?.rolled)?.post.i
			if (walls) {
				// 看鏡頭真正在哪與正要去哪，不看現在算誰的：滑進選單、從特寫滑回來的途中也不能擋
				const inside = [menuCam, ...cine.layers].some((x) => x.w === 1),
					to = fieldCam.w ? fieldCam : observeCam
				// 打贏後鏡頭停在倒下的那一個身上
				const gone = won && lingerOf() ? actorOf(S.foes[0].id) : null
				// 爬梯時只要看得到自己：正在爬的屋子不可以消失
				const up = climbCam.w > 0.02
				const chest = (q) => ({ x: q.x, y: stageRig.position.y + q.y + 1.3, z: q.z })
				clearance.attachWalls(walls)
				clearance.step({
					cam: tmpV,
					camY: camera.position.y,
					close,
					star,
					held,
					cutNow,
					dt: rdt,
					eyes: up ? [camera.position] : [camera.position, to.at.pos],
					hero: { x: mine.home.x, y: stageRig.position.y + mine.home.y + 1.3, z: mine.home.z },
					focus:
						close || gone
							? { eyes: [camera.position], hero: chest((gone || star || mine).group.position) }
							: null,
					// 特寫只管正在出手的那一個；選單裡只管自己
					foes: (close ? [foe] : inside || up ? [] : foes)
						.filter((a) => a.look.walks)
						// 平常露出上半身就看得到他，不必把整間屋子收掉；正在出手的要看得到整個人
						.flatMap((a) =>
							(close ? [0.5, 0.15] : [0.85]).map((k) => ({
								...chest(a.group.position),
								y: stageRig.position.y + a.group.position.y + a.look.height * k,
							})),
						),
					overview: fighting && !inside,
					// 剛離開特寫時岩壁還在鏡頭背後，這時收掉看不出來
					cutWalls: cutNow || (wasInside && !inside),
					side: { shot: cine.shot, path: cine.path, close, starX: star && star.home.x },
					head,
					foeWalks: foe.look.walks,
					aim,
					path: cine.path,
					observe: cams.lead === 'observe',
					mineY: mine.home.y,
					mine: mine.group.position,
					subject: cueCam.subject,
				})
				wasInside = inside
			} else
				clearance.step({
					cam: tmpV,
					camY: camera.position.y,
					close,
					star,
					held,
					cutNow,
					dt: rdt,
					side: { shot: cine.shot, path: cine.path, close, starX: star && star.home.x },
					head,
					foeWalks: foe.look.walks,
					aim,
					path: cine.path,
					observe: cams.lead === 'observe',
					mineY: mine.home.y,
					mine: mine.group.position,
					subject: cueCam.subject,
				})
			// 補光放在主角與鏡頭之間偏上、偏側
			const sl = gate.lights.star
			const lit = villagers[cine.shot || cine.guard ? cine.star : Math.max(0, seatOf(myUid))]
			lit.group.getWorldPosition(starAt)
			starAt.y += 1.5
			tmpV.copy(camera.position).sub(starAt).setLength(2.3)
			starSide.set(0, 1, 0).cross(tmpV).setLength(1.5)
			// 躲開石柱那一側，石柱才不會搶亮
			const block = postNear(lit.home)
			if (block && starSide.x * (block.x - starAt.x) > 0) starSide.negate()
			sl.position.copy(starAt).add(tmpV).add(starSide)
			sl.position.y += 1.1
			sl.intensity += ((close ? 12 : 4) - sl.intensity) * (1 - Math.exp(-rdt * 9))
			// 演出完回到全場：自己的角色出框才把平移收回來，不轉向。玩家一動手就交還給他
			if (cine.shot || cine.guard) regain = true
			else if (turning || panKeys.size) regain = false
			else if (regain && fighting && !close) {
				tmpV.set(mine.home.x, stageRig.position.y + mine.home.y + 1, mine.home.z).project(camera)
				if (Math.max(Math.abs(tmpV.x), Math.abs(tmpV.y)) > 0.85) orbit.regain(rdt)
				else if (cams.of('guard').w < 0.02) regain = false
			}
			lastClose = close
			lastSubject = cueCam.subject
			const planning = mode === 'menu' && isMyTurnReady(),
				items = planning ? ringItems() : lastItems
			if (items.length) lastItems = items
			ringAt.set(mine.home.x, stageRig.position.y + mine.home.y + 0.35 + 1.0, mine.home.z)
			ring.update(nowMs(), rdt, {
				reduced,
				items: lastItems,
				at: ringAt,
				dir: menuCam.dir,
				kind: myKind(),
				color: HEROES[myKind()].color,
				cast: qteActive,
				sel: ringSel(),
				show: planning,
				fuse: mostUrgent(fuses),
			})
			placePanel()

			document.body.classList.toggle('boss-playing', !!S && S.status === 'playing')
			if (S && S.status === 'playing') renderActionBar()
		}
		function draw() {
			uiRig.position.copy(camera.position)
			uiRig.quaternion.copy(camera.quaternion)
			post.uniforms.uAspect.value = camera.aspect
			post.render()
		}

		// 模型到齊、著色器都編過一次才開演：等待留在載入畫面，不留到第一次出招
		await Promise.all([...pending, skinsReady()])
		grainwise(scene)
		await gate.ready
		scene.updateMatrixWorld(true)
		const samples = []
		for (let x = -8; x <= 8; x += 1.5)
			for (let z = -5; z <= 11; z += 1.5)
				if (onFloor(def.floor, { x, z }))
					samples.push({ x, y: stageRig.position.y + 0.4 + terrain.lift(x, z), z })
		walls = new NearWalls(THREE, scene, [...gate.near, ...terrain.near], samples)
		step(performance.now())
		cine.warm([stageRig, uiRig], () => {
			draw()
			// 石柱半透明時不寫深度，是另一條管線
			terrain.pillars.forEach((_, i) => terrain.seePillar(i, 0.06))
			draw()
			terrain.pillars.forEach((_, i) => terrain.seePillar(i, 1))
		})
		await renderer.backend.device?.queue.onSubmittedWorkDone()
		lastT = nowMs()
		rafId = requestAnimationFrame(frame)
		return {
			renderer,
			post,
			gate,
			scene,
			/** 這位英雄手上的武器用哪一種拿法 */
			handling: (seat) => villagers[seat]?.dresser?.handling() ?? null,
			onState(s, instant) {
				syncHeroes(s)
				cine.setHomes(goals(), instant)
				if (instant) terrain.sync(s, true)
				const def = defOf(s)
				terrain.tell({ type: 'wind', now: s.gust || null, gale: def.gale })
				if (def.events)
					terrain.tell({ type: 'events', log: s.status === 'playing' ? s.events : null })
				if (def.traps) terrain.tell({ type: 'traps', waits: trapWaits(s) })
				stageAudio.setSignal(airOf(s, def))
				const cue = !interlude.on && view.cues?.[tellLoom(s) || changed(s)]
				if (interlude.shifted) settleLayout(s)
				if (cue)
					cueCam.play(
						new ChangeCue({ r: 2.4, ...cue, kind: 'reshape' }),
						{ reduced: reducedMotion(), view: cams.view, operator: true },
						nowMs(),
					)
				tellSpent(s)
				if (s.lastAction?.card === 'device' && s.lastAction.seq !== seenDevice) {
					seenDevice = s.lastAction.seq
					const spec = devicesIn(s).find((d) => d.id === s.lastAction.device)
					if (spec?.kind === 'harpoon')
						hooks.push(
							new HookShot({
								line: new Lifeline(stageRig, plank, 0.05),
								from: { ...spec.at, y: 1.25 + terrain.lift(spec.at.x, spec.at.z) },
								prey: () => actorOf(s.lastAction.foe).coatAt(),
								onBite: (at) => {
									sfx.taut()
									impacts.strike(new Shock({ at, power: 0.8, kind: 'blow' }))
								},
							}),
						)
					const prey = spec?.kind === 'harpoon' && foeById(s, s.lastAction.foe)
					if (spec && space().aimGiant)
						cueCam.play(
							new ChangeCue({ ...reachOf(spec, prey), kind: 'device' }),
							{
								reduced: reducedMotion(),
								view: cams.view,
								operator: s.lastAction.uid === myUid,
							},
							nowMs(),
						)
				}
				if (!seenState) {
					seenState = true
					ring.flow.skip()
				}
			}, // 進房或重新整理：選單直接就位
			/** 第 i 個人搭著載人的機關換位置 */
			ride(i, { id, to }) {
				const { at, to: top } = devicesIn(S).find((d) => d.id === id),
					home = cine.homeAt(i),
					// 籃子直上直下：上面那一頭就在正上方，人再跨到樓上
					trip = new BasketRide({
						from: { x: home.x, z: home.z, y: terrain.lift(home.x, home.z) },
						to: { ...to, y: terrain.lift(to.x, to.z) },
						low: { ...at, y: terrain.lift(at.x, at.z) },
						high: { ...at, y: terrain.lift(top.x, top.z) },
					})
				terrain.tell({ type: 'carrier', id, up: trip.up, ride: trip })
				sfx.taut()
				cine.buffet(i, trip)
			},
			/** 第 i 個人被推走，或掉下去再拉回來 */
			blow(i, { from, to, fell, back }) {
				const post = (defOf(S).moorings || [back]).reduce((a, b) =>
					Math.hypot(b.x - to.x, b.z - to.z) < Math.hypot(a.x - to.x, a.z - to.z) ? b : a,
				)
				sfx.gust()
				terrain.tell({ type: 'gust' })
				cine.buffet(
					i,
					fell
						? new Plunge({
								from,
								to,
								back,
								post,
								lift: terrain.lift,
								line: (lines[i] ??= new Lifeline(stageRig, plank)),
								onTaut: (at) => {
									sfx.taut()
									impacts.strike(new Shock({ at, power: 0.5, kind: 'blow' }))
								},
							})
						: new Skid({ from, to }),
				)
			},
			/** 自己挨了一下：守護的東西替人頂著。held：擋住了 */
			braced: (held) => stays.struck(seatOf(myUid), held),
			menuOpen: () => ring.open,
			settleLayout,
			actor: actorOf,
			/** 換幕時看哪裡；跟著敵人的話，站在哪就看哪 */
			lookAt({ on, ...cue }) {
				const a = on && actorOf(on)
				cueCam.play(
					new ChangeCue({
						r: 2.4,
						at: a && { x: a.at.x, y: a.look.height * 0.35, z: a.at.z },
						...cue,
						kind: 'act',
					}),
					{ reduced: reducedMotion(), view: cams.view, operator: true },
					nowMs(),
				)
			},
			quake: (at, power) => impacts.strike(new Shock({ at, power, kind: 'blow' })),
			/** 連續技接上的那一下 */
			connect(look, id) {
				const at = actorOf(id).coatAt(),
					{ x, z } = actorOf(id).at
				look.burst(at, { x, y: 0.45 + terrain.lift(x, z), z }, cine)
				impacts.strike(new Shock({ at: { x, z }, power: look.power, kind: 'blow' }))
			},
			/** 第 i 根撐木拆掉了：頂板塌在原地 */
			cavein(i) {
				const it = S.props[i],
					{ near } = propOf(it).cavein
				for (let n = 0; n < 34; n++) {
					const a = n * 2.4,
						r = near * Math.sqrt((n + 0.5) / 34)
					rubble.drop(
						{ x: it.x + Math.cos(a) * r, y: 4.6 + (n % 5) * 0.7, z: it.z + Math.sin(a) * r },
						0.12 + (n % 4) * 0.07,
						0.4,
					)
				}
				for (let n = 0; n < 7; n++)
					cine.smoke({
						x: it.x + Math.cos(n) * near * 0.6,
						y: 0.8 + (n % 3) * 0.7,
						z: it.z + Math.sin(n) * near * 0.6,
						size: 2.6,
						color: 0x8b8378,
						vy: 0.35,
						life: 1700,
					})
				impacts.strike(new Shock({ at: it, power: 1.4, kind: 'blow' }))
			},
			/** 俯視鏡頭拉好了，可以點地面 */
			settled: () => fieldCam.settled,
			wide,
			orbit,
			ground,
			resetAim: () => (aimKey = ''),
			/** 倒地要等炸到才躺下 */
			stand: () => cine.setHomes(goals()),
			homes() {
				return villagers.map((v) => v.home)
			},
			/** 英雄胸口朝向（度，局部座標；0＝朝霸王，正值＝朝 +x）與鏡頭看到的夾角（0＝正對胸口） */
			/** 閃避：往有空間的一側，不撞石柱與岩壁 */
			dodge(i) {
				const at = villagers[Math.max(0, seatOf(myUid))].home
				cine.onDodge(i, postNear(at))
			},
			debugCamera: () => ({
				pos: camera.position.toArray(),
				quat: camera.quaternion.toArray(),
				fov: camera.fov,
				rig: stageRig.quaternion.toArray(),
				gate: gate.root.position.toArray(),
				weights: [fieldCam.w, climbCam.w, menuCam.w, cine.sway, cine.guard ? 1 : 0],
				layer: cams.lead === 'shot' ? 'shot:' + cine.shot : cams.lead,
			}),
			/** 會替鏡頭讓路的東西此刻多清楚（由小到大，與擺放順序無關），以及高度圖的指紋 */
			debugClear() {
				const { pillars, relief } = terrain,
					seen = [
						...pillars.map((p) => p.seen),
						...pillars.flatMap((p) => p.chunks.map((c) => (c.g.layers.mask ? 1 : 0))),
						...terrain.wall.children.map((m) => {
							let on = 1
							m.traverse((o) => (on = Math.min(on, o.layers.mask ? 1 : 0)))
							return on
						}),
						...gate.sides.map((m) => (m.visible ? 1 : 0)),
						...gate.above.map((o) => (o.object.visible ? o.mats[0].opacity : 0)),
						...(walls ? walls.list.map((w) => w.seen) : []),
					]
				let print = 0
				for (const h of relief.top)
					print = (print * 31 + Math.round(Math.max(-99, h) * 1000)) % 1000003
				return { seen: seen.sort((a, b) => a - b), print }
			},
			/** 赫蘭頭部與自己在畫面上的位置（像素），量鏡頭晃動用 */
			debugScreen() {
				const me = villagers[Math.max(0, seatOf(myUid))].group.position
				return [BossCine.HEAD, { x: me.x, y: me.y + 1, z: me.z }].map((o) => {
					const q = new THREE.Vector3(o.x, o.y, o.z)
					stageRig.localToWorld(q).project(camera)
					return [((q.x + 1) / 2) * cv.clientWidth, ((1 - q.y) / 2) * cv.clientHeight]
				})
			},
			/** 每個人的位置與布料末端 */
			debugCloth: () =>
				villagers.map((v) => ({
					kind: v.kind,
					at: v.group.getWorldPosition(new THREE.Vector3()).toArray(),
					tips: v.cloth ? v.cloth.tips() : [],
				})),
			debugFacing(seat) {
				let sk = null
				villagers[seat].group.traverse((o) => {
					if (o.isSkinnedMesh && !sk) sk = o
				})
				if (!sk) return null
				const i = sk.skeleton.bones.findIndex((x) =>
						/chest|spine2|spine_02|upperchest/i.test(x.name),
					),
					j = i >= 0 ? i : sk.skeleton.bones.findIndex((x) => /spine/i.test(x.name))
				if (j < 0) return null
				const bone = sk.skeleton.bones[j],
					q = new THREE.Quaternion(),
					rest = new THREE.Matrix4().copy(sk.skeleton.boneInverses[j]).invert()
				const f = new THREE.Vector3(0, 0, 1).applyQuaternion(
					new THREE.Quaternion().setFromRotationMatrix(rest.extractRotation(rest)).invert(),
				)
				bone.updateWorldMatrix(true, false)
				f.applyQuaternion(bone.getWorldQuaternion(q))
				const c = bone.getWorldPosition(new THREE.Vector3()).negate().add(camera.position),
					deg = 180 / Math.PI,
					beta = Math.atan2(f.x, -f.z) * deg
				return {
					bone: bone.name,
					beta: Math.round(beta),
					see: Math.round(Math.abs(((Math.atan2(c.x, -c.z) * deg - beta + 540) % 360) - 180)),
				}
			},
			debugBlock(near) {
				const rc = new THREE.Raycaster(),
					out = []
				rc.far = near
				rc.layers.mask = camera.layers.mask
				stageRig.traverse((o) => {
					if (o.isSkinnedMesh) {
						o.boundingSphere = null
						o.boundingBox = null
					}
				})
				for (const x of [-0.6, 0, 0.6])
					for (const y of [-0.6, 0, 0.6]) {
						rc.setFromCamera(new THREE.Vector2(x, y), camera)
						const h = rc
							.intersectObjects(
								[...foes, ...villagers].map((v) => v.group),
								true,
							)
							.find((k) => {
								const m = [].concat(k.object.material)[0]
								for (let p = k.object; p; p = p.parent) if (!p.visible) return false
								return m && !m.transparent
							})
						if (h) {
							let p = h.object,
								who = 'hero'
							while (p) {
								if (foes.some((a) => a.group === p)) who = 'boss'
								p = p.parent
							}
							out.push({ who, d: Math.round(h.distance * 100) / 100 })
						}
					}
				return out
			},
			cine,
			terrain,
			ring,
			foes,
			/** 碎塊飛向哪裡 */
			foeSpot(id) {
				const a = actorOf(id)
				return a.look.walks ? { id: a.id, ...a.at } : { id: a.id, x: a.at.x, z: a.at.z + 1 }
			},
			/** 除錯：把時鐘推進到指定時刻（16ms 一格）並重繪 */
			debugStep(to) {
				while (nowMs() < to) {
					manualNow = Math.min(to, nowMs() + 16)
					step(manualNow)
				}
				draw()
			},
			getMixerCount() {
				return mixers.length
			},
			resize,
			dispose() {
				cancelAnimationFrame(rafId)
				if (ro) ro.disconnect()
				stageEl.classList.remove('boss-3d-on')
				director.enabled = false
				stageAudio.leave()
				renderer.dispose()
			},
		}
	}

	const btnLock = $('boss-lock')
	const btnParry = $('boss-btn-parry'),
		btnDodge = $('boss-btn-dodge')
	if (btnLock) {
		// 連拍要在按下的瞬間判定、按住型要從按下算起，都不能等 click
		btnLock.addEventListener('pointerdown', (e) => {
			if (qteActive) {
				e.preventDefault()
				triggerAttackQteInput()
			} else if (needsHold() && isMyTurnReady()) strike(true)
		})
		btnLock.addEventListener('click', (e) => {
			btnLock.blur()
			if (qteActive) {
				if (e.detail === 0) triggerAttackQteInput()
			} else if (!needsHold() || e.detail === 0) strike()
		})
	}
	const heroBox = $('boss-heroes')
	if (heroBox)
		heroBox.addEventListener('click', (e) => {
			const b = e.target.closest('button[data-hero]')
			if (b) {
				b.blur()
				pickHero(Number(b.dataset.hero))
			}
			const n = e.target.closest('button[data-bots]')
			if (n) {
				n.blur()
				setBots(Number(n.dataset.bots))
			}
			const g = e.target.closest('button[data-gear], button[data-evolve]')
			if (g && S && getMe()) {
				g.blur()
				sfx.select()
				const todo = gearPick.press(g, getMe().gear)
				if (!todo) return renderHeroPick()
				api
					.post('tugboss/' + todo[0], todo[1])
					.then((d) => d.ok || api.toast(d.error))
					.catch(() => {})
			}
		})
	const press = (id, fn) => {
		const b = $(id)
		if (b)
			b.addEventListener('click', () => {
				b.blur()
				fn()
			})
	}
	press('boss-act', () => (mode === 'menu' ? closeMenu() : openMenu()))
	press('boss-end', endTurn)
	press('boss-calm', () => {
		if (!S) return
		api.post('tugboss/calm', { on: !S.calm }).then((d) => {
			if (d && !d.ok) api.toast(d.error)
		})
	})
	if (btnParry)
		btnParry.addEventListener('click', () => {
			btnParry.blur()
			triggerDefenseInput('parry')
		})
	if (btnDodge)
		btnDodge.addEventListener('click', () => {
			btnDodge.blur()
			triggerDefenseInput('dodge')
		})
	/** 方向鍵平移戰場視角 */
	function pushPan() {
		if (!stage3d) return
		const push = { x: 0, z: 0 }
		for (const k of panKeys) {
			push.x += PAN_KEYS[k][0]
			push.z += PAN_KEYS[k][1]
		}
		stage3d.orbit.push = push
	}
	document.addEventListener('keydown', (e) => {
		if (api.getCurrentTab && api.getCurrentTab() !== 'boss') return
		if (e.repeat) {
			if ((e.code === 'Space' || PAN_KEYS[e.code]) && S && S.status === 'playing')
				e.preventDefault()
			return
		}
		if (defSession && !defSession.sent) {
			if (e.code === 'Space' || e.code === 'KeyJ') {
				e.preventDefault()
				triggerDefenseInput('parry')
				return
			}
			if (
				e.code === 'ShiftLeft' ||
				e.code === 'ShiftRight' ||
				e.code === 'KeyD' ||
				e.code === 'KeyK'
			) {
				e.preventDefault()
				triggerDefenseInput('dodge')
				return
			}
		}
		// 演出中按格擋鍵不該捲動頁面
		if (e.code === 'Space' && S && S.status === 'playing') e.preventDefault()
		if (qteActive && (e.code === 'Space' || e.code === 'Enter')) {
			e.preventDefault()
			triggerAttackQteInput()
			return
		}
		if (e.code === 'KeyE') {
			endTurn()
			return
		}
		if (S && S.status === 'playing' && OFFER_KEYS.includes(e.code)) {
			const o = getMe() && offers()[OFFER_KEYS.indexOf(e.code)]
			if (o) o.use()
			return
		}
		if (S && S.status === 'playing' && stage3d && stage3d.wide()) {
			if (PAN_KEYS[e.code]) {
				e.preventDefault()
				panKeys.add(e.code)
				pushPan()
				return
			}
			if (e.code === 'KeyR') {
				stage3d.orbit.reset()
				return
			}
		}
		if (e.code === 'Escape') {
			if (pouring) takeElement(pouring)
			if (passing) {
				letGo()
				dropAim()
				renderTags()
			}
			closeMenu()
			return
		}
		if (S && S.status === 'lobby' && /^Digit[1-4]$/.test(e.code)) {
			pickHero(Number(e.code.slice(5)) - 1)
			return
		}
		if (/^Digit[1-5]$/.test(e.code)) {
			openMenu()
			if (mode === 'menu') pickRing(CARDS[Number(e.code.slice(5)) - 1].id, false)
		} else if (
			mode === 'menu' &&
			(e.code === 'Tab' || e.code === 'ArrowLeft' || e.code === 'ArrowRight')
		) {
			e.preventDefault()
			nextFoe(e.code === 'ArrowLeft' || e.shiftKey ? -1 : 1)
		} else if (e.code === 'ArrowUp' || e.code === 'ArrowDown') {
			if (mode === 'menu') {
				e.preventDefault()
				rollRing(e.code === 'ArrowDown' ? 1 : -1)
			}
		} else if (e.code === 'Space' || e.code === 'Enter') {
			if (isMyTurnReady()) {
				e.preventDefault()
				if (mode === 'menu') strike(true)
				else openMenu()
			}
		}
	})
	document.addEventListener('keyup', (e) => {
		if (e.code === 'Space' || e.code === 'Enter') releaseAttack()
		if (panKeys.delete(e.code)) pushPan()
	})
	const btnStart = $('boss-start')
	if (btnStart)
		btnStart.addEventListener('click', () => {
			btnStart.blur()
			api
				.post('tugboss/start')
				.then((d) => {
					if (!d.ok) {
						api.toast(d.error || '開始失敗')
						return
					}
					// 按鈕在舞台下方，開打後把舞台捲回畫面
					stageEl.scrollIntoView({ block: 'center', behavior: reducedMotion() ? 'auto' : 'smooth' })
				})
				.catch(() => api.toast('開始失敗'))
		})
	const btnLeave = $('boss-leave')
	if (btnLeave)
		btnLeave.addEventListener('click', () => {
			btnLeave.blur()
			if (S && S.status === 'playing' && !confirm('現在離場將導致討伐失敗，確定離開？')) return
			api.post('tugboss/leave').catch(() => {})
		})
	const btnReset = $('boss-reset')
	if (btnReset)
		btnReset.addEventListener('click', () => {
			btnReset.blur()
			if (S && S.status === 'playing' && !confirm('討伐進行中，重置將回大廳！確定？')) return
			api.post('tugboss/reset').catch(() => {})
		})
	const btnShare = $('boss-share')
	if (btnShare)
		btnShare.addEventListener('click', () => {
			btnShare.blur()
			api
				.post('tugboss/share')
				.then((d) => api.toast(d && d.ok ? '戰報已公佈！' : (d && d.error) || '公佈失敗'))
				.catch(() => {})
		})
	const btnMute = $('boss-mute')
	if (btnMute)
		btnMute.addEventListener('click', (e) => {
			e.currentTarget.blur()
			muted = !muted
			stageAudio.setMuted(muted)
			remember('sfx', muted)
			showSoundButtons()
		})
	const btnMusic = $('boss-music')
	if (btnMusic)
		btnMusic.addEventListener('click', () => {
			btnMusic.blur()
			musicOff = !musicOff
			remember('music', musicOff)
			if (music) music.setOn(!musicOff)
			showSoundButtons()
		})
	function showSoundButtons() {
		if (btnMute) btnMute.textContent = muted ? '音效：關' : '音效：開'
		if (btnMusic) btnMusic.textContent = musicOff ? '音樂：關' : '音樂：開'
	}
	showSoundButtons()
	document.addEventListener('click', (e) => {
		const el = e.target.closest && e.target.closest('[data-element]')
		if (el) useOffer(el.dataset.element)
		const door = e.target.closest && e.target.closest('[data-stage]')
		if (door) api.goStage(door.dataset.stage)
		if (e.target.closest && e.target.closest('#boss-again'))
			api.post('tugboss/start').catch(() => {})
		if (e.target.closest && e.target.closest('#boss-climb'))
			api
				.post('tugboss/climb')
				.then((d) => d.ok || api.toast(d.error))
				.catch(() => {})
		if (e.target.closest && e.target.closest('#boss-back'))
			api.post('tugboss/reset').catch(() => {})
	})
	if (api.onSfxChange)
		api.onSfxChange((on) => {
			if (!on) stageAudio.setMuted((muted = true))
		})

	window.__BOSS_ON_STATE__ = (s) => applyState(s)
	/** 鏡頭每一幀的最後結果與各層的份量；tools/camera/record.ts 用來比對重構前後 */
	window.__BOSS_CAMERA__ = () => stage3d && stage3d.debugCamera()
	window.__BOSS_CLEAR__ = () => stage3d && stage3d.debugClear()
	window.__BOSS_DEBUG__ = () => ({
		S,
		myUid,
		mode,
		hover,
		target: S && getMe() && S.status === 'playing' ? targetFoe().id : null,
		moving: moving(),
		phase: S ? S.phase : null,
		qteActive: !!qteActive,
		defending: !!defSession,
		resolving,
		assetsLoaded,
		assetsTotal,
		riggedMixers: stage3d && stage3d.getMixerCount ? stage3d.getMixerCount() : 0,
	})
	// 逐格除錯（localStorage.bossCineDebug = '1' 才開）：hold() 凍結 → advance(ms) 前進 → resume()
	let cineDebug = false
	try {
		cineDebug = localStorage.getItem('bossCineDebug') === '1'
	} catch {}
	if (cineDebug)
		window.__BOSS_CINE__ = {
			stage: () => stage3d,
			/** 勘景：固定機位 [x,y,z, 看向 x,y,z, fov]，傳 null 還原 */
			cam(d) {
				if (stage3d) stage3d.cine.debugCam = d
			},
			facing(seat) {
				return stage3d ? stage3d.debugFacing(seat || 0) : null
			},
			/** 鏡頭前 near 公尺內擋住畫面的東西（九宮格射線）：[{ who, d }] */
			block(near) {
				return stage3d ? stage3d.debugBlock(near) : []
			},
			ring() {
				return stage3d
					? {
							...stage3d.ring.events,
							open: stage3d.ring.open,
							spots: stage3d.ring.spots,
							center: stage3d.ring.center,
							sel: ringSel(),
							items: ringItems().map((x) => x.id),
						}
					: null
			},
			director,
			core: BossCine,
			hold() {
				if (manualNow === null) manualNow = performance.now()
			},
			advance(ms) {
				if (stage3d && manualNow !== null) stage3d.debugStep(manualNow + ms)
			},
			resume() {
				if (manualNow === null) return
				const shift = performance.now() - manualNow
				if (qteActive) qteActive.startedAt += shift
				if (defSession) {
					defSession.startedAt += shift
					defSession.lastInputAt += shift
				}
				manualNow = null
			},
			info() {
				return {
					counter: director.counter(),
					perfs: director.perfs().map((p) => ({
						hero: p.hero,
						own: p.own,
						cam: p.cam,
						t: p.t,
						impactT: p.impactT,
						grade: p.grade,
						style: p.style,
					})),
					gate: director.gateKey(),
					def: defSession
						? {
								el: nowMs() - defSession.startedAt,
								hits: defSession.hits,
								watch: defSession.watch,
								tempo: defSession.pat.tempo,
								results: defSession.results,
							}
						: null,
					resultHold: !!resultHold,
					shownBossHp,
				}
			},
		}
	if (api.onWsMessage)
		api.onWsMessage((msg) => {
			if (msg && msg.type === 'tugboss' && msg.tugBoss) {
				if (msg.serverNow) serverOffsetMs = msg.serverNow - Date.now()
				takeOwned(msg.own, msg.tugBoss.status)
				bag = msg.bag || {}
				applyState(msg.tugBoss)
			}
		})
	// 場地資料要先知道是哪一隻魔王
	const stateReady = new Promise((resolve) => {
		const look = () => (S ? resolve(S) : setTimeout(look, 30))
		look()
	})
	const readState = () => (api.getState ? (api.getState() || {}).tugBoss : null) || null
	owned = (api.getState && api.getState()?.own) || []
	applyState(readState())
	// 重新整理的人也說一聲還在載入，同伴才會等他
	reportPace()
	stage3d = await buildThree()
	building = false
	if (stage3d) director.enabled = true
	if (!stage3d) {
		api.toast('這個瀏覽器無法顯示 3D 畫面')
		return
	}
	applyState(readState())
	let waited = 0
	const waitMe = setInterval(() => {
		waited += 150
		const m = api.getMe ? api.getMe() : null
		if ((m && m.uid && m.uid !== myUid) || waited >= 4500) {
			clearInterval(waitMe)
			if (m && m.uid) {
				myUid = m.uid
				applyState(readState())
			}
		}
	}, 150)
})()
