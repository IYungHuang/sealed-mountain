import { BOSS_INPUT_COOLDOWN_MS, BOSS_PARRY_MS } from '../../src/rules/battle.ts'
import { space } from './camera/space.js'
import { clamp, lerp, smooth } from './ease.js'
import { LeapStaging, StandingStaging } from './staging.js'

// 演出核心：雙時鐘、招式表、鏡位與時間軸取樣。純計算，不碰 THREE，可在 node 測試
export const BossCine = (() => {
	'use strict'
	const T = {
		QTE_TARGET: 760, // 進攻 QTE 完美點 = 揮擊接觸點（與 client QTE_TARGET_MS 一致）
		REMOTE_WINDUP: 520, // 隊友出招：收到結果後的衝刺時間
		POST: 1050, // 最後一下命中後到退回陣位
		ACK_WAIT: 2500, // 等伺服器確認自己出招的上限
		PERFECT_FREEZE: 80,
		PARRY_FREEZE: 75,
		LAST_PARRY_FREEZE: 130, // 這一輪最後一刀，後面沒有要判定的了
		COUNTER_FREEZE: 90,
		BLOW_FREEZE: 50, // 反擊第二拍
		HURT_HOLD: 60, // 霸王砍中人或被格住：手臂停住這麼久
		SWING_LEAD: 110, // 揮擊的風聲比命中早這麼久
		COUNTER_IMPACT: 1180,
		COUNTER_SLOW: 520,
		COUNTER_SCALE: 0.25,
		COUNTER_END: 2500,
		DEFENSE_CAP: 3000, // 防守最多為演出延後多久（server 防守逾時 10s）
		WINDUP_LEAD: 560,
		STRIKE_CONTACT: 267, // Strike clip 的接觸幀
		WAVE_LEAD: 310, // 斬波在揮杖下劈時才離手
		GLEAM_LEAD: 250, // 出刀閃光：真刀才有，假動作沒有
		RECOVER: 100, // 前一刀接觸後至少停這麼久才抬手（快刀的接觸幀才看得到）
	}
	// ── 防守判定：規則檔的同一份 ──
	const J = { PARRY: BOSS_PARRY_MS, COOLDOWN: BOSS_INPUT_COOLDOWN_MS }

	// ── 站位 ──
	/** 站在橋的哪一側（0 左、1 中、2 右）：決定鏡頭從哪邊拍、往哪邊閃 */
	function laneOf(x) {
		return x < -1.2 ? 0 : x > 1.2 ? 2 : 1
	}

	// ── 雙時鐘：dir（只被頓幀暫停，推進時間軸）、vis（再乘慢動作，推進粒子／骨架／搖擺）──
	function createClock() {
		let freeze = 0,
			slowLeft = 0,
			slowScale = 1
		const c = {
			dir: 0,
			vis: 0,
			dDir: 0,
			dVis: 0,
			step(realMs) {
				let ms = Math.max(0, realMs)
				const eaten = Math.min(freeze, ms)
				freeze -= eaten
				ms -= eaten
				c.dDir = ms
				const slowed = Math.min(slowLeft, ms)
				slowLeft -= slowed
				c.dVis = slowed * slowScale + (ms - slowed)
				c.dir += c.dDir
				c.vis += c.dVis
			},
			freeze(ms) {
				freeze = Math.max(freeze, ms)
			},
			slow(scale, ms) {
				slowScale = scale
				slowLeft = ms
			},
			frozen() {
				return freeze > 0
			},
			clear() {
				freeze = 0
				slowLeft = 0
				slowScale = 1
			},
		}
		return c
	}

	function styleFor(hero, card) {
		if (card === 'topple') return 'shove'
		if (card === 'guard' || card === 'rally' || card === 'rescue') return 'support'
		return hero === 1 || hero === 2 ? 'ranged' : 'melee'
	}

	// ── 專屬動作表（秒）──  時間點要與 scripts/knight_moves.py、party_moves.py 的關鍵格一致
	// raise：蓄滿停住；contact：命中；end：收招完
	// 四人共用同一組時間點，動作內容各自不同；parryAt：格擋接觸點相對英雄的 [x, 高度]（A、B）
	// tip：遠程光束的起點骨頭與沿骨頭方向的距離（杖頭、弓握把）
	const READY = {
		steady: 'ReadySteady',
		power: 'ReadyPower',
		smash: 'ReadySmash',
		guard: 'ReadyGuard',
		rally: 'ReadyRally',
		defend: 'ReadyDefend',
	}
	const movesOf = (extra) =>
		Object.assign(
			{
				steady: { clip: 'Slash', raise: 0.24, contact: 0.36, end: 1.1, beats: [0] },
				power: { clip: 'Cleave', raise: 0.3, contact: 0.43, end: 1.2 },
				smash: { clip: 'Crush', raise: 0.42, contact: 0.54, end: 1.25 },
				guard: { clip: 'Ward', raise: 0.3, contact: 0.48, end: 1.3 },
				rally: { clip: 'Roar', raise: 0.28, contact: 0.4, end: 1.35 },
				rescue: { clip: 'Roar', raise: 0.28, contact: 0.4, end: 1.35 },
				topple: { clip: 'Ram', raise: 0.24, contact: 0.36, end: 1.05 },
				counter: { clip: 'Counter', raise: 0.6, contact: 0.72, end: 2 },
				stance: READY,
				// 丟東西、施法：release 離手，grab 從腰上拿到手，from 離手點（骨頭與沿骨頭的距離）。
				// slide：掛在武器上的，先套在沿骨頭 [0] 的地方，到 [1] 秒滑到 from
				throw: {
					clip: 'Throw',
					grab: 0.15,
					release: 0.5,
					end: 44 / 30,
					from: ['HandR', 0.62],
					slide: [0.05, 0.38],
				},
				parry: ['ParryA', 'ParryB'],
				parryContact: 0.1,
				down: 'Down',
				downEnd: 0.7,
			},
			extra,
		)
	const MOVES = {
		// beats：普攻每一下命中，距第一下的毫秒數（騎士、聖騎士與動作檔的接觸格一致；法師、弓手是彈道落點）
		// held：命中前最多播到哪裡，沒寫就是貼著命中點之前；planted：雙腳釘在原地，不往前滑
		// leap：命中時的離地高度，沒寫就用 MOVE_LEAP；back：原地施法命中後幾毫秒開始與結束退回陣位，要等定格的姿勢收完，才不會跪著往後滑
		0: movesOf({
			steady: { clip: 'Slash', raise: 0.24, contact: 0.36, end: 1.5, beats: [0, 250, 500] },
			power: { clip: 'Cleave', raise: 0.3, contact: 0.43, end: 1.5 },
			smash: { clip: 'Crush', raise: 0.42, contact: 0.54, end: 1.9, beats: [0, 480], leap: 0 },
			guard: { clip: 'Ward', raise: 0.3, contact: 0.48, end: 1.6, back: [740, 1030] },
			rally: { clip: 'Roar', raise: 0.28, contact: 0.4, end: 1.35, back: [620, 1000] },
			// 雙手握劍，瓶罐掛在劍尖甩出去
			throw: {
				clip: 'Throw',
				grab: 0.133,
				release: 0.5,
				end: 44 / 30,
				from: ['Weapon', 1.12],
				slide: [0.25, 0.38],
			},
			parryAt: [
				[-0.55, 2.25],
				[0.55, 2.25],
			],
		}),
		// 法師、弓手的 back 從最後一拍起算；tip 寫在招式裡的，優先於角色的
		1: movesOf({
			steady: { clip: 'Slash', raise: 0.24, contact: 0.36, end: 1.1, beats: [0, 130, 260] },
			power: {
				clip: 'Cleave',
				raise: 0.3,
				contact: 0.43,
				end: 1.4,
				back: [480, 880],
				tip: ['HandL', 0.16],
			},
			smash: {
				clip: 'Crush',
				raise: 0.42,
				contact: 0.54,
				end: 1.8,
				beats: [0, 250, 500],
				back: [370, 760],
			},
			guard: { clip: 'Ward', raise: 0.3, contact: 0.48, end: 1.55, back: [650, 1000] },
			rally: {
				clip: 'Call',
				raise: 0.28,
				contact: 0.4,
				end: 1.75,
				beats: [0, 480],
				back: [490, 900],
			},
			// 動捕：第 35 格推到底
			counter: { clip: 'Repel', contact: 35 / 30, end: 69 / 30 },
			// 右手有杖：左手丟瓶子、左掌推出法術
			throw: { clip: 'Throw', grab: 0.13, release: 0.5, end: 44 / 30, from: ['HandL', 0.05] },
			invoke: { clip: 'Invoke', grab: 0, release: 16 / 30, end: 45 / 30, from: ['HandL', 0.12] },
			parryAt: [
				[-0.25, 2.1],
				[0.15, 2.0],
			],
			tip: ['HandR', 0.5],
		}),
		2: movesOf({
			// 動捕：拉滿第 13 格、最後扣著弦第 18 格、離手第 19 格（30 fps，見 tools/rigging/captured.py）
			steady: {
				clip: 'Shoot',
				raise: 13 / 30,
				held: 18 / 30,
				contact: 19 / 30,
				end: 34 / 30,
				beats: [0, 90, 180],
				planted: true,
			},
			power: { clip: 'Cleave', raise: 0.3, contact: 0.43, end: 1.45, back: [570, 960] },
			// 沉身站定，連抽三箭：第 19、26、34 格離手
			smash: {
				clip: 'Volley',
				raise: 13 / 30,
				held: 18 / 30,
				contact: 19 / 30,
				end: 49 / 30,
				beats: [0, 250, 500],
				planted: true,
			},
			guard: { clip: 'Ward', raise: 0.3, contact: 0.48, end: 1.55, back: [670, 1010] },
			rally: {
				clip: 'Flare',
				raise: 0.28,
				contact: 0.4,
				end: 1.75,
				beats: [0, 480],
				back: [490, 900],
			},
			// 動捕：第 7～17 格在空中，第 35 格離手
			counter: { clip: 'Riposte', contact: 35 / 30, end: 50 / 30 },
			stance: { ...READY, steady: 'ReadyShoot' },
			throw: { clip: 'Throw', grab: 0.13, release: 0.5, end: 44 / 30, from: ['HandR', 0.05] },
			parryAt: [
				[-0.45, 2.0],
				[0.2, 1.95],
			],
			tip: ['HandL', 0.16],
		}),
		3: movesOf({
			steady: { clip: 'Slash', raise: 0.24, contact: 0.36, end: 1.5, beats: [0, 400] },
			power: {
				clip: 'Cleave',
				raise: 0.3,
				contact: 0.43,
				end: 1.45,
				leap: 0,
				tip: ['HandR', 0.62],
			},
			smash: { clip: 'Crush', raise: 0.42, contact: 0.54, end: 1.55, leap: 0 },
			guard: { clip: 'Ward', raise: 0.3, contact: 0.48, end: 1.55, back: [680, 1020] },
			rally: {
				clip: 'Oath',
				raise: 0.28,
				contact: 0.4,
				end: 1.85,
				beats: [0, 250, 500],
				back: [560, 940],
			},
			parryAt: [
				[-0.4, 1.95],
				[0.08, 1.95],
			],
		}),
	}
	// 沒有專屬動作的模型（或舊快取）退回通用動作，不可停在 Idle
	const CLIP_FALLBACK = {
		Slash: 'Attack',
		Shoot: 'Slash',
		ReadyShoot: 'ReadySteady',
		Cleave: 'Attack',
		Crush: 'Attack',
		Ram: 'Attack',
		Counter: 'Attack',
		Volley: 'Crush',
		Riposte: 'Counter',
		Repel: 'Counter',
		Throw: 'Slash',
		Invoke: 'Slash',
		Ward: 'Cast',
		Roar: 'Cast',
		Call: 'Cast',
		Flare: 'Cast',
		Oath: 'Cast',
		ParryA: 'Parry',
		ParryB: 'Parry',
		Down: 'Hit',
	}
	const STANCE_LEN = { ReadyDefend: 1.4 }
	function moveOf(kind, act) {
		return (MOVES[kind] && MOVES[kind][act]) || null
	}
	/** 座位（p.hero）與角色（p.kind）是兩回事：同一角色可以重複上場 */
	function kindOf(p) {
		return p.kind === undefined ? p.hero : p.kind
	}
	function stanceOf(hero, kind) {
		const m = moveOf(hero, 'stance')
		return (m && m[kind]) || null
	}
	/** 蓄力 → 停住 → 命中前開始揮下，k 為 0..1 的出招進度 */
	function swingT(m, k) {
		return k < 0.84
			? lerp(0, m.raise, smooth(0.04, 0.66, k))
			: lerp(m.raise, m.held || m.contact - 0.015, (k - 0.84) / 0.16)
	}
	/** 手臂與弓弦來自動捕的動作：前端只把弦黏在手上，不再搬動手臂 */
	const CAPTURED = ['Shoot', 'ReadyShoot', 'Riposte', 'Volley']

	// ── 進攻按法 ──  依角色與招式各有一種；還沒設計的招式共用單擊
	// tap：在每一拍按下；charge：按住，三顆亮起後放開，過熱降一級；draw：按住拉弓，滿弦瞬間放開，拉過頭就失手
	// end：最晚何時收場；loose：放開到命中的時間
	const TAP = { type: 'tap', beats: [T.QTE_TARGET], perfect: 115, good: 230, end: 1050 }
	const PATTERNS = [
		{
			steady: { type: 'tap', beats: [760, 1010, 1260], perfect: 75, good: 122, end: 1385 },
			// 斷空斬：按住把劍舉過頭，滿了就放；鐵壁與戰吼的效果不看按得準不準，判定放寬
			power: { type: 'draw', full: 720, perfect: 95, good: 210, end: 1200, loose: 110 },
			smash: { type: 'tap', beats: [760, 1240], perfect: 100, good: 200, end: 1440 },
			guard: { type: 'tap', beats: [760], perfect: 150, good: 280, end: 1050 },
			rally: { type: 'charge', steps: [200, 400, 600], over: 1500, end: 1900, loose: 120 },
		},
		// 四個角色都一樣：五招用五種不同的按法（單擊、兩拍、三拍、按到滿、三段蓄力）
		{
			steady: { type: 'charge', steps: [260, 520, 780], over: 1250, end: 1800, loose: 120 },
			power: { type: 'draw', full: 760, perfect: 95, good: 205, end: 1250, loose: 110 },
			smash: { type: 'tap', beats: [760, 1010, 1260], perfect: 80, good: 124, end: 1390 },
			guard: { type: 'tap', beats: [760], perfect: 150, good: 280, end: 1050 },
			rally: { type: 'tap', beats: [760, 1240], perfect: 140, good: 235, end: 1480 },
		},
		{
			steady: { type: 'draw', full: 820, perfect: 80, good: 190, end: 1200, loose: 50 },
			power: { type: 'charge', steps: [300, 600, 900], over: 1300, end: 1900, loose: 60 },
			smash: { type: 'tap', beats: [760, 1010, 1260], perfect: 80, good: 124, end: 1390 },
			guard: { type: 'tap', beats: [760], perfect: 150, good: 280, end: 1050 },
			rally: { type: 'tap', beats: [760, 1240], perfect: 140, good: 235, end: 1480 },
		},
		{
			steady: { type: 'tap', beats: [760, 1160], perfect: 100, good: 195, end: 1360 },
			power: { type: 'charge', steps: [280, 560, 840], over: 1350, end: 1900, loose: 120 },
			smash: { type: 'tap', beats: [1000], perfect: 90, good: 190, end: 1200 },
			guard: { type: 'draw', full: 700, perfect: 170, good: 330, end: 1400, loose: 120 },
			rally: { type: 'tap', beats: [760, 1010, 1260], perfect: 105, good: 125, end: 1390 },
		},
	]
	const HOLD_MIN = 180 // 比這更短的按住當成誤觸，重新等玩家按住
	function patternOf(kind, card) {
		return (PATTERNS[kind] && PATTERNS[kind][card]) || TAP
	}
	/** 每一下配給最近的拍子，一拍只認第一次按下，連打沒有好處 */
	function judgeTaps(pat, presses) {
		const out = pat.beats.map(() => null),
			reach = pat.beats.length > 1 ? (pat.beats[1] - pat.beats[0]) / 2 : Infinity
		for (const at of presses) {
			let i = 0
			pat.beats.forEach((b, n) => {
				if (Math.abs(at - b) < Math.abs(at - pat.beats[i])) i = n
			})
			const d = Math.abs(at - pat.beats[i])
			if (out[i] === null && d <= reach)
				out[i] = d <= pat.perfect ? 'perfect' : d <= pat.good ? 'good' : 'miss'
		}
		return out
	}
	function judgeHold(pat, held) {
		if (pat.type === 'charge')
			return held < pat.steps[1]
				? 'miss'
				: held < pat.steps[2] || held > pat.over
					? 'good'
					: 'perfect'
		const d = Math.abs(held - pat.full)
		return d <= pat.perfect ? 'perfect' : d <= pat.good ? 'good' : 'miss'
	}
	/** 多拍合成一個等第交給伺服器：全對（騎士容一拍稍偏）才算完美 */
	function totalGrade(grades) {
		const k =
			grades.reduce((s, g) => s + (g === 'perfect' ? 2 : g === 'good' ? 1 : 0), 0) /
			(grades.length * 2)
		return k >= 0.8 ? 'perfect' : k >= 0.3 ? 'good' : 'miss'
	}
	function beatsOf(p) {
		const m = moveOf(kindOf(p), p.card)
		return (m && m.beats) || [0]
	}
	function lastBeat(p) {
		const b = beatsOf(p)
		return b[b.length - 1]
	}
	// ── 重量 ──  每一拍命中時動作停住的毫秒數；聲音輕重、霸王後仰前的停頓、鏡頭震動都跟著它
	const STOPS = [
		{ steady: [42, 42, 72], power: [95], smash: [72, 115] },
		{ steady: [24, 24, 44], power: [70], smash: [44, 44, 100] },
		{ steady: [16, 16, 40], power: [76], smash: [34, 34, 62] },
		{ steady: [84, 122], power: [108], smash: [150] },
	]
	/** 第 i 拍的評價。打到的當下就定案（struck），之後才按到也不改；連拍還沒按的那一拍先當普通命中 */
	function gradeAt(p, i) {
		if (p.struck && p.struck[i]) return p.struck[i]
		return p.grades ? p.grades[i] || 'good' : p.grade || 'good'
	}
	/** 第 i 拍停多久；沒打中或輔助招式不停 */
	function stopOf(p, i) {
		const g = gradeAt(p, i)
		if (g === 'miss' || p.style === 'support') return 0
		const s = p.style === 'shove' ? [90] : (STOPS[kindOf(p)] || {})[p.card] || [0]
		return (s[Math.min(i, s.length - 1)] || 0) * (g === 'perfect' ? 1.2 : 1)
	}
	/** 輔助招式落地那一下只停出招者自己：不算命中，敵人不閃光、鏡頭不推 */
	const PLANTS = [{ guard: 70 }]
	/** 扣掉整個畫面已經一起凍住的時間，動作自己還要再停多久 */
	function holdOf(p, i) {
		if (p.style === 'support') return PLANTS[kindOf(p)]?.[p.card] || 0
		return Math.max(0, stopOf(p, i) - ((p.ate && p.ate[i]) || 0))
	}
	/** 0（箭雨的一支）到 1（聖騎士的重錘） */
	function heftOf(p, i) {
		return clamp(stopOf(p, i) / 150, 0, 1)
	}
	/** 停 stop 毫秒，再於 end 之前追上 */
	function holdAt(s, stop, end) {
		if (s <= 0 || s >= end || !stop) return s
		return s < stop ? s * 0.06 : lerp(stop * 0.06, end, (s - stop) / (end - stop))
	}
	/**
	 * 命中後經過 q 毫秒時，畫面上的動作該演到哪。只給畫面用：判定、拍點、鏡頭與收場照真實時間，
	 * 每一拍都在下一拍之前追上，接觸格永遠準時
	 */
	function heldAt(p, q) {
		const b = beatsOf(p)
		let i = b.length - 1
		while (i > 0 && b[i] > q) i--
		const gap = i < b.length - 1 ? b[i + 1] - b[i] : Infinity,
			stop = Math.min(holdOf(p, i), gap * 0.4)
		return b[i] + holdAt(q - b[i], stop, Math.min(stop * 3.2, gap * 0.9))
	}
	/** 第 i 拍還有幾毫秒命中；按住型還沒放開時是無限遠 */
	function moteLeft(p, i) {
		const b = beatsOf(p)[i]
		if (p.impactT !== null) return b - (p.t - p.impactT)
		if (!p.own) return T.REMOTE_WINDUP - p.t + b
		const pat = patternOf(kindOf(p), p.card)
		if (pat.type === 'tap') return pat.beats[0] - p.t + b
		return p.loose === null || p.loose === undefined ? Infinity : pat.loose - (p.t - p.loose) + b
	}
	/** 蓄力總長（毫秒）與目前進度 0..1；按住型在放開前停在蓄滿 */
	function windOf(p) {
		if (!p.own) return { full: T.REMOTE_WINDUP, k: clamp(p.t / T.REMOTE_WINDUP, 0, 1) }
		const pat = patternOf(kindOf(p), p.card)
		if (pat.type === 'tap') return { full: pat.beats[0], k: clamp(p.t / pat.beats[0], 0, 1) }
		const full = pat.type === 'charge' ? pat.steps[2] : pat.full,
			pull = (t) => 0.84 * clamp(t / full, 0, 1)
		if (p.loose === undefined || p.loose === null) return { full, k: pull(p.t) }
		return { full, k: lerp(pull(p.loose), 1, clamp((p.t - p.loose) / pat.loose, 0, 1)) }
	}

	// ── 演出佇列 ──
	// perf: { id, hero, own, cam, style, card, grade, t, impactT, act, abort }
	function createDirector(hooks) {
		const h = hooks || {}
		const clock = createClock()
		let perfs = [],
			counter = null,
			waiting = [],
			nextId = 1
		let gate = null
		const kindAt = (seat) => (h.kind ? h.kind(seat) : seat)
		const d = {
			enabled: false,
			clock,
			perfs() {
				return perfs
			},
			counter() {
				return counter
			},
			own() {
				return perfs.find((p) => p.own && !p.abort) || null
			},
			busy() {
				return !!counter || perfs.length > 0 || waiting.length > 0
			},
			/** 還有「血量已扣、畫面還沒打到」的演出 */
			pendingImpact() {
				return (
					!!(counter && !counter.hit) ||
					waiting.length > 0 ||
					perfs.some((p) => p.act && p.impactT === null)
				)
			},
			/** post：要推倒的石柱位置（其他招式省略） */
			beginOwn(hero, card, post, foe) {
				if (!d.enabled) return null
				// 自己出手優先：隊友的演出讓出鏡頭，殘留的頓幀不能卡住自己的 QTE
				for (const p of perfs) p.cam = false
				clock.clear()
				const kind = kindAt(hero),
					p = {
						id: nextId++,
						hero,
						kind,
						own: true,
						cam: true,
						style: styleFor(kind, card),
						card,
						post: post || null,
						foe: foe || null,
						grade: null,
						grades: null,
						t: 0,
						impactT: null,
						loose: null,
						live: false,
						beatNo: 1,
						act: null,
						abort: false,
					}
				perfs.push(p)
				return p
			},
			/** 最後一擊已打到、餘韻也過了 → 可以開始倒下 */
			settled() {
				if (waiting.length) return false
				if (counter) return counter.hit && counter.t >= T.COUNTER_IMPACT + 450
				return perfs.every(
					(p) => p.impactT !== null && !p.live && p.t - p.impactT >= 420 + lastBeat(p),
				)
			},
			/** 進攻 QTE 期間以真實時間推進，確保光環與衝刺同步 */
			syncOwn(elapsedMs) {
				const p = d.own()
				if (p && (p.impactT === null || p.live)) p.t = elapsedMs
			},
			/** live：後面還有拍子要判定，先不頓幀，時間繼續跟著真實時鐘 */
			impactOwn(grade, live) {
				const p = d.own()
				if (p && p.impactT === null) {
					p.live = !!live
					impact(p, grade)
				}
			},
			/** 按住型放開的瞬間 */
			looseOwn() {
				const p = d.own()
				if (p && p.loose === null) p.loose = p.t
			},
			gradeOwn(grades) {
				const p = d.own()
				if (p) p.grades = grades
			},
			/** 最後一拍判完 */
			finishOwn(grade) {
				const p = d.own()
				if (!p || !p.live) return
				p.live = false
				p.grade = grade
				const last = beatsOf(p).length - 1
				// 最後一拍已經打出去才按到的，由 onLate 補力道，不再停一次
				if (grade === 'perfect' && !(p.struck && p.struck[last])) freeze(p, last)
			},
			abortOwn() {
				const p = d.own()
				// 已打出去才被退回：不再等伺服器確認
				if (p) {
					p.live = false
					p.act = p.act || {}
				}
				if (p && p.impactT === null) {
					p.abort = true
					p.cam = false
					p.impactT = p.t
				}
			},
			/** 伺服器確認的出招。自己的併入既有演出，隊友的另開一段 */
			action(act, hero, mine, post) {
				if (!d.enabled) {
					if (h.onImpact) h.onImpact(null, act)
					return
				}
				const roll = act.roll || {}
				if (mine) {
					const p = d.own()
					if (p && !p.act) {
						p.act = act
						p.live = false
						if (p.impactT === null) impact(p, roll.qte || 'good')
						return
					}
				}
				if (counter) {
					waiting.push({ act, hero, mine, post })
					return
				}
				const cam = !perfs.some((p) => p.cam),
					kind = kindAt(hero)
				perfs.push({
					id: nextId++,
					hero,
					kind,
					own: false,
					cam,
					style: styleFor(kind, roll.card),
					card: roll.card,
					post: post || null,
					foe: act.foe || null,
					grade: null,
					t: 0,
					impactT: null,
					beatNo: 1,
					act,
					abort: false,
				})
			},
			/** foe：反擊的是誰；rate：短一點的反擊跑快一點 */
			startCounter(foe, rate) {
				if (!d.enabled) {
					if (h.onCounterHit) h.onCounterHit()
					return
				}
				d.finishPerfs()
				clock.clear()
				counter = { t: 0, hit: false, beatNo: 1, beats: [0], foe: foe || null, rate: rate || 1 }
				if (!(h.reduced && h.reduced())) clock.slow(T.COUNTER_SCALE, T.COUNTER_SLOW)
				if (h.onCounterStart) h.onCounterStart()
			},
			/** 推進一幀。realMs 為真實經過時間 */
			step(realMs) {
				clock.step(realMs)
				const dt = clock.dDir
				for (const p of perfs.slice()) {
					const swings = beatsOf(p).length
					if (p.swung === undefined) p.swung = 0
					while (!p.abort && p.swung < swings && moteLeft(p, p.swung) <= T.SWING_LEAD) {
						const i = p.swung++
						if (h.onSwing) h.onSwing(p, i)
					}
					if (p.impactT === null) {
						if (p.own) continue
						p.t += dt
						if (p.t >= T.REMOTE_WINDUP) {
							p.t = T.REMOTE_WINDUP
							impact(p, (p.act && p.act.roll && p.act.roll.qte) || 'good')
						}
					} else {
						if (!p.live) p.t += dt
						const q = p.t - p.impactT,
							beats = beatsOf(p)
						while (!p.abort && p.beatNo < beats.length && q >= beats[p.beatNo]) {
							const i = p.beatNo++
							strike(p, i)
							if (h.onBeat) h.onBeat(p, i)
						}
						// 伺服器還沒確認自己的出招：先留著，免得晚到的結果又演一次
						const wait = p.own && !p.act && !p.abort ? T.ACK_WAIT : 0
						if (!p.live && q >= T.POST + lastBeat(p) + wait) perfs = perfs.filter((x) => x !== p)
					}
				}
				if (counter) {
					counter.t += dt * counter.rate
					if (!counter.hit && counter.t >= T.COUNTER_IMPACT) {
						counter.t = T.COUNTER_IMPACT
						counter.hit = true
						if (h.counterBeats) counter.beats = h.counterBeats()
						clock.freeze(T.COUNTER_FREEZE)
						if (h.onCounterHit) h.onCounterHit()
					}
					while (
						counter.hit &&
						counter.beatNo < counter.beats.length &&
						counter.t >= T.COUNTER_IMPACT + counter.beats[counter.beatNo]
					) {
						const i = counter.beatNo++
						clock.freeze(T.BLOW_FREEZE)
						if (h.onCounterBeat) h.onCounterBeat(i)
					}
					if (counter.t >= T.COUNTER_END) {
						counter = null
						const q = waiting
						waiting = []
						for (const w of q) d.action(w.act, w.hero, w.mine, w.post)
						if (h.onIdle) h.onIdle()
					}
				}
			},
			/** 快轉：補發所有還沒觸發的命中，直接收場 */
			finishPerfs() {
				const left = perfs
				perfs = []
				for (const p of left) if (p.impactT === null && p.act && h.onImpact) h.onImpact(null, p.act)
			},
			fastForward() {
				d.finishPerfs()
				if (counter) {
					const c = counter
					counter = null
					if (!c.hit && h.onCounterHit) h.onCounterHit()
				}
				const q = waiting
				waiting = []
				for (const w of q) if (h.onImpact) h.onImpact(null, w.act)
				clock.clear()
			},
			cancelAll() {
				perfs = []
				counter = null
				waiting = []
				gate = null
				clock.clear()
			},
			// ── 防守閘門：進攻演完才開始計時，最多延後 DEFENSE_CAP ──
			gateKey() {
				return gate ? gate.key : null
			},
			armGate(key, now) {
				if (!gate || gate.key !== key) gate = { key, at: now }
			},
			clearGate() {
				gate = null
			},
			/** 演完了沒。hold：還有人在走位；spare：之後還要花多少毫秒切鏡，一起算在上限裡 */
			gateReady(now, hold, spare = 0) {
				if (!gate) return false
				const late = now - gate.at >= T.DEFENSE_CAP - spare
				return late || !(d.busy() || hold)
			},
			pollGate(now, hold) {
				if (!d.gateReady(now, hold)) return false
				if (d.busy()) d.fastForward()
				clock.clear()
				gate = null
				return true
			},
		}
		/** 這一招有沒有佔著我的畫面。自己在走位或選招時，隊友的命中不可以讓畫面停住 */
		function seen(p) {
			return p.cam && (p.own || !(h.busy && h.busy()))
		}
		/** 完美：整個畫面一起凍住，算在這一拍的停頓裡 */
		function freeze(p, i) {
			if (!seen(p)) return
			const ms = Math.min(T.PERFECT_FREEZE, stopOf(p, i) || T.PERFECT_FREEZE)
			clock.freeze(ms)
			p.ate = p.ate || []
			p.ate[i] = ms
		}
		function strike(p, i) {
			p.struck = p.struck || []
			p.struck[i] = gradeAt(p, i)
		}
		function impact(p, grade) {
			p.grade = grade
			p.impactT = p.t
			if (grade === 'perfect' && !p.live) freeze(p, 0)
			strike(p, 0)
			if (h.onImpact) h.onImpact(p, p.act)
		}
		return d
	}

	// ── 時間軸取樣（stageRig 座標；英雄位移相對於自己的陣位）──
	const CONTACT_Z = -2.75
	const MOVE_LEAP = 0.75 // 專屬動作的騰空高度：太高收招會掉出鏡頭
	function heroContact(home, style, post) {
		if (style === 'shove' && post) {
			// 站到石柱靠自己這一側，伸手就推得到
			const d = Math.hypot(home.x - post.x, home.z - post.z) || 1,
				k = Math.min(1, 1.05 / d)
			return { x: post.x + (home.x - post.x) * k, y: 0, z: post.z + (home.z - post.z) * k }
		}
		// 橋外的地都不大：留在原地出手，只微微上前
		const off = space().offLedge(home)
		if (off && style !== 'melee') return { x: home.x * 0.98, y: 0, z: home.z - 0.2 }
		if (style === 'ranged') return { x: home.x * 0.92, y: 0, z: Math.max(-1.9, home.z - 0.55) }
		if (style === 'support') return { x: home.x * 0.8, y: 0, z: Math.max(-1.9, home.z - 1.0) }
		return { x: home.x * 0.45, y: 1.55, z: CONTACT_Z }
	}
	/** 這一招出手時站在哪 */
	function contactOf(p, home) {
		const mv = moveOf(kindOf(p), p.card)
		return mv && mv.planted ? { x: home.x, y: 0, z: home.z } : heroContact(home, p.style, p.post)
	}
	function windupPos(home, c, k, melee) {
		if (!melee) {
			const e = smooth(0, 0.55, k)
			return { x: lerp(home.x, c.x, e), y: 0, z: lerp(home.z, c.z, e) }
		}
		const back = smooth(0, 0.18, k) * (1 - smooth(0.18, 0.4, k)) * 0.3
		const e = smooth(0.2, 1, k)
		return { x: lerp(home.x, c.x, e), y: c.y * smooth(0.55, 1, k), z: lerp(home.z, c.z, e) + back }
	}
	/** 專屬動作的近戰：落地、把收招演完，再滑回陣位 */
	function recoverHeavy(home, c, q, last) {
		const e = smooth(620, 1030, q - (last || 0))
		return { x: lerp(c.x, home.x, e), y: c.y * (1 - smooth(30, 230, q)), z: lerp(c.z, home.z, e) }
	}
	function recoverPos(home, c, q, melee, back) {
		if (!melee) {
			const e = smooth(back ? back[0] : 480, back ? back[1] : 980, q)
			return { x: lerp(c.x, home.x, e), y: 0, z: lerp(c.z, home.z, e) }
		}
		const e = smooth(400, 960, q)
		const hop = Math.sin(clamp((q - 400) / 560, 0, 1) * Math.PI) * 0.55
		return {
			x: lerp(c.x, home.x, e),
			y: c.y * (1 - smooth(110, 400, q)) + hop,
			z: lerp(c.z, home.z, e),
		}
	}
	/** 英雄位置與動作；p 為 perf，home 為陣位 */
	function heroPose(p, home) {
		const melee = p.style === 'melee'
		const mv = moveOf(kindOf(p), p.card),
			body = mv ? 0.3 : 1 // 專屬動作自帶身體前傾
		const c = contactOf(p, home),
			start = home
		if (mv && melee) c.y = mv.leap === undefined ? MOVE_LEAP : mv.leap
		const last = lastBeat(p),
			clip = mv ? mv.clip : p.style === 'support' ? 'Cast' : 'Attack'
		const raise = clip === 'Attack' ? 0.233 : 0.3,
			contact = clip === 'Attack' ? 0.433 : 0.36
		if (p.impactT === null) {
			const k = windOf(p).k
			const pos = windupPos(start, c, k, melee)
			return {
				pos,
				clip,
				clipT: mv ? swingT(mv, k) : lerp(0.033, raise, smooth(0.1, 0.75, k)),
				lean:
					body *
					(melee
						? smooth(0.15, 0.5, k) * 0.42
						: p.style === 'shove'
							? smooth(0.4, 0.9, k) * 0.3
							: 0),
				snap: false,
				dash: melee && k > 0.12 && k < 0.98,
			}
		}
		const q = p.t - p.impactT,
			hq = heldAt(p, q),
			hitK = windOf(Object.assign({}, p, { t: p.impactT })).k
		if (p.abort) {
			const from = windupPos(start, c, hitK, melee),
				e = smooth(0, 420, q)
			return {
				pos: { x: lerp(from.x, home.x, e), y: from.y * (1 - e), z: lerp(from.z, home.z, e) },
				clip: null,
				clipT: 0,
				lean: 0,
				snap: false,
				dash: false,
			}
		}
		// 提早按（含失誤）時從當下位置 60ms 內補到接觸點
		const from = windupPos(start, c, hitK, melee)
		const land =
				mv && melee
					? recoverHeavy(home, c, hq, last)
					: recoverPos(home, c, melee ? hq : hq - last, melee, mv && mv.back),
			snapK = smooth(0, 60, q + 20)
		return {
			pos: {
				x: lerp(from.x, land.x, snapK),
				y: lerp(from.y, land.y, snapK),
				z: lerp(from.z, land.z, snapK),
			},
			clip: q < (mv ? (mv.end - mv.contact) * 1000 : 760) ? clip : null,
			clipT: mv ? Math.min(mv.end, mv.contact + hq / 1000) : Math.min(0.8, contact + hq * 0.0006),
			lean: melee
				? body *
					(0.3 * (1 - smooth(60, 380, hq)) -
						0.16 * Math.sin(clamp((hq - 400) / 560, 0, 1) * Math.PI))
				: 0,
			snap: q < 40,
			dash: melee && (mv ? q > 660 + last && q < 960 + last : q > 430 && q < 800),
		}
	}
	// ── 鏡位 ──  座標為 stageRig 局部；英雄面向 -z（霸王）
	const HEAD = { x: 0, y: 7.2, z: -5.6 } // 霸王的頭
	/** 繞著 c 取景：yaw 0＝正面，90＝側面，180＝背後；s＝拍哪一側 */
	function around(c, yaw, dist, y, s) {
		const a = (yaw * Math.PI) / 180
		return { x: c.x + Math.sin(a) * dist * s, y: c.y + y, z: c.z - Math.cos(a) * dist }
	}
	/** 把點投影到畫面（-1..1），供構圖與測試使用 */
	function project(cam, pt, aspect) {
		const fx = cam.look.x - cam.pos.x,
			fy = cam.look.y - cam.pos.y,
			fz = cam.look.z - cam.pos.z,
			fl = Math.hypot(fx, fy, fz)
		const f = [fx / fl, fy / fl, fz / fl],
			rl = Math.hypot(f[2], f[0]),
			r = [-f[2] / rl, 0, f[0] / rl]
		const u = [r[1] * f[2] - r[2] * f[1], r[2] * f[0] - r[0] * f[2], r[0] * f[1] - r[1] * f[0]]
		const d = [pt.x - cam.pos.x, pt.y - cam.pos.y, pt.z - cam.pos.z],
			dot = (a) => a[0] * d[0] + a[1] * d[1] + a[2] * d[2]
		const w = dot(f),
			t = Math.tan((cam.fov * Math.PI) / 360)
		return { x: dot(r) / (w * t * aspect), y: dot(u) / (w * t), w }
	}
	/** 由機位與構圖反推視線：讓 anchor 落在畫面的 n（-1..1） */
	function frame(pos, anchor, n, fov, aspect) {
		const tv = Math.tan((fov * Math.PI) / 360),
			dx = anchor.x - pos.x,
			dy = anchor.y - pos.y,
			dz = anchor.z - pos.z
		let yaw = Math.atan2(dx, -dz),
			pit = Math.atan2(dy, Math.hypot(dx, dz)),
			look = null
		for (let i = 0; i < 9; i++) {
			look = {
				x: pos.x + Math.sin(yaw) * Math.cos(pit) * 10,
				y: pos.y + Math.sin(pit) * 10,
				z: pos.z - Math.cos(yaw) * Math.cos(pit) * 10,
			}
			if (i === 8) break
			const s = project({ pos, look, fov }, anchor, aspect)
			yaw += ((s.x - n[0]) * tv * aspect * 0.9) / Math.max(0.4, Math.cos(pit))
			pit = clamp(pit + (s.y - n[1]) * tv * 0.9, -1.2, 1.2)
		}
		return look
	}
	function segDist(a, b, p) {
		const dx = b.x - a.x,
			dz = b.z - a.z,
			k = clamp(((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz), 0, 1)
		return Math.hypot(a.x + dx * k - p.x, a.z + dz * k - p.z)
	}
	/**
	 * 選招鏡位：側後 3/4，英雄在一側、霸王連頭在另一側。blocks：[{x, z, r}] 石柱與隊友。
	 * dir：霸王與選單展開的方向（1＝畫面右側）
	 */
	/** human：對手跟人差不多大，不必壓低視線仰看 */
	function menuCam(home, aspect, human = false) {
		// 英雄在左、霸王在右；擋到的隊友與石柱由畫面淡出，不換邊。站在橋外右側時霸王在左手邊，整個鏡像
		const narrow = aspect < 1.05,
			flip = home.x > space().ledge ? -1 : 1,
			side = flip < 0 || home.x < -1 ? -1 : home.x > 1 ? 1 : 0
		// 岩肩緊貼霸王側面：退到英雄正後方、壓低視線，才看得到他的臉
		const shoulder = space().offLedge(home) && home.z < 0
		const az = shoulder ? 166 : (narrow ? [160, 148, 128] : [128, 118, 124])[side + 1],
			// 越靠近他越要仰頭：放寬視角、英雄往下移，臉才不會頂到血條
			near = shoulder || human ? 0 : clamp((1.2 - home.z) / 2.2, 0, 1),
			// 站在後面兩塊地時橫向角度大：退到更正後方，畫面不夠寬也裝得下他
			deep = space().offLedge(home) && home.z > 3 ? clamp(1.9 - aspect, 0.12, 0.6) : 0,
			fov = (narrow ? 72 : shoulder ? 66 : human ? 46 : 56) + near * 9
		const pos = around(
			{ x: home.x, y: 0.35, z: home.z },
			az + deep * 45,
			narrow ? 3.5 : 3.6,
			0.5,
			flip,
		)
		pos.x = Math.min(pos.x, space().menuCap(home))
		return {
			pos,
			look: frame(
				pos,
				{ x: home.x, y: 1.55, z: home.z },
				narrow
					? [-0.46 * flip, 0.05 - near * 0.12]
					: [-0.5 * flip, (shoulder ? -0.46 : human ? -0.02 : -0.25) - near * 0.18],
				fov,
				aspect,
			),
			fov,
			roll: 0,
			dir: flip,
		}
	}

	// ── 進攻分鏡 ──
	// a 蓄力特寫 → b 側後同框衝刺（一路留到霸王受擊）→ c 正面收招。角度為方位：0＝在霸王那側正對英雄，正值＝+x 側。
	// 騎士每招都會扭身，左右鏡像會拍到披風，所以 az 依胸口朝向逐招指定，第一個可用的優先，其餘為石柱或牆面擋住時的備案。
	const CUT = 0.42 // a 切 b 的時刻（出招進度）；之後到命中不再切鏡，留給玩家看判定圈
	const HOLD = 350 // 命中後先停在 b 鏡，等霸王甩出的手收回再切正面
	const SIDE_B = [
		[112, 122],
		[-112, -122],
	]
	const SHOTS = {
		steady: {
			a: {
				az: [
					[54, 62],
					[112, 104],
					[14, 20],
				],
				d: [2.3, 1.9],
				y: 0.75,
				fov: 46,
			},
			b: { az: SIDE_B, d: [3.9, 3.9], y: 0.75, fov: 56 },
			c: { az: [[62, 54]], d: [2.35, 2.25], y: 0.75, fov: 54 },
		},
		power: {
			a: {
				az: [
					[34, 22],
					[-10, -18],
					[92, 84],
				],
				d: [2.2, 1.9],
				y: 0.1,
				fov: 54,
			},
			b: { az: SIDE_B, d: [4.0, 3.8], y: 0.4, fov: 58 },
			c: { az: [[30, 40]], d: [2.4, 2.3], y: 0.35, fov: 56 },
		},
		smash: {
			a: {
				az: [
					[-62, -46],
					[-12, -20],
					[-112, -104],
				],
				d: [2.6, 2.1],
				y: 0.55,
				fov: 48,
			},
			b: { az: SIDE_B, d: [4.1, 3.9], y: 1.3, fov: 56 },
			c: { az: [[62, 52]], d: [2.7, 2.6], y: 0.6, fov: 54 },
		},
		guard: {
			a: {
				az: [
					[24, 14],
					[-34, -20],
				],
				d: [2.4, 2.1],
				y: 0.45,
				fov: 48,
			},
			b: {
				az: [
					[20, 44],
					[-26, -46],
				],
				d: [2.6, 3.2],
				y: 0.5,
				fov: 52,
			},
			c: {
				az: [
					[44, 76],
					[-46, -66],
				],
				d: [3.2, 4.0],
				y: 0.5,
				fov: 52,
			},
		},
		rally: {
			a: {
				az: [
					[44, 24],
					[-14, -6],
					[96, 88],
				],
				d: [2.5, 2.2],
				y: 0.15,
				fov: 54,
			},
			b: {
				az: [
					[24, 54],
					[-6, -20],
				],
				d: [2.6, 3.3],
				y: 0.1,
				fov: 58,
			},
			c: {
				az: [
					[54, 78],
					[-20, -58],
				],
				d: [3.3, 4.0],
				y: 0.1,
				fov: 58,
			},
		},
		topple: {
			a: { az: [[122, 116]], d: [2.5, 2.5], y: 0.7, fov: 50 },
			b: { az: [[116, 124]], d: [3.2, 3.5], y: 0.9, fov: 56 },
			c: { az: [[124, 116]], d: [3.5, 3.6], y: 0.9, fov: 56 },
		},
		// 還沒有專屬動作的近戰英雄：站姿較正、武器較高，鏡頭放遠一點
		plain: {
			a: {
				az: [
					[38, 28],
					[-38, -28],
				],
				d: [3.0, 2.7],
				y: 0.6,
				fov: 52,
			},
			b: { az: SIDE_B, d: [3.9, 3.9], y: 0.75, fov: 56 },
			c: { az: [[52, 42]], d: [3.2, 3.0], y: 0.6, fov: 56 },
		},
		ranged: {
			a: {
				az: [
					[36, 24],
					[-36, -24],
				],
				d: [2.2, 1.9],
				y: 0.9,
				fov: 46,
			},
			b: {
				az: [
					[128, 112],
					[-128, -112],
				],
				d: [3.1, 3.0],
				y: 0.9,
				fov: 56,
			},
			c: {
				az: [
					[66, 50],
					[-66, -50],
				],
				d: [2.7, 2.6],
				y: 0.9,
				fov: 54,
			},
		},
	}
	/** 站在岩肩、高台上時，機位可以跟著往外；數字由場地空間給 */
	const edgeOf = (home) => space().edge(home)
	/** 從備選方位挑一個：不撞牆、石柱不擋在鏡頭與英雄之間。只看定值，同一鏡內不會換邊 */
	function pickAz(g, spots, far, pillar) {
		const post = pillar || null
		let best = g.az[0],
			low = Infinity
		g.az.forEach((az, i) => {
			let cost = i * 0.3
			for (const c of spots)
				for (const n of [0, 1]) {
					const e = around(c, az[n], g.d[n] * far, 0, 1)
					cost +=
						Math.max(0, Math.abs(e.x) - edgeOf(spots[0])) * 0.6 +
						(post
							? Math.max(0, 0.95 - segDist(e, c, post)) * 5 +
								Math.max(0, 1.4 - Math.hypot(e.x - post.x, e.z - post.z)) * 3
							: 0)
				}
			if (cost < low) {
				low = cost
				best = az
			}
		})
		return best
	}
	// ── 逐招分鏡：TAKES[角色][招式]，沒列的招式走 SHOTS ──  英雄在左、霸王在右，機位都在 +x 側
	// 每顆鏡頭是一串關鍵格，at：'k'＝蓄力進度、'q'＝最後一下命中後的毫秒；同一顆鏡頭內機位在世界座標裡連續移動
	// az／azN：方位（寬／窄螢幕），d 距離，y 高度，n 英雄胸口在畫面的位置，follow：跟著人走的比例（0＝釘在命中點），party：命中後隊友也入鏡，r：右路往側面收的比例（預設 0.45；越大越能避開霸王甩出的手）
	const TAKES = {
		// 騎士：一鏡到底，側面跟著衝，三刀打完才推近
		0: {
			steady: [
				{
					id: 'a',
					until: null,
					keys: [
						{ at: ['k', 0], az: 58, azN: 44, d: 2.4, y: 0.7, fov: 46, n: [-0.3, -0.1] },
						{ at: ['k', 0.74], az: 110, azN: 126, d: 3.8, y: 0.3, fov: 60, n: [-0.46, -0.42] },
						{ at: ['q', 130], az: 110, azN: 126, d: 3.7, y: 0.3, fov: 59, n: [-0.46, -0.4] },
						{ at: ['q', 620], az: 100, azN: 112, d: 2.9, y: 0.6, fov: 50, n: [-0.4, -0.18] },
					],
				},
			],
			// 斷空斬：低角度仰拍舉劍，切到側面停住不動，劈下後才推近
			power: [
				{
					id: 'a',
					until: 0.4,
					keys: [
						{ at: ['k', 0], az: 36, azN: 30, d: 2.7, y: 0.25, fov: 52, n: [-0.26, -0.3] },
						{ at: ['k', 0.4], az: 28, azN: 24, d: 2.5, y: 0.05, fov: 54, n: [-0.26, -0.36] },
					],
				},
				{
					id: 'b',
					until: null,
					keys: [
						{
							at: ['k', 0.4],
							az: 104,
							azN: 122,
							r: 0.5,
							d: 4.1,
							y: 0.2,
							fov: 62,
							n: [-0.46, -0.5],
						},
						{
							at: ['q', 160],
							az: 106,
							azN: 122,
							r: 0.95,
							d: 4.0,
							y: 0.2,
							fov: 62,
							n: [-0.44, -0.42],
						},
						{ at: ['q', 620], az: 74, azN: 78, d: 2.9, y: 0.35, fov: 52, n: [-0.38, -0.12] },
					],
				},
			],
			// 旋身碎擊：正面看他沉身，切到低位側面跟著掃，第二下砸地後停在腳邊
			smash: [
				{
					id: 'a',
					until: 0.46,
					open: [
						{ az: 60, azN: 52, d: 2.3, y: 0.55, fov: 52, n: [-0.3, -0.12] },
						{ az: 64, azN: 56, d: 2.15, y: 0.4, fov: 52, n: [-0.3, -0.14] },
					],
					keys: [
						{ at: ['k', 0], az: 56, azN: 52, d: 2.7, y: 0.55, fov: 48, n: [-0.3, -0.12] },
						{ at: ['k', 0.46], az: 60, azN: 56, d: 2.4, y: 0.3, fov: 48, n: [-0.3, -0.16] },
					],
				},
				{
					id: 'b',
					until: null,
					keys: [
						{
							at: ['k', 0.46],
							az: 116,
							azN: 132,
							r: 0.75,
							d: 3.9,
							y: 0.1,
							fov: 60,
							n: [-0.46, -0.44],
						},
						{
							at: ['q', 120],
							az: 108,
							azN: 122,
							r: 1.1,
							d: 3.7,
							y: 0.1,
							fov: 62,
							n: [-0.42, -0.42],
						},
						{ at: ['q', 640], az: 78, azN: 84, d: 3.0, y: 0.2, fov: 54, n: [-0.38, -0.2] },
					],
				},
			],
			// 鐵壁：從側面看劍落到地裡，劍在前、石楔在後都要看得到；裂縫往外跑時一路後拉，把隊伍收進來
			guard: [
				{
					id: 'a',
					until: null,
					party: true,
					keys: [
						{ at: ['k', 0], az: 44, azN: 34, d: 2.9, y: 0.9, fov: 46, n: [-0.2, -0.08] },
						{ at: ['q', 0], az: 64, azN: 40, d: 4.1, y: 1.25, fov: 46, n: [-0.08, 0.2] },
						{ at: ['q', 200], az: 72, azN: 44, d: 4.2, y: 1.4, fov: 46, n: [-0.04, 0.2] },
						{ at: ['q', 620], az: 88, azN: 48, d: 4.8, y: 2.1, fov: 50, n: [0, 0.16] },
					],
				},
			],
			// 戰吼：貼地仰拍吸氣，舉劍瞬間鏡頭彈開，隊伍一起入鏡
			rally: [
				{
					id: 'a',
					until: null,
					party: true,
					keys: [
						{ at: ['k', 0], az: 26, azN: 22, d: 2.5, y: 0.3, fov: 48, n: [-0.18, -0.2] },
						{ at: ['k', 0.84], az: 18, azN: 16, d: 2.2, y: 0.05, fov: 50, n: [-0.14, -0.3] },
						{ at: ['q', 260], az: 16, azN: 14, d: 3.7, y: 0.2, fov: 58, n: [-0.06, -0.34] },
						{ at: ['q', 800], az: 10, azN: 10, d: 4.0, y: 0.35, fov: 58, n: [-0.04, -0.34] },
					],
				},
			],
		},
		// 法師：慢慢靠近聚光的手，切到身後看光飛出去
		1: {
			steady: [
				{
					id: 'a',
					until: 0.46,
					keys: [
						{ at: ['k', 0], az: 40, azN: 36, d: 2.8, y: 0.9, fov: 46, n: [-0.28, -0.12] },
						{ at: ['k', 0.46], az: 48, azN: 42, d: 2.5, y: 0.8, fov: 44, n: [-0.28, -0.1] },
					],
				},
				{
					id: 'b',
					until: null,
					keys: [
						{ at: ['k', 0.46], az: 124, azN: 148, d: 3.5, y: 0.5, fov: 56, n: [-0.5, -0.32] },
						{ at: ['q', 0], az: 122, azN: 146, d: 3.35, y: 0.45, fov: 60, n: [-0.5, -0.34] },
						{ at: ['q', 420], az: 122, azN: 122, d: 3.0, y: 0.6, fov: 54, n: [-0.48, -0.28] },
					],
				},
			],
			// 指星：仰拍舉到天上的手指，切到肩後看光束貫穿
			power: [
				{
					id: 'a',
					until: 0.5,
					open: [
						{ az: 48, azN: 42, d: 2.3, y: 0.4, fov: 52, n: [-0.28, -0.14] },
						{ az: 52, azN: 46, d: 2.15, y: 0.2, fov: 52, n: [-0.28, -0.18] },
					],
					keys: [
						{ at: ['k', 0], az: 52, azN: 44, d: 2.8, y: 0.4, fov: 50, n: [-0.26, -0.24] },
						{ at: ['k', 0.5], az: 44, azN: 38, d: 2.4, y: 0.15, fov: 54, n: [-0.26, -0.4] },
					],
				},
				{
					id: 'b',
					until: null,
					keys: [
						{ at: ['k', 0.5], az: 116, azN: 140, d: 3.7, y: 0.4, fov: 60, n: [-0.5, -0.36] },
						{ at: ['q', 60], az: 114, azN: 138, d: 3.5, y: 0.4, fov: 62, n: [-0.5, -0.36] },
						{ at: ['q', 560], az: 106, azN: 122, d: 3.0, y: 0.5, fov: 54, n: [-0.46, -0.26] },
					],
				},
			],
			// 天墜：壓低仰拍，留出整片天空給隕石
			smash: [
				{
					id: 'a',
					until: 0.42,
					keys: [
						{ at: ['k', 0], az: 40, azN: 34, d: 3.1, y: 0.2, fov: 54, n: [-0.26, -0.3] },
						{ at: ['k', 0.42], az: 34, azN: 30, d: 2.9, y: 0.05, fov: 56, n: [-0.26, -0.36] },
					],
				},
				{
					id: 'b',
					until: null,
					keys: [
						{ at: ['k', 0.42], az: 128, azN: 146, d: 4.2, y: 0.1, fov: 66, n: [-0.5, -0.5] },
						{ at: ['q', 60], az: 124, azN: 136, d: 4.0, y: 0.1, fov: 67, n: [-0.5, -0.5] },
						{ at: ['q', 620], az: 104, azN: 102, d: 3.3, y: 0.25, fov: 58, n: [-0.48, -0.36] },
					],
				},
			],
			// 冰霜緩刀：近看杖落地，再拉開看寒氣鋪向隊伍
			guard: [
				{
					id: 'a',
					until: null,
					party: true,
					keys: [
						{ at: ['k', 0], az: 38, azN: 32, d: 2.8, y: 0.6, fov: 48, n: [-0.24, -0.14] },
						{ at: ['q', 0], az: 40, azN: 34, d: 2.6, y: 0.35, fov: 50, n: [-0.24, -0.2] },
						{ at: ['q', 620], az: 50, azN: 40, d: 4.3, y: 1.2, fov: 56, n: [-0.18, -0.3] },
					],
				},
			],
			// 祈喚：跟著她俯身、再跟著她起身仰望
			rally: [
				{
					id: 'a',
					until: null,
					party: true,
					keys: [
						{ at: ['k', 0], az: 40, azN: 32, d: 2.7, y: 0.7, fov: 48, n: [-0.22, -0.1] },
						{ at: ['k', 0.86], az: 36, azN: 30, d: 2.5, y: 0.45, fov: 48, n: [-0.22, -0.14] },
						{ at: ['q', 120], az: 26, azN: 22, d: 3.4, y: 0.1, fov: 58, n: [-0.12, -0.36] },
						{ at: ['q', 700], az: 18, azN: 16, d: 4.0, y: 0.3, fov: 58, n: [-0.08, -0.34] },
					],
				},
			],
		},
		// 弓手：近側面長鏡頭，靜止；放箭瞬間鏡頭收緊
		2: {
			steady: [
				{
					id: 'a',
					until: 0.46,
					keys: [
						{ at: ['k', 0], az: 80, azN: 66, d: 2.9, y: 1.1, fov: 42, n: [-0.36, -0.08] },
						{ at: ['k', 0.46], az: 76, azN: 62, d: 2.65, y: 1.05, fov: 40, n: [-0.34, -0.08] },
					],
				},
				{
					id: 'b',
					until: null,
					keys: [
						{ at: ['k', 0.46], az: 146, azN: 158, d: 3.0, y: 0.9, fov: 60, n: [-0.52, -0.32] },
						{ at: ['q', -180], az: 146, azN: 158, d: 3.0, y: 0.9, fov: 60, n: [-0.52, -0.32] },
						{ at: ['q', -40], az: 146, azN: 158, d: 2.95, y: 0.9, fov: 50, n: [-0.5, -0.3] },
						{ at: ['q', 700], az: 148, azN: 159, d: 2.8, y: 0.9, fov: 52, n: [-0.5, -0.28] },
					],
				},
			],
			// 滿弦：貼近拉弓的手，慢慢推近；放箭切到箭後方
			power: [
				{
					id: 'a',
					until: 0.62,
					open: [
						{ az: 48, azN: 42, d: 2.3, y: 0.5, fov: 52, n: [-0.28, -0.14] },
						{ az: 52, azN: 46, d: 2.15, y: 0.5, fov: 52, n: [-0.28, -0.18] },
					],
					keys: [
						{ at: ['k', 0], az: 72, azN: 60, d: 2.9, y: 0.5, fov: 44, n: [-0.32, -0.1] },
						{ at: ['k', 0.62], az: 58, azN: 50, d: 2.1, y: 0.6, fov: 42, n: [-0.26, -0.06] },
					],
				},
				{
					id: 'b',
					until: null,
					keys: [
						{ at: ['k', 0.62], az: 132, azN: 150, d: 3.4, y: 0.25, fov: 60, n: [-0.52, -0.42] },
						{ at: ['q', 40], az: 128, azN: 146, d: 3.6, y: 0.25, fov: 64, n: [-0.52, -0.42] },
						{ at: ['q', 600], az: 118, azN: 130, d: 3.0, y: 0.35, fov: 54, n: [-0.48, -0.3] },
					],
				},
			],
			// 連珠箭：側面看他沉下重心拉滿，切到肩後，三箭一路往前推
			smash: [
				{
					id: 'a',
					until: 0.34,
					open: [
						{ az: 48, azN: 42, d: 2.3, y: 0.4, fov: 52, n: [-0.28, -0.14] },
						{ az: 52, azN: 46, d: 2.15, y: 0.3, fov: 52, n: [-0.28, -0.18] },
					],
					keys: [
						{ at: ['k', 0], az: 62, azN: 52, d: 2.7, y: 0.5, fov: 48, n: [-0.3, -0.16] },
						{ at: ['k', 0.34], az: 58, azN: 48, d: 2.4, y: 0.4, fov: 48, n: [-0.3, -0.2] },
					],
				},
				{
					id: 'b',
					until: null,
					keys: [
						{ at: ['k', 0.34], az: 126, azN: 146, d: 3.6, y: 0.4, fov: 56, n: [-0.5, -0.34] },
						{ at: ['q', -500], az: 130, azN: 148, d: 3.3, y: 0.4, fov: 54, n: [-0.5, -0.34] },
						{ at: ['q', 0], az: 134, azN: 150, d: 2.8, y: 0.45, fov: 50, n: [-0.48, -0.3] },
						{ at: ['q', 560], az: 118, azN: 130, d: 2.9, y: 0.45, fov: 50, n: [-0.46, -0.24] },
					],
				},
			],
			// 煙幕：俯看箭釘地面，煙起之後拉開
			guard: [
				{
					id: 'a',
					until: null,
					party: true,
					open: [
						{ az: 48, azN: 42, d: 2.3, y: 0.8, fov: 52, n: [-0.28, -0.14] },
						{ az: 52, azN: 46, d: 2.15, y: 0.7, fov: 52, n: [-0.28, -0.18] },
					],
					keys: [
						{ at: ['k', 0], az: 56, azN: 46, d: 2.8, y: 0.9, fov: 48, n: [-0.26, -0.1] },
						{ at: ['q', 0], az: 50, azN: 42, d: 2.8, y: 0.8, fov: 50, n: [-0.26, -0.1] },
						{ at: ['q', 620], az: 48, azN: 38, d: 4.4, y: 0.6, fov: 56, n: [-0.18, -0.28] },
					],
				},
			],
			// 信號箭：仰拍，箭升空時鏡頭跟著抬，炸開時隊伍在下方
			rally: [
				{
					id: 'a',
					until: null,
					party: true,
					keys: [
						{ at: ['k', 0], az: 46, azN: 38, d: 2.8, y: 0.5, fov: 50, n: [-0.24, -0.22] },
						{ at: ['k', 0.86], az: 36, azN: 30, d: 2.7, y: 0.1, fov: 56, n: [-0.2, -0.42] },
						{ at: ['q', 0], az: 28, azN: 24, d: 3.8, y: 0.05, fov: 64, n: [-0.12, -0.52] },
						{ at: ['q', 700], az: 20, azN: 18, d: 4.1, y: 0.2, fov: 62, n: [-0.08, -0.46] },
					],
				},
			],
		},
		// 聖騎士：貼地仰拍正面，切到低位釘住，看他整個人撞進畫面
		3: {
			steady: [
				{
					id: 'a',
					until: 0.58,
					keys: [
						{ at: ['k', 0], az: 30, azN: 26, d: 3.0, y: 0.1, fov: 50, n: [-0.24, -0.18] },
						{ at: ['k', 0.58], az: 24, azN: 20, d: 2.8, y: 0.1, fov: 50, n: [-0.24, -0.2] },
					],
				},
				{
					id: 'b',
					until: null,
					follow: 0.7,
					keys: [
						{ at: ['k', 0.58], az: 120, azN: 134, d: 4.0, y: 0.05, fov: 62, n: [-0.42, -0.52] },
						{ at: ['q', 520], az: 120, azN: 134, d: 3.9, y: 0.05, fov: 60, n: [-0.42, -0.5] },
					],
				},
			],
			// 審判：仰拍錘頭一段段亮起，切到側面看光柱砸落
			power: [
				{
					id: 'a',
					until: 0.55,
					keys: [
						{ at: ['k', 0], az: 40, azN: 34, d: 2.9, y: 0.2, fov: 52, n: [-0.26, -0.32] },
						{ at: ['k', 0.55], az: 34, azN: 28, d: 2.7, y: 0.05, fov: 56, n: [-0.26, -0.42] },
					],
				},
				{
					id: 'b',
					until: null,
					keys: [
						{
							at: ['k', 0.55],
							az: 98,
							azN: 118,
							r: 0.5,
							d: 4.4,
							y: 0.35,
							fov: 62,
							n: [-0.46, -0.42],
						},
						{
							at: ['q', 120],
							az: 100,
							azN: 118,
							r: 0.9,
							d: 4.2,
							y: 0.3,
							fov: 62,
							n: [-0.44, -0.42],
						},
						{ at: ['q', 620], az: 88, azN: 94, d: 2.9, y: 0.5, fov: 54, n: [-0.4, -0.2] },
					],
				},
			],
			// 天槌：拉遠，讓巨錘整支入鏡，砸下時往前推
			smash: [
				{
					id: 'a',
					until: 0.5,
					open: [
						{ az: 48, azN: 42, d: 2.3, y: 0.4, fov: 52, n: [-0.28, -0.14] },
						{ az: 52, azN: 46, d: 2.15, y: 0.2, fov: 52, n: [-0.28, -0.18] },
					],
					keys: [
						{ at: ['k', 0], az: 54, azN: 48, d: 3.1, y: 0.4, fov: 50, n: [-0.28, -0.16] },
						{ at: ['k', 0.5], az: 46, azN: 40, d: 2.9, y: 0.1, fov: 54, n: [-0.26, -0.36] },
					],
				},
				{
					id: 'b',
					until: null,
					keys: [
						{
							at: ['k', 0.5],
							az: 118,
							azN: 134,
							r: 0.6,
							d: 4.8,
							y: 0.1,
							fov: 68,
							n: [-0.48, -0.52],
						},
						{
							at: ['q', 80],
							az: 114,
							azN: 130,
							r: 0.9,
							d: 4.6,
							y: 0.1,
							fov: 68,
							n: [-0.46, -0.52],
						},
						{ at: ['q', 640], az: 92, azN: 100, d: 3.4, y: 0.3, fov: 58, n: [-0.42, -0.3] },
					],
				},
			],
			// 聖盾：平視盾面舉起，砸地時壓低，最後拉開
			guard: [
				{
					id: 'a',
					until: null,
					party: true,
					keys: [
						{ at: ['k', 0], az: 40, azN: 34, d: 2.9, y: 0.7, fov: 48, n: [-0.24, -0.12] },
						{ at: ['q', 0], az: 34, azN: 28, d: 2.7, y: 0.15, fov: 52, n: [-0.22, -0.24] },
						{ at: ['q', 620], az: 46, azN: 36, d: 4.4, y: 1.2, fov: 56, n: [-0.14, -0.3] },
					],
				},
			],
			// 聖誓：近看錘敲盾，三下一下比一下退，舉錘時全隊入鏡
			rally: [
				{
					id: 'a',
					until: null,
					party: true,
					keys: [
						{ at: ['k', 0], az: 44, azN: 36, d: 3.1, y: 0.7, fov: 50, n: [-0.24, -0.2] },
						{ at: ['k', 0.86], az: 40, azN: 32, d: 2.8, y: 0.5, fov: 52, n: [-0.22, -0.24] },
						{ at: ['q', 0], az: 32, azN: 26, d: 3.0, y: 0.3, fov: 54, n: [-0.16, -0.24] },
						{ at: ['q', 420], az: 22, azN: 20, d: 4.0, y: 0.2, fov: 60, n: [-0.08, -0.38] },
					],
				},
			],
		},
	}
	function takesOf(kind, card) {
		return (TAKES[kind] && TAKES[kind][card]) || null
	}
	/** 右路或石柱擋住 +x 側時，開場改用偏正面的機位；胸口不朝正面的招式用 take.open 另外指定 */
	const PLAIN_OPEN = [
		{ az: -10, azN: -10, d: 2.7, y: 0.5, fov: 48, n: [-0.22, -0.1] },
		{ az: -16, azN: -16, d: 2.45, y: 0.5, fov: 46, n: [-0.22, -0.1] },
	]
	/** 兩個關鍵格之間的機位與構圖；c：環繞中心，anchor：要放在畫面 n 處的點 */
	function keyed(a0, b0, e, c, anchor, home, narrow, aspect, wall, lens) {
		const a = lens ? lens(a0) : a0,
			b = lens ? lens(b0) : b0
		const place = (g) => {
			let az = narrow ? g.azN : g.az
			if (!wall && home.x > 1.2 && az > 92) az = 92 + (az - 92) * (g.r || 0.45) // 右路：機位往側面收，霸王才會留在畫面右邊
			const o = around(c, az, g.d * (narrow ? 1.1 : 1), g.y, 1)
			o.x = clamp(o.x, -edgeOf(home), wall || edgeOf(home))
			if (wall && az > 90 && o.x === wall)
				o.z = Math.max(o.z, c.z + Math.sqrt(Math.max(0, 11.5 - (o.x - c.x) * (o.x - c.x)))) // 被岩壁擋住就往後退，不貼著英雄
			if (wall && az <= 90 && o.x === wall) {
				const d = g.d * (narrow ? 1.1 : 1)
				o.z = Math.min(o.z, c.z - Math.sqrt(Math.max(0, d * d - (o.x - c.x) * (o.x - c.x))))
			} // 正面鏡頭則繞到前方，維持原距離
			o.z = Math.max(o.z, CONTACT_Z - 1.05)
			// 場邊兩塊地後面就是牆：被推回來的機位改往旁邊讓，不貼到臉上
			if (space().offLedge(home)) {
				const dz = o.z - c.z,
					dx = o.x - c.x,
					room = Math.min(2.4, g.d)
				if (Math.hypot(dx, dz) < room)
					o.x = c.x + (dx < 0 ? -1 : 1) * Math.sqrt(Math.max(0, room * room - dz * dz))
			}
			if (space().offLedge(home) && o.z < 0.2)
				o.y = Math.max(o.y, 1.2 * smooth(2.2, 3.3, Math.abs(o.x))) // 岩肩比橋面高，機位不能沉到石板下
			if (!space().offLedge(home)) o.y = Math.max(o.y, 0.35 + 1.0 * smooth(3.1, 4.1, Math.abs(o.x))) // 場邊有矮牆，機位靠外就得抬高
			return o
		}
		const pa = place(a),
			pb = place(b),
			pos = { x: lerp(pa.x, pb.x, e), y: lerp(pa.y, pb.y, e), z: lerp(pa.z, pb.z, e) }
		// 場邊的兩個機位可能分在英雄兩側：直線會穿過他，改成繞過去
		if (space().offLedge(home)) {
			const dx = pos.x - anchor.x,
				dz = pos.z - anchor.z,
				d = Math.hypot(dx, dz) || 1,
				k = Math.max(1, 2.1 / d)
			pos.x = anchor.x + dx * k
			pos.z = Math.max(anchor.z + dz * k, CONTACT_Z - 1.6)
		}
		const fov = lerp(a.fov, b.fov, e) + (narrow ? 10 : 0),
			n = [lerp(a.n[0], b.n[0], e), lerp(a.n[1], b.n[1], e) * (narrow ? 0.55 : 1)]
		return { pos, fov, look: frame(pos, anchor, n, fov, aspect) }
	}
	function takeCam(p, home, heroPos, narrow, pillar, aspect) {
		const kind = kindOf(p),
			hit = p.impactT !== null,
			k = hit ? 1 : windOf(p).k,
			last = lastBeat(p),
			q = hit ? p.t - p.impactT - last : -last - 1000 * (1 - k)
		const mv = moveOf(kind, p.card),
			stands = p.style === 'ranged' && mv && mv.planted,
			list = stands ? ledged(takesOf(kind, p.card), home) : takesOf(kind, p.card),
			take = list.find((s) => s.until === null || (!hit && k < s.until)),
			ct = contactOf(p, home)
		const fol = take.follow === undefined ? 1 : take.follow,
			cx = hit ? ct.x : lerp(ct.x, heroPos.x, fol),
			cz = hit ? ct.z : lerp(ct.z, heroPos.z, fol)
		const c = { x: cx, y: 0.35, z: cz },
			post = pillar || null,
			far = 1
		let i = 0
		const past = (key) =>
			key.at[0] === 'k' ? hit || k >= key.at[1] : (hit || key.at[1] < 0) && q >= key.at[1]
		while (i < take.keys.length - 1 && past(take.keys[i + 1])) i++
		let a = take.keys[i],
			b = take.keys[Math.min(i + 1, take.keys.length - 1)]
		const first =
			take === list[0] &&
			!take.behind &&
			(home.x > 1.2 ||
				(post &&
					segDist(
						around(home, narrow ? list[0].keys[0].azN : list[0].keys[0].az, 2.8, 0, 1),
						home,
						post,
					) < 0.95))
		const open = take.open || PLAIN_OPEN
		if (first && a === take.keys[0]) a = Object.assign({}, open[0], { at: a.at })
		if (first && take.until !== null) b = Object.assign({}, open[1], { at: b.at })
		// 兩個關鍵格之間：同單位用自己的刻度，蓄力 → 命中以命中時刻銜接
		let e = 0
		if (a !== b && a.at[0] === b.at[0])
			e = clamp(((a.at[0] === 'k' ? k : q) - a.at[1]) / (b.at[1] - a.at[1]), 0, 1)
		else if (a !== b) e = hit ? 1 : clamp((k - a.at[1]) / (1 - a.at[1]), 0, 1)
		e = e * e * (3 - 2 * e)
		const anchor = {
			x: hit ? ct.x : heroPos.x,
			y: 0.35 + 1.2 + heroPos.y * 0.6,
			z: hit ? ct.z : heroPos.z,
		}
		if (fol < 1) {
			anchor.x = cx
			anchor.z = cz
		}
		const shot = keyed(a, b, e, c, anchor, home, narrow, aspect, undefined, p.lens),
			pos = shot.pos
		const end = T.POST - 120
		// 從英雄正面混合回後方會穿過他的身體，拍到一整片背：這種收尾直接切鏡
		const front = take.party || Math.abs(Math.atan2(pos.x - anchor.x, anchor.z - pos.z)) < 1.4
		return {
			w: front ? (q < end - 130 ? 1 : 0) : 1 - smooth(end - 260, end, q),
			shot: take.id,
			id: p.id + take.id,
			party: !!take.party && hit && q < T.POST - 380, // 蓄力特寫只拍主角，命中後隊友才入鏡
			yaw: (Math.atan2(pos.x - anchor.x, anchor.z - pos.z) * 180) / Math.PI,
			pos,
			look: shot.look,
			fov: shot.fov,
			roll:
				kind === 0 && hit && p.style === 'melee'
					? 0.045 * Math.exp(-Math.max(0, q + last) / 220)
					: 0,
		}
	}
	/** 進攻鏡位。同一 shot 內連續，只在 shot 改變時切鏡；pillar：石柱 x（沒有則 null） */
	function attackCam(p, home, heroPos, narrow, pillar, aspect) {
		if (takesOf(kindOf(p), p.card))
			return takeCam(p, home, heroPos, narrow, pillar, aspect || (narrow ? 0.66 : 1.8))
		const total = p.own ? T.QTE_TARGET : T.REMOTE_WINDUP,
			hit = p.impactT !== null,
			far = narrow ? 1.22 : 1
		const k = hit ? 1 : clamp(p.t / total, 0, 1),
			q = hit ? p.t - p.impactT : 0
		const set =
				SHOTS[
					p.style === 'ranged'
						? 'ranged'
						: p.style === 'melee' && !MOVES[kindOf(p)]
							? 'plain'
							: p.card
				] || SHOTS.steady,
			stay = p.style === 'support',
			melee = p.style === 'melee'
		const shot = hit && (stay || q >= HOLD) ? 'c' : !hit && k < CUT ? 'a' : 'b',
			g = set[shot],
			ct = contactOf(p, home)
		const e =
			shot === 'a'
				? k / CUT
				: shot === 'b'
					? smooth(CUT, 1, k)
					: stay
						? smooth(0, 760, q)
						: smooth(HOLD, 760, q)
		const c = { x: heroPos.x, y: 0.35 + heroPos.y * (shot === 'b' ? 0.6 : 0.85), z: heroPos.z }
		if (hit) {
			c.x = ct.x
			c.z = ct.z
		} // 收招時英雄後撤，鏡頭留在原地
		const az = pickAz(g, shot === 'a' ? [home] : shot === 'c' ? [ct] : [home, ct], far, pillar),
			yaw = lerp(az[0], az[1], e),
			side = yaw < 0 ? -1 : 1
		const pos = around(c, yaw, lerp(g.d[0], g.d[1], e) * far, g.y, 1)
		pos.z = Math.max(pos.z, CONTACT_Z - 1.05)
		pos.x = clamp(pos.x, -edgeOf(home), edgeOf(home)) // 不可鑽進霸王的袍子
		// 側拍把視線往霸王偏，兩人同框；正面特寫把英雄放在三分線上，不被判定圈蓋住臉
		const duo = shot === 'a' || (melee && shot === 'c') ? 0 : smooth(55, 105, Math.abs(yaw)),
			third = (narrow ? 0.12 : 0.46) * (1 - duo) * side,
			a = (yaw * Math.PI) / 180
		return {
			w: q < 860 ? 1 : 0,
			shot,
			id: p.id + shot,
			yaw,
			pos,
			look: {
				x: lerp(c.x, 0, duo * 0.5) + Math.cos(a) * third,
				y: c.y + 1.2 + duo * 1.25 + (shot === 'a' ? 0.12 : 0),
				z: c.z - duo * 1.9 + Math.sin(a) * third,
			},
			fov: g.fov + (narrow ? 8 : 0) - (p.grade === 'perfect' ? 5 * (1 - smooth(40, 460, q)) : 0),
			roll:
				p.grade === 'perfect'
					? side * -0.1 * (1 - smooth(60, 480, q))
					: shot === 'a'
						? side * 0.035
						: 0,
		}
	}

	// ── 霸王連擊：全部由「距離命中還剩幾 ms」推算 ──
	// hits: 命中時刻；results: null|parry|dodge|hit；at: 各段結算當下的 lead（未結算為 null）
	function visualLead(lead, result, atLead) {
		// 提早格擋或失誤：立刻貼到接觸點。閃避照原速劈過去
		return (result === 'parry' || result === 'hit') && atLead > 0 ? lead - atLead : lead
	}
	function strikeRear(lead) {
		return lerp(-0.25, 1.15, smooth(T.STRIKE_CONTACT, 0, lead)) * (1 - smooth(-60, -400, lead))
	}
	/** heft：很重的兵器才有 { windup（多早開始舉）, stick（砸到之後停多久）, tail（多久才站回來） }，毫秒 */
	function bossPose(el, hits, results, ats, feintAt, heft = null) {
		let past = null
		for (let i = 0; i < hits.length; i++) {
			const lead = visualLead(hits[i] - el, results[i], ats[i])
			// 快刀：前一刀剛接觸時不可被下一刀的抬手蓋掉
			const since = i > 0 ? el - hits[i - 1] : Infinity,
				windup = heft
					? clamp((i ? hits[i] - hits[i - 1] : Infinity) - 260, T.WINDUP_LEAD, heft.windup)
					: T.WINDUP_LEAD
			if (since < T.RECOVER) break
			if (lead > windup) {
				// 假動作：抬手、急頓、收回，沒有閃光也沒有斬波
				const f = feintAt ? el - feintAt : -999
				if (i === hits.length - 1 && f > -300 && f < 260) {
					const up = smooth(-300, -60, f) * (1 - smooth(120, 260, f)),
						jab = smooth(-20, 50, f) * (1 - smooth(70, 220, f))
					return {
						hit: i,
						clip: 'Windup',
						clipT: lerp(0.033, 0.45, up),
						lead,
						rear: -0.25 * up + 0.5 * jab,
					}
				}
				break
			}
			if (lead > T.STRIKE_CONTACT) {
				const k = 1 - (lead - T.STRIKE_CONTACT) / (windup - T.STRIKE_CONTACT)
				return {
					hit: i,
					clip: 'Windup',
					// 重的東西舉得慢，到頂還要懸一下
					clipT: lerp(0.033, 0.45, heft ? 0.92 * smooth(0, 0.72, k) + 0.08 * k : k),
					lead,
					rear: lerp(
						since < 400 ? strikeRear(-since) : 0,
						-0.25,
						smooth(windup, T.STRIKE_CONTACT, lead),
					),
				}
			}
			const last = i === hits.length - 1,
				tail = heft && last ? heft.tail : 400
			if (lead > -tail) {
				// 砍進肉裡或撞上兵器才停，揮空照樣劈過去
				const solid = results[i] === 'hit' || results[i] === 'parry',
					next = i + 1 < hits.length ? hits[i + 1] - hits[i] : Infinity,
					stop = heft ? Math.min(heft.stick, next * 0.25) : T.HURT_HOLD,
					at =
						solid || heft
							? -holdAt(-lead, stop, Math.min(heft ? stop * 2.2 : 200, next * 0.9))
							: lead,
					// 落下越來越快；砸完慢慢拔起來
					swing = heft
						? lead > 0
							? 0.267 * (1 - lead / T.STRIKE_CONTACT) ** 1.7
							: 0.267 + (0.4 * -at) / tail
						: (T.STRIKE_CONTACT - at) / 1000
				past = {
					hit: i,
					clip: 'Strike',
					clipT: clamp(swing, 0.033, 0.667),
					lead,
					rear: strikeRear(at),
				}
			}
		}
		return past
	}
	/** 斬波位置：0 = 離手，1 = 抵達英雄；閃避後繼續穿過 */
	function waveAt(lead, result) {
		// pass：不是打我的那一段（被石柱擋下或砸在別路），到點就消失
		if (result === 'pass' && lead < 0) return null
		if (lead > T.WAVE_LEAD || result === 'parry' || result === 'hit') return null
		if (lead >= 0) {
			const k = 1 - lead / T.WAVE_LEAD
			return { k: k * k * 0.55 + k * 0.45, fade: smooth(0, 0.18, k) }
		}
		if (result === 'dodge')
			return lead < -260 ? null : { k: 1 + (-lead / 260) * 0.75, fade: 1 - smooth(60, 260, -lead) }
		return { k: 1 + (Math.min(165, -lead) / 165) * 0.06, fade: 1 }
	}

	// ── 完美反擊 ──
	function counterBars(t) {
		return smooth(0, 260, t) * (1 - smooth(2080, 2460, t))
	}
	const COUNTER_HOLD = 820, // 收招定格演完才退回陣位
		COUNTER_X = [-0.75, 0.75, -1.75, 1.75]
	const leap = (o) => new LeapStaging(T, COUNTER_HOLD, { lanes: COUNTER_X, ...o })
	const stand = (o) => new StandingStaging(T, COUNTER_HOLD, o)
	// 四人各自的反擊：beats 為每一下距命中的毫秒，stage 決定人站在哪。騎士、聖騎士躍過去貼身打，法師、弓手留在原地
	const COUNTERS = [
		{ beats: [0, 140], stage: leap({ land: 110, z: CONTACT_Z, leap: 1.2 }) },
		{ beats: [0, 230], stage: stand() },
		{ beats: [0, 170], stage: stand({ back: 0.9, air: [7 / 30, 17 / 30] }) },
		{ beats: [0, 260], stage: leap({ land: 95, z: CONTACT_Z + 0.1, leap: 1.45 }) },
	]
	/** slot：0 給畫面的主角（離岩壁最遠、構圖最好），隊友依序往外站；room：身後還有多少空地 */
	function counterSpot(slot, kind, home, room) {
		return COUNTERS[kind].stage.spot({ slot, home, room })
	}
	function counterHero(t, home, slot, kind0, room) {
		const kind = kind0 === undefined ? slot : kind0
		return COUNTERS[kind].stage.at(t, { slot, home, room }, moveOf(kind, 'counter'))
	}
	// 反擊分鏡：四人各自一套，英雄在左、霸王在右。at 為反擊時間（毫秒）；最後一次切鏡在命中前半秒
	const COUNTER_TAKES = [
		// 騎士：正面沉身 → 側面一鏡跟到底，兩刀斬完才推近殘心
		[
			{
				until: 620,
				keys: [
					{ at: 0, az: -4, azN: -4, d: 2.6, y: 0.5, fov: 46, n: [-0.2, -0.1] },
					{ at: 620, az: -18, azN: -18, d: 2.35, y: 0.25, fov: 46, n: [-0.2, -0.14] },
				],
			},
			{
				until: null,
				keys: [
					{ at: 620, az: 116, azN: 128, d: 4.5, y: 0.2, fov: 62, n: [-0.46, -0.42] },
					{ at: 1180, az: 126, azN: 132, d: 4.4, y: 0.25, fov: 62, n: [-0.48, -0.4] },
					{ at: 1420, az: 124, azN: 130, d: 4.2, y: 0.3, fov: 60, n: [-0.47, -0.38] },
					{ at: 1900, az: 88, azN: 106, d: 2.9, y: 0.6, fov: 50, n: [-0.4, -0.16] },
				],
			},
		],
		// 法師：正面看她舉杖過頂，切到肩後，沿著杖尖推向霸王
		[
			{
				until: 640,
				keys: [
					{ at: 0, az: -6, azN: -6, d: 2.8, y: 0.8, fov: 46, n: [-0.2, -0.12] },
					{ at: 640, az: -20, azN: -20, d: 3.0, y: 0.4, fov: 50, n: [-0.2, -0.24] },
				],
			},
			{
				until: null,
				keys: [
					{ at: 640, az: 142, azN: 158, d: 3.5, y: 0.9, fov: 52, n: [-0.46, -0.32] },
					{ at: 1180, az: 134, azN: 158, d: 3.1, y: 0.7, fov: 50, n: [-0.46, -0.3] },
					{ at: 1420, az: 132, azN: 160, d: 2.8, y: 0.7, fov: 47, n: [-0.46, -0.26] },
					{ at: 2000, az: 112, azN: 116, d: 2.9, y: 0.6, fov: 48, n: [-0.44, -0.2] },
				],
			},
		],
		// 弓手：側面看他後躍讓開，落地才切到肩後；第二拍沿著箭推進
		[
			{
				until: 660,
				keys: [
					{ at: 0, az: 70, azN: 58, d: 3.1, y: 0.7, fov: 46, n: [-0.26, -0.14] },
					{ at: 660, az: 64, azN: 54, d: 3.3, y: 0.4, fov: 46, n: [-0.26, -0.22] },
				],
			},
			{
				until: null,
				keys: [
					{ at: 660, az: 138, azN: 152, d: 3.1, y: 0.5, fov: 52, n: [-0.46, -0.3] },
					{ at: 1160, az: 144, azN: 160, d: 2.8, y: 0.5, fov: 48, n: [-0.46, -0.28] },
					{ at: 1420, az: 145, azN: 163, d: 2.6, y: 0.55, fov: 44, n: [-0.46, -0.24] },
					{ at: 2000, az: 116, azN: 118, d: 2.8, y: 0.6, fov: 48, n: [-0.44, -0.16] },
				],
			},
		],
		// 聖騎士：貼地仰拍蹲身 → 低位釘住，看他整個人連錘砸進畫面
		[
			{
				until: 640,
				keys: [
					{ at: 0, az: 34, azN: 28, d: 3.0, y: 0.35, fov: 50, n: [-0.24, -0.16] },
					{ at: 640, az: 26, azN: 22, d: 2.6, y: 0.1, fov: 50, n: [-0.24, -0.12] },
				],
			},
			{
				until: null,
				follow: 0.8,
				keys: [
					{ at: 640, az: 122, azN: 134, d: 4.5, y: 0.05, fov: 64, n: [-0.42, -0.42] },
					{ at: 1440, az: 124, azN: 134, d: 4.4, y: 0.05, fov: 64, n: [-0.44, -0.42] },
					{ at: 2000, az: 98, azN: 118, d: 3.2, y: 0.35, fov: 54, n: [-0.42, -0.28] },
				],
			},
		],
	]
	/**
	 * 遠程英雄在場邊原地出手（反擊、站定的射擊）。貼著霸王的窄台：正側面會拍進他的袍子，開場也從後方拍；右邊那塊他在左手邊，整個鏡像。
	 * 高台：第二鏡一路留在肩後，不繞回側面，旁邊有立柱
	 */
	function ledged(list, home) {
		if (!space().offLedge(home)) return list
		const close = home.z < 2,
			side = close && home.x > 0 ? -1 : 1
		const from = (k, az) =>
			Object.assign({}, k, {
				az: Math.max(k.az, az) * side,
				azN: Math.max(k.azN, az) * side,
				n: [k.n[0] * side, k.n[1]],
			})
		return list.map((s, i) =>
			i || close
				? Object.assign({}, s, { behind: true, keys: s.keys.map((k) => from(k, i ? 134 : 116)) })
				: s,
		)
	}
	function counterCam(t, home, narrow, slot, kind0, aspect0, lens, room) {
		const s0 = slot || 0,
			kind = kind0 === undefined ? s0 : kind0,
			aspect = aspect0 || (narrow ? 0.66 : 1.8),
			rushes = COUNTERS[kind].stage.rushes,
			list = rushes ? COUNTER_TAKES[kind] : ledged(COUNTER_TAKES[kind], home)
		const si = list.findIndex((s) => s.until === null || t < s.until),
			take = list[si],
			hit = t >= T.COUNTER_IMPACT,
			ct = counterSpot(s0, kind, home, room),
			h = counterHero(t, home, s0, kind, room).pos
		const fol = take.follow === undefined ? 1 : take.follow,
			x = hit ? ct.x : lerp(ct.x, h.x, fol),
			z = hit ? ct.z : lerp(ct.z, h.z, fol) // 退回陣位時鏡頭留在原地
		let i = 0
		while (i < take.keys.length - 1 && t >= take.keys[i + 1].at) i++
		const a = take.keys[i],
			b = take.keys[Math.min(i + 1, take.keys.length - 1)],
			e = a === b ? 0 : smooth(a.at, b.at, t)
		const s = keyed(
				a,
				b,
				e,
				{ x, y: 0.35 + h.y * 0.35, z },
				{ x, y: (narrow ? 1.55 : 1.2) + h.y * 0.6, z },
				home,
				narrow,
				aspect,
				rushes ? 3.4 : undefined, // 衝到場中央的才會碰到岩壁
				lens,
			),
			q = t - T.COUNTER_IMPACT,
			name = si ? 'b' : 'a'
		return {
			w: 1 - smooth(2200, 2460, t),
			shot: name,
			id: 'counter' + name,
			yaw: (Math.atan2(s.pos.x - x, z - s.pos.z) * 180) / Math.PI,
			pos: s.pos,
			look: s.look,
			fov: s.fov,
			roll: kind === 0 && q > 0 ? 0.05 * Math.exp(-q / 200) : 0,
			speed:
				si && rushes
					? smooth(640, 780, t) * (1 - smooth(1080, T.COUNTER_IMPACT, t)) * (kind === 3 ? 0.6 : 1)
					: 0,
		}
	}

	// ── 防守機位 ──  四人各自的側後 3/4：斬波從右邊的霸王飛向左邊的英雄，武器接觸點不跟頭疊在一起
	// 整串連擊不切鏡。az：邊路／中路；close：最後一刀格擋後往側面繞近，銜接反擊開場
	const GUARDS = [
		{
			az: [126, 118],
			azN: [154, 146],
			d: 4.3,
			y: 0.45,
			fov: 62,
			n: [-0.48, -0.34],
			close: { az: -34, d: 0.74, fov: -8 },
		},
		{
			az: [136, 130],
			azN: [158, 150],
			d: 4.6,
			y: 1.3,
			fov: 60,
			n: [-0.46, -0.4],
			close: { az: -46, d: 0.78, fov: -6 },
		},
		{
			az: [120, 108],
			azN: [160, 146],
			d: 4.7,
			y: 0.8,
			fov: 60,
			n: [-0.54, -0.38],
			close: { az: -30, d: 0.7, fov: -10 },
		},
		{
			az: [130, 124],
			azN: [156, 148],
			d: 4.0,
			y: 0.05,
			fov: 64,
			n: [-0.44, -0.4],
			close: { az: -40, d: 0.8, fov: -8 },
		},
	]
	/** near：0 整串連擊用的機位，1 最後一刀格擋後的近景。右路緊貼岩壁，改從場內側拍（左右鏡像） */
	function guardCam(home, aspect, kind, near, lens) {
		const g = lens ? lens(GUARDS[kind]) : GUARDS[kind],
			narrow = aspect < 1.05,
			lane = laneOf(home.x),
			s = lane === 2 ? -1 : 1,
			k = (near || 0) * (narrow ? 0.5 : 1)
		const fov = (narrow ? 74 : g.fov) + g.close.fov * k,
			az = (narrow ? g.azN : g.az)[lane === 1 ? 1 : 0] + g.close.az * k
		const pos = around(
			{ x: home.x, y: 0.35, z: home.z },
			az,
			(narrow ? 3.7 : g.d) * lerp(1, g.close.d, k),
			narrow ? lerp(0.35, g.y, 0.5) : g.y,
			s,
		)
		const wall = space().guardWall(home)
		pos.x = clamp(pos.x, -wall, wall)
		if (!space().offLedge(home))
			pos.y = Math.max(pos.y, 0.35 + 1.1 * smooth(3.1, 4.1, Math.abs(pos.x)))
		const n = [
			s * (narrow ? -0.44 : lerp(g.n[0], -0.3, k)),
			lerp(narrow ? -0.12 : g.n[1], -0.05, k),
		]
		return {
			pos,
			look: frame(pos, { x: home.x, y: 1.55, z: home.z }, n, fov, aspect),
			fov,
			roll: 0,
		}
	}

	// ── 閃避 ──  騎士側滑、法師瞬移、弓手翻躍、聖騎士舉盾半步頂住。t 毫秒，dir 為往哪側
	const DODGE_MS = 460
	function dodgePose(kind, t, dir) {
		const s = smooth(0, 120, t) * (1 - smooth(250, DODGE_MS, t))
		if (kind === 1) {
			const b = t < 100 ? 0 : 1 - smooth(270, DODGE_MS, t)
			return {
				x: dir * 1.35 * b,
				y: 0,
				z: 0.25 * b,
				roll: 0,
				seen: 1 - smooth(0, 60, t) * (1 - smooth(130, 210, t)),
			}
		}
		if (kind === 2)
			return {
				x: dir * 1.3 * s,
				y: 0.7 * Math.sin(clamp(t / 260, 0, 1) * Math.PI),
				z: 0.45 * s,
				roll: -dir * 0.42 * s,
				seen: 1,
			}
		if (kind === 3) return { x: dir * 0.6 * s, y: 0, z: 0.6 * s, roll: -dir * 0.1 * s, seen: 1 }
		return { x: dir * 1.2 * s, y: 0, z: 0.35 * s, roll: -dir * 0.3 * s, seen: 1 }
	}
	/** 快刀會打斷還沒歸位的閃避：從當下的偏移平滑接到新反應，不瞬移 */
	function carry(from, t) {
		const k = from ? 1 - smooth(0, 110, t) : 0
		return { x: k && from.x * k, y: k && from.y * k, z: k && from.z * k, roll: k && from.roll * k }
	}
	/** 往有空間的一側閃：場邊的地往那塊地的中間，橋邊往橋中央，中間避開石柱 */
	function dodgeSide(homeX, pillar, i) {
		if (Math.abs(homeX) > 3.2) return Math.abs(homeX) > 4.6 === homeX > 0 ? -1 : 1
		const lane = laneOf(homeX)
		if (lane !== 1) return lane === 0 ? 1 : -1
		return pillar ? (pillar.x > homeX ? -1 : 1) : i % 2 ? -1 : 1
	}
	/** 反擊命中後霸王後仰幅度 */
	function counterReel(t) {
		const q = t - T.COUNTER_IMPACT
		return q < 0 ? 0 : smooth(-60, 170, q) * (1 - smooth(560, 1200, q))
	}

	return {
		PATTERNS,
		HOLD_MIN,
		patternOf,
		judgeTaps,
		judgeHold,
		totalGrade,
		beatsOf,
		lastBeat,
		gradeAt,
		stopOf,
		holdOf,
		heftOf,
		heldAt,
		windOf,
		moteLeft,
		frame,
		TAKES,
		takesOf,
		J,
		laneOf,
		menuCam,
		project,
		segDist,
		SHOTS,
		CUT,
		HEAD,
		T,
		clamp,
		lerp,
		smooth,
		createClock,
		createDirector,
		styleFor,
		MOVES,
		CLIP_FALLBACK,
		STANCE_LEN,
		moveOf,
		kindOf,
		stanceOf,
		swingT,
		CAPTURED,
		heroPose,
		attackCam,
		visualLead,
		bossPose,
		waveAt,
		counterBars,
		COUNTERS,
		COUNTER_HOLD,
		counterSpot,
		counterHero,
		COUNTER_TAKES,
		counterCam,
		counterReel,
		GUARDS,
		guardCam,
		DODGE_MS,
		dodgePose,
		dodgeSide,
		carry,
	}
})()
