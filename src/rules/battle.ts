// 走位回合制戰鬥的規則核心。魔王是哪一隻由資料（bossdata.ts）決定，這裡不認得任何一隻。
// 一回合：
//   player_turn：看得到招名與兩個候選範圍。每人 4 點，走動、出招、推柱、救人，順序自由
//   boss_turn：全員結束後才抽出實際範圍。範圍內要擋整套，範圍外只挨最後的餘波，躲在掩體後再少一段
// 傷害沒有運氣成分，只看位置與按鍵節奏；前端可以直接 import 這個檔做預覽。
import {
	angleFrom,
	canStand,
	coverFor,
	dist,
	findPath,
	inAny,
	moveCost,
	nearestSpot,
	onFloor,
	pathLength,
	type Shape,
	type Vec,
} from './arena.js'
import type { ArenaContext } from './arenaChanges.js'
import type { BossDef, BossMove, BossPhase, Zone } from './bossdata.js'
import { HERLAN } from './bosses/herlan.js'
import { SENTINEL } from './bosses/sentinel.js'
import { WARDEN } from './bosses/warden.js'
import { ageGround, GROUND } from './ground.js'
import { HEROES, heroOf } from './heroes.js'
import { ageProps, type Ground, kindle, splash } from './kindle.js'
import {
	firstLesson,
	type Lesson,
	type LessonFacts,
	lessonProgress,
	type LessonState,
	type LessonView,
	nextLesson,
} from './lessons.js'
import type { MoveContext, MoveEffect } from './moves.js'
import { type PropKind, propOf, type PropState } from './props.js'
import { pour, ruleOf } from './reactions.js'
import { addStatus, spendStrikes, type StatusState, strikesWith, tickStatuses } from './status.js'
import {
	BLAST_REACH,
	type Element,
	icyLength,
	inSurface,
	type Reaction,
	standingIn,
	type Surface,
	SURFACE_R,
	SURFACE_TURNS,
} from './surfaces.js'

export type BossCardId = 'steady' | 'power' | 'smash' | 'guard' | 'rally'
export type BossActId = BossCardId | 'topple' | 'rescue'
export type BossQteGrade = 'perfect' | 'good' | 'miss'
export type Tempo = 'quick' | 'even' | 'late'
export type HitResult = 'parry' | 'dodge' | 'hit'

/** 開場前登記；測試會加入假魔王 */
export const BOSSES: Record<string, BossDef> = {
	[HERLAN.id]: HERLAN,
	[SENTINEL.id]: SENTINEL,
	[WARDEN.id]: WARDEN,
}

// ── 數值 ──
export const TURN_AP = 4
export const MAX_AP = 6
export const COST: Record<BossActId, number> = {
	steady: 1,
	power: 3,
	smash: 3,
	guard: 2,
	rally: 2,
	topple: 2,
	rescue: 2,
}
export const BASE_DMG: Record<BossActId, number> = {
	steady: 13,
	power: 32,
	smash: 22,
	guard: 5,
	rally: 5,
	topple: 40,
	rescue: 0,
}
/** 演出用：每招幾段 */
export const STRIKES: Record<BossActId, number> = {
	steady: 3,
	power: 4,
	smash: 3,
	guard: 3,
	rally: 4,
	topple: 0,
	rescue: 0,
}
export const BOSS_QTE_MULT: Record<BossQteGrade, number> = { perfect: 1.3, good: 1, miss: 0.65 }
/** 走不到這麼遠就算沒換位置 */
export const SETTLED = 1.5
export const FLANK_ANGLE = 0.6
export const FLANK_MULT = 1.25
export const SHIELD_RESIST = 0.35
export const RALLY_MULT = 1.35
export const RALLY_HEAL = 15
/** 守護與戰吼影響多遠的隊友 */
export const AURA = 4
export const GUARD_SCALE = 0.5
export const TOUCH = 1.9
export const COUNTER_DMG = 26
export const COUNTER_NEAR = 1.5
/** 第幾次被救起，回多少血：越救越虛弱 */
export const RESCUE_RATIOS = [0.3, 0.2, 0.1]
/** 對地面施元素：次數與距離看角色，與出招分開算 */
export const CAST_COST = 1
/** 魔王出手後，還站在火裡的人與腳邊著火的魔王各掉多少 */
/** 餘波的傷害比直接打中輕 */
export const REACH_SCALE = 0.8
/** 有擋下任何一段，下回合多幾點 */
export const PARRY_AP = 1
export const MIN_GAP_MS = 380
export const MAX_COMBO_MS = 3600
/** 多人時一回合最多想多久 */
export const PLAYER_TIMEOUT_MS = 40_000
export const DEFENSE_TIMEOUT_MS = 10_000
/** 沒人被打中時，最後一段揮完多久才換回我方 */
export const WHIFF_MS = 700

export const BOSS_MAX_PLAYERS = 4
/** 教學時，魔王每次出手前的停頓 */
export const LESSON_REST_MS = 1300
/** 教學擺好的油和水不會自己乾掉 */
const LESSON_SURFACE_TURNS = 99
export const BOSS_MIN_PLAYERS = 1
export const BOSS_MAX_BOTS = 3

export interface BossPlayerState extends Vec {
	uid: string
	name: string
	hero: number
	/** AI 隊友。判斷一律看這個欄位，不看 uid */
	bot: boolean
	hp: number
	maxHp: number
	downed: boolean
	ap: number
	/** 已付點數但還沒走完的距離 */
	spare: number
	/** 這回合出過招了 */
	attacked: boolean
	/** 這回合施過幾次元素 */
	casts: number
	/** 連續幾回合沒走動：越久越容易被盯上 */
	stay: number
	/** 回合開始時的位置 */
	from: Vec
	/** 最近一次走動的路線與流水號，畫面用 */
	path: Vec[]
	steps: number
	/** 這回合自己走了幾步 */
	hops: number
	/** 這回合受守護 */
	guarded: boolean
	/** 增傷還剩幾回合 */
	buff: number
	/** 下回合少幾點 */
	stagger: number
	/** 這一場被救起過幾次 */
	rescued: number
	/** 擋下攻擊，下回合多幾點 */
	rally: number
	perfects: number
	parries: number
	dealt: number
}
export interface BossPendingHits {
	hits: number[]
	dmg: number
	covered: boolean
	/** 哪幾段是重擊 */
	heavy: boolean[]
	/** 站在範圍外，只挨餘波 */
	outside: boolean
}
export interface DefenseInput {
	at: number
	mode: 'parry' | 'dodge'
}
export interface BossState {
	id: string
	hp: number
	maxHp: number
	shieldActive: boolean
	/** 第幾階段，從 0 起 */
	stage: number
	/** 最後一個階段 */
	raged: boolean
	/** 面向：-1 左、0 正中、1 右 */
	facing: -1 | 0 | 1
	/** 這回合要用的招 */
	move: string
	statuses: StatusState[]
}
export interface BossActionRecord {
	seq: number
	uid: string
	name: string
	card: BossActId
	qte: BossQteGrade
	/** 演出用：打中幾段 */
	hits: number
	strikes: number
	damage: number
	flank: boolean
	shieldBroken: boolean
	/** 受守護或戰吼影響的人 */
	reached: string[]
	target?: string
	/** 推倒的是第幾個 */
	prop?: number
	at: number
}
export interface BossDefenseRecord {
	seq: number
	move: string
	name: string
	/** 有沒有人在範圍內 */
	struck: string[]
	totalParries: number
	totalDodges: number
	totalHitsTaken: number
	damageTaken: number
	counterTriggered: boolean
	counterDamage: number
	damageBy: Record<string, number>
	/** 誰替誰擋下一段，自己掉多少血 */
	warded: { by: string; mate: string; dmg: number }[]
	/** 被拉走的人 */
	pulled: string[]
	/** 站在火裡的人掉的血；腳邊著火的魔王記在 burnedBoss */
	burned: Record<string, number>
	burnedBoss: number
	/** 火勢蔓延，又燒起幾塊 */
	spread: number
	at: number
}
/** 最近一次往地上放東西：畫面照這份演出 */
export interface Spill extends Vec {
	seq: number
	at: number
	/** 施放的人；魔王留下的是空字串 */
	by: string
	element: Element
	high: boolean
	/** 推過去的東西潑出來的：第幾個 */
	prop?: number
	reactions: (Reaction & { hurt: Record<string, number>; boss: number })[]
}
interface Submission {
	parries: number
	dodges: number
	hitsTaken: number
	fullParry: boolean
	/** 對著假動作按下去了。目前只有教學會用到 */
	fooled?: boolean
}
export interface BossSubmitInput {
	kind?: string
	card?: string
	qte?: string
	x?: number
	z?: number
	target?: string
	element?: string
	/** 防守按鍵紀錄：相對於魔王出手起算的毫秒 */
	inputs?: unknown
}
/** 魔王這次怎麼揮：回合開始才決定 */
export interface Strike {
	id: string
	name: string
	hits: number[]
	tempo: Tempo
	/** 假動作的時刻（沒有出刀閃光） */
	feintAt: number | null
	/** 兩個候選中的哪一個 */
	pick: 0 | 1
	shapes: Shape[]
	/** 哪幾段是重擊：閃不掉，只能格擋 */
	heavy: boolean[]
	/** 替人擋刀而碎掉的東西，與碎在第幾段 */
	breaks: { prop: number; at: number }[]
	/** 替人擋掉一次的區域 */
	chips: string[]
}
export interface BossRoomState {
	status: 'lobby' | 'playing' | 'finished'
	seed: number
	bossId: string
	hostUid: string | null
	seatOrder: string[]
	players: Record<string, BossPlayerState>
	boss: BossState
	phase: 'player_turn' | 'boss_turn'
	phaseStartedAt: number
	turnNo: number
	/** 已結束回合的人 */
	actedUids: string[]
	defendedUids: string[]
	pendingDefenses: Record<string, Submission>
	pendingHits: Record<string, BossPendingHits>
	/** 預告的兩個候選範圍 */
	candidates: [Shape[], Shape[]] | null
	strike: Strike | null
	props: PropState[]
	surfaces: Surface[]
	spill: Spill | null
	/** 各區剩下的掩護次數 */
	cover: Record<string, number>
	/** 這回合各人造成的傷害：魔王會轉向打最痛的人 */
	threat: Record<string, number>
	partyHp: number
	partyMaxHp: number
	actionSeq: number
	defenseSeq: number
	lastAction: BossActionRecord | null
	lastDefense: BossDefenseRecord | null
	winner: 'village' | 'boss' | null
	/** 教學進度；一般戰鬥沒有 */
	lesson?: LessonState
	/** 場地已經變到第幾階段 */
	arenaStage: number
	/** AI 下一步最早的時間 */
	botAt?: number
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
export const phaseOf = (room: BossRoomState): BossPhase => defOf(room).phases[room.boss.stage]
/** 魔王傷害隨人數調整 */
export const powerOf = (room: BossRoomState): number =>
	defOf(room).power[clamp(room.seatOrder.length, 1, 4) - 1]
export const defOf = (room: BossRoomState): BossDef => BOSSES[room.bossId]
/** 正在上的那一課；一般戰鬥沒有 */
export const lessonOf = (room: BossRoomState): Lesson | undefined =>
	room.lesson && defOf(room).lessons?.[room.lesson.step]
const scriptOf = (room: BossRoomState) => lessonOf(room)?.scriptFor(!!room.lesson?.guided)
/** 這時候收不收這個操作：教學只開放正在教的那一件事 */
export const allowed = (room: BossRoomState, kind: string, card?: string): boolean =>
	lessonOf(room)?.allows(kind, card) ?? true
const seatsOf = (room: BossRoomState): number => defOf(room).seats ?? BOSS_MAX_PLAYERS
export const moveOf = (room: BossRoomState): BossMove =>
	defOf(room).moves.find((m) => m.id === room.boss.move) ?? defOf(room).moves[0]

/** 確定性雜湊 PRNG（輸出 [0, 1)） */
export function rollBossSlot(
	seed: number,
	actionNo: number,
	seatIdx: number,
	slotIdx: number,
): number {
	let h = (seed | 0) ^ 0x517cc1b7
	h = Math.imul(h ^ (actionNo * 19349663), 0x85ebca6b)
	h = Math.imul(h ^ ((seatIdx + 1) * 73856093), 0xc2b2ae35)
	h = Math.imul(h ^ (slotIdx * 83492791), 0x27d4eb2d)
	h ^= h >>> 15
	return ((h >>> 0) % 1000000) / 1000000
}

// ── 快慢刀 ─────────────────────────────────────────────

/** 同一招的三種出刀節奏 */
export function tempoHits(base: readonly number[], tempo: Tempo): number[] {
	if (tempo === 'even') return [...base]
	const out = [tempo === 'quick' ? base[0] - 100 : base[0]]
	for (let i = 1; i < base.length; i++) {
		const gap = base[i] - base[i - 1]
		const last = i === base.length - 1
		const next = tempo === 'quick' ? gap * 0.5 : last ? gap * 1.6 : gap
		out.push(Math.round(out[i - 1] + Math.max(MIN_GAP_MS, next)))
	}
	const over = out[out.length - 1] - MAX_COMBO_MS
	if (over > 0) out[out.length - 1] -= over
	return out
}

// ── 防守判定（前端即時回饋也呼叫這一份）──

export const BOSS_PARRY_MS = 145
export const BOSS_DODGE_MS = 245
export const BOSS_LATE_MS = 165
export const BOSS_EARLY_FAIL_MS = 380
export const BOSS_INPUT_COOLDOWN_MS = 260
export const BOSS_GUARD_BONUS_MS = 45

/** 假動作抬手的聲音比 feintAt 早多久；從這時起出手就算被騙 */
export const BOSS_FEINT_LEAD_MS = 220

/** 這一下若是被假動作騙出來的，回傳因此格擋不了的那一段；不是則 -1 */
function baitedBy(hits: readonly number[], feintAt: number | null, at: number): number {
	if (feintAt === null || at < feintAt - BOSS_FEINT_LEAD_MS) return -1
	const next = hits.findIndex((h) => h > feintAt)
	// 上一刀按得太晚，不算被騙
	if (next > 0 && at <= hits[next - 1] + BOSS_LATE_MS) return -1
	return at < hits[next] - BOSS_EARLY_FAIL_MS ? next : -1
}

/** 依按鍵時間判定每一段。被假動作騙到，下一段就格擋不了（fooled）。until：目前時刻，還沒過期的段回傳 null；heavy：這一段閃不掉，只能格擋 */
export function judgeDefense(
	hits: readonly number[],
	inputs: readonly DefenseInput[],
	bonus = 0,
	until = Infinity,
	heavy: readonly boolean[] = [],
	feintAt: number | null = null,
): { results: Array<HitResult | null>; leads: number[]; fooled: number } {
	let fooled = -1
	const results: Array<HitResult | null> = hits.map(() => null)
	const leads = hits.map(() => 0)
	const parryWin = BOSS_PARRY_MS + bonus
	const dodgeWin = BOSS_DODGE_MS + bonus
	// 晚按的上限：過了就算打中（閃避只放寬提早的一側）
	const late = Math.max(BOSS_LATE_MS, parryWin)
	const expire = (at: number) => {
		for (let i = 0; i < hits.length; i++) {
			if (results[i] === null && at - hits[i] > late) {
				results[i] = 'hit'
				leads[i] = -late
			}
		}
	}
	let lastAt = -Infinity
	for (const input of inputs) {
		if (input.at > until) break
		if (input.at - lastAt < BOSS_INPUT_COOLDOWN_MS) continue
		lastAt = input.at
		expire(input.at)
		const bait = baitedBy(hits, feintAt, input.at)
		if (bait >= 0) {
			fooled = bait
			continue
		}
		let best = -1
		let diff = Infinity
		for (let i = 0; i < hits.length; i++) {
			const d = Math.abs(input.at - hits[i])
			if (results[i] === null && d < diff) {
				diff = d
				best = i
			}
		}
		if (best < 0) continue
		let result: HitResult | null = null
		if (input.mode === 'parry' && diff <= parryWin) result = best === fooled ? 'hit' : 'parry'
		else if (input.mode === 'dodge' && diff <= dodgeWin) result = heavy[best] ? 'hit' : 'dodge'
		else if (diff <= BOSS_EARLY_FAIL_MS) result = 'hit'
		if (result) {
			results[best] = result
			leads[best] = hits[best] - input.at
		}
	}
	expire(until)
	return { results, leads, fooled }
}

/** 前端回報不可信：格式不對、時間倒退或超出範圍就整筆作廢 */
function cleanInputs(raw: unknown, lastHit: number): DefenseInput[] {
	if (!Array.isArray(raw) || raw.length > 40) return []
	const out: DefenseInput[] = []
	let prev = 0
	for (const item of raw) {
		const at = (item as DefenseInput | null)?.at
		const mode = (item as DefenseInput | null)?.mode
		if (typeof at !== 'number' || !Number.isFinite(at) || at < prev || at > lastHit + 1000)
			return []
		if (mode !== 'parry' && mode !== 'dodge') return []
		out.push({ at, mode })
		prev = at
	}
	return out
}

// ── 位置 ──────────────────────────────────────────

export function zoneAt(def: BossDef, p: Vec): Zone | undefined {
	return def.zones.find((z) => p.x >= z.at.x0 && p.x <= z.at.x1 && p.z >= z.at.z0 && p.z <= z.at.z1)
}
/** 橋面與高台是兩層，地上的元素互不影響 */
export const isHigh = (def: BossDef, p: Vec): boolean => (zoneAt(def, p)?.y ?? 0) >= 1
const inKind = (room: BossRoomState, kind: Surface['kind'], at: Vec): boolean =>
	standingIn(room.surfaces, kind, at, isHigh(defOf(room), at))
export const burningAt = (room: BossRoomState, at: Vec): boolean => inKind(room, 'fire', at)
/** 站在這裡，魔王出手後會被地面燒掉多少；重疊只算最痛的一塊 */
export const burnAt = (room: BossRoomState, at: Vec): number => {
	const high = isHigh(defOf(room), at)
	return Math.max(
		0,
		...room.surfaces.filter((s) => inSurface(s, at, high)).map((s) => GROUND[s.kind].hero(s)),
	)
}
export const steamAt = (room: BossRoomState, at: Vec): boolean => inKind(room, 'steam', at)
/** 這塊地面有沒有碰到魔王腳邊 */
export const atFoot = (def: BossDef, s: Vec & { r: number; high: boolean }): boolean =>
	!s.high && dist(def.at, s) - s.r < def.foot
export const footHas = (room: BossRoomState, kind: Surface['kind']): boolean =>
	room.surfaces.some((s) => s.kind === kind && atFoot(defOf(room), s))
/** 還站著的成員：出招、防守、逾時與勝負都只看他們 */
export function activeSeats(room: BossRoomState): string[] {
	return room.seatOrder.filter((u) => room.players[u] && !room.players[u].downed)
}
/** 別人占住的位置；倒地的人也占著 */
export const othersOf = (room: BossRoomState, uid: string): Vec[] =>
	room.seatOrder.filter((u) => u !== uid && room.players[u]).map((u) => room.players[u])

/** 從一區走到另一區，要多花幾點攀爬 */
export const climbCost = (p: BossPlayerState, from?: Zone, to?: Zone): number =>
	from === to || heroOf(p).nimble ? 0 : (to?.climb ?? 0)

export interface MovePlan {
	path: Vec[]
	cost: number
	spare: number
}
/** 走到某處的路線與點數；走不到、站不下或點數不夠回傳 null */
export function planMove(room: BossRoomState, uid: string, to: Vec): MovePlan | null {
	const def = defOf(room)
	const p = room.players[uid]
	if (!Number.isFinite(to.x) || !Number.isFinite(to.z)) return null
	if (!canStand(def.floor, room.props, othersOf(room, uid), to)) return null
	const path = findPath(def.floor, room.props, p, to)
	if (!path) return null
	const len = pathLength(p, path)
	if (len < 0.05) return null
	// 冰上滑過去的那一段不花力氣
	const { stride } = heroOf(p)
	const far = len - icyLength(room.surfaces, p, path, (q) => isHigh(def, q))
	const walk = moveCost(far, p.spare, stride)
	const zone = zoneAt(def, to)
	const climb = climbCost(p, zoneAt(def, p), zone)
	if (walk + climb > p.ap) return null
	return { path, cost: walk + climb, spare: Math.max(0, p.spare + walk * stride - far) }
}

/** 魔王沒面向的那一側 */
export const isFlank = (room: BossRoomState, at: Vec): boolean =>
	Math.abs(angleFrom(defOf(room).at, at) - room.boss.facing * defOf(room).turn) > FLANK_ANGLE

/** 這回合走開夠遠就重新算起 */
export const stayMult = (p: BossPlayerState, at: Vec): number =>
	heroOf(p).footing(dist(at, p.from) >= SETTLED, p.stay)

/** 從某處出這一招的傷害（節奏「好」）；打不到是 0 */
export function damageFrom(
	room: BossRoomState,
	uid: string,
	card: BossActId,
	at: Vec = room.players[uid],
): number {
	const def = defOf(room)
	const p = room.players[uid]
	if (card === 'topple') {
		const i = propNear(room, at)
		return i < 0 ? 0 : propOf(room.props[i]).topple
	}
	const d = dist(def.at, at)
	const hero = heroOf(p)
	const { melee } = hero
	const near = d <= def.near
	if (melee && d > def.reach) return 0
	const zone = zoneAt(def, at)
	const shield = room.boss.shieldActive && card !== 'smash' ? SHIELD_RESIST : 1
	return (
		BASE_DMG[card] *
		hero.might *
		hero.atRange(near) *
		(isFlank(room, at) ? FLANK_MULT : 1) *
		(melee ? 1 : (zone?.ranged ?? 1)) *
		(zone?.out ?? 1) *
		(p.buff > 0 ? RALLY_MULT : 1) *
		stayMult(p, at) *
		shield
	)
}

/** 在某處擋下整套，反擊打多少 */
export function counterFrom(room: BossRoomState, uid: string, at: Vec): number {
	const def = defOf(room)
	const near = dist(def.at, at) <= def.near ? COUNTER_NEAR : 1
	return COUNTER_DMG * near * heroOf(room.players[uid]).riposte
}

/** 站在這裡會不會被某一組範圍打到 */
export const threatened = (
	room: BossRoomState,
	shapes: readonly Shape[],
	at: Vec,
	uid = '',
): boolean => inAny(shapes, defOf(room).at, at, uid)

/** 替他擋掉一段的東西：蒸汽、石柱編號、區域，或沒有。從天而降與點名的攻擊只有蒸汽藏得住 */
export function coverAt(
	room: BossRoomState,
	shapes: readonly Shape[],
	at: Vec,
): { steam: true } | { prop: number } | { zone: string } | null {
	const def = defOf(room)
	if (steamAt(room, at)) return { steam: true }
	const other = shapes.filter((s) => s.type === 'disc' || s.type === 'mark')
	if (inAny(other, def.at, at)) return null
	const prop = coverFor(room.props, def.at, at)
	if (prop >= 0) return { prop }
	const zone = zoneAt(def, at)
	return zone && room.cover[zone.id] > 0 ? { zone: zone.id } : null
}

/** 這一招最後幾段掃過全場 */
export const reachOf = (room: BossRoomState): number => moveOf(room).reach ?? phaseOf(room).reach

/** 站在這裡會挨哪幾段：範圍內整套，範圍外只有餘波，掩護再少一段 */
export function hitsAt(
	room: BossRoomState,
	shapes: readonly Shape[],
	at: Vec,
	uid: string,
): { from: number; count: number; inside: boolean; cover: ReturnType<typeof coverAt> } {
	const n = strikesOf(room)
	const inside = threatened(room, shapes, at, uid)
	const reach = shapes.length ? Math.min(n, reachOf(room)) : 0
	const raw = inside ? n : reach
	const cover = raw ? coverAt(room, shapes, at) : null
	const count = cover ? raw - 1 : raw
	return { from: n - count, count, inside, cover }
}

function stayIn(room: BossRoomState, shapes: readonly Shape[]): number {
	let best = 0
	for (const u of activeSeats(room)) {
		const p = room.players[u]
		if (threatened(room, shapes, p, u)) best = Math.max(best, Math.min(2, p.stay))
	}
	return best
}
/** 第一個候選（魔王面向或盯上的那邊）被選中的機率 */
export function oddsOfFirst(room: BossRoomState): number {
	if (!room.candidates) return 0.5
	const [a, b] = room.candidates
	return clamp(0.55 + 0.075 * (stayIn(room, a) - stayIn(room, b)), 0.3, 0.7)
}

const roll = (room: BossRoomState, salt: number, idx = 0): number =>
	rollBossSlot(room.seed, room.turnNo, 40 + salt, idx)

function syncPartyHp(room: BossRoomState): void {
	const all = room.seatOrder.map((u) => room.players[u]).filter(Boolean)
	room.partyHp = all.reduce((n, p) => n + p.hp, 0)
	room.partyMaxHp = Math.max(
		1,
		all.reduce((n, p) => n + p.maxHp, 0),
	)
}

/** 對外狀態：不含亂數種子，否則前端可推算實際範圍與下一招 */
export function publicBossView(room: BossRoomState): Omit<BossRoomState, 'seed'> {
	const view: Partial<BossRoomState> = { ...room }
	delete view.seed
	return view as Omit<BossRoomState, 'seed'>
}

// ── 房間 ───────────────────────────────────────────

function freshBossPlayer(uid: string, name: string, hero: number, bot = false): BossPlayerState {
	return {
		uid,
		name,
		hero,
		bot,
		x: 0,
		z: 0,
		hp: HEROES[hero].maxHp,
		maxHp: HEROES[hero].maxHp,
		downed: false,
		ap: TURN_AP,
		spare: 0,
		attacked: false,
		casts: 0,
		stay: 0,
		from: { x: 0, z: 0 },
		path: [],
		steps: 0,
		hops: 0,
		guarded: false,
		buff: 0,
		stagger: 0,
		rally: 0,
		rescued: 0,
		perfects: 0,
		parries: 0,
		dealt: 0,
	}
}

const freshBoss = (def: BossDef, players = 1): BossState => ({
	id: def.id,
	hp: def.hp[clamp(players, 1, 4) - 1],
	maxHp: def.hp[clamp(players, 1, 4) - 1],
	shieldActive: false,
	stage: 0,
	raged: false,
	facing: 0,
	move: def.moves[0].id,
	statuses: [],
})

/** 每場都要歸零的欄位 */
function clearMatch(room: BossRoomState): void {
	const def = defOf(room)
	room.winner = null
	room.boss = freshBoss(def, room.seatOrder.length)
	room.phase = 'player_turn'
	room.phaseStartedAt = 0
	room.turnNo = 1
	room.actedUids = []
	room.defendedUids = []
	room.pendingDefenses = {}
	room.pendingHits = {}
	room.candidates = null
	room.strike = null
	room.props = []
	room.surfaces = []
	room.arenaStage = 0
	room.spill = null
	room.cover = Object.fromEntries(def.zones.filter((z) => z.cover).map((z) => [z.id, z.cover!]))
	room.threat = {}
	room.actionSeq = 0
	room.defenseSeq = 0
	room.lastAction = null
	room.lastDefense = null
	if (def.lessons) room.lesson = firstLesson()
	room.seatOrder.forEach((uid, i) => {
		const { name, hero, bot } = room.players[uid]
		const at = def.start[i % def.start.length]
		room.players[uid] = { ...freshBossPlayer(uid, name, hero, bot), ...at, from: { ...at } }
	})
	syncPartyHp(room)
}

export function newBossRoom(bossId = HERLAN.id): BossRoomState {
	const room = {
		status: 'lobby',
		seed: 1,
		bossId,
		hostUid: null,
		seatOrder: [],
		players: {},
	} as unknown as BossRoomState
	clearMatch(room)
	return room
}

export function joinBossRoom(room: BossRoomState, player: { uid: string; name: string }): boolean {
	if (room.players[player.uid]) {
		room.players[player.uid].name = player.name
		return true
	}
	// 開打後不收新人：否則只是打開分頁的人會變成全隊每回合都要等的席位
	if (room.status === 'playing') return false
	if (room.seatOrder.length >= seatsOf(room)) {
		// 滿房時 AI 讓位給真人
		const bots = botSeats(room)
		// 教學裡等人救的隊友不讓位，那是單人關
		if (bots.length === 0 || defOf(room).mate) return false
		dropBot(room, bots[bots.length - 1])
	}
	room.players[player.uid] = freshBossPlayer(player.uid, player.name, freeHero(room))
	room.seatOrder.push(player.uid)
	if (!room.hostUid) room.hostUid = player.uid
	return true
}

// ── AI 隊友的席位（決策在 battleBot.ts） ─────────────────────

export function humanSeats(room: BossRoomState): string[] {
	return room.seatOrder.filter((u) => room.players[u] && !room.players[u].bot)
}

export function botSeats(room: BossRoomState): string[] {
	return room.seatOrder.filter((u) => room.players[u]?.bot)
}

/** 還沒人用的角色，都有人用就回到第一個 */
function freeHero(room: BossRoomState): number {
	const taken = room.seatOrder.map((u) => room.players[u].hero)
	return Array.from({ length: HEROES.length }, (_, i) => i).find((i) => !taken.includes(i)) ?? 0
}

const botName = (hero: number): string => `AI ${HEROES[hero].name}`

/** 教學裡等人救的隊友。不算在「最多幾人」裡，大廳也看不到 */
function seatMate(room: BossRoomState): void {
	const hero = freeHero(room)
	room.players['bot:1'] = freshBossPlayer('bot:1', botName(hero), hero, true)
	room.seatOrder.push('bot:1')
}
function dropBot(room: BossRoomState, uid: string): void {
	delete room.players[uid]
	room.seatOrder = room.seatOrder.filter((u) => u !== uid)
}

/** 設定 AI 隊友總數（不是增減量，連點也不會超加） */
export function setBossBots(room: BossRoomState, byUid: string, count: unknown): boolean {
	const by = room.players[byUid]
	if (!by || by.bot || room.status === 'playing' || !Number.isInteger(count)) return false
	const want = count as number
	if (want < 0 || want > Math.min(BOSS_MAX_BOTS, seatsOf(room) - humanSeats(room).length)) {
		return false
	}
	for (let bots = botSeats(room); bots.length > want; bots = botSeats(room)) {
		dropBot(room, bots[bots.length - 1])
	}
	for (let n = 1; botSeats(room).length < want; n++) {
		const uid = `bot:${n}`
		if (room.players[uid]) continue
		const hero = freeHero(room)
		room.players[uid] = freshBossPlayer(uid, botName(hero), hero, true)
		room.seatOrder.push(uid)
	}
	syncPartyHp(room)
	return true
}

/** 換成另一位英雄，血量跟著換 */
function become(p: BossPlayerState, hero: number): void {
	p.hero = hero
	p.hp = p.maxHp = HEROES[hero].maxHp
}
/** 選角：開打後不能換 */
export function chooseBossHero(room: BossRoomState, uid: string, hero: unknown): boolean {
	const p = room.players[uid]
	if (!p || room.status === 'playing') return false
	if (!Number.isInteger(hero) || (hero as number) < 0 || (hero as number) >= HEROES.length) {
		return false
	}
	// 選到 AI 正在用的角色：兩邊互換，隊伍才不會無故重複
	const holder = botSeats(room).find((u) => u !== uid && room.players[u].hero === hero)
	if (holder) {
		become(room.players[holder], p.hero)
		room.players[holder].name = botName(p.hero)
	}
	become(p, hero as number)
	syncPartyHp(room)
	return true
}

export function leaveBossRoom(room: BossRoomState, uid: string, now = Date.now()): void {
	delete room.players[uid]
	const drop = (list: string[]) => list.filter((u) => u !== uid)
	room.seatOrder = drop(room.seatOrder)
	room.actedUids = drop(room.actedUids)
	room.defendedUids = drop(room.defendedUids)
	delete room.pendingDefenses[uid]
	delete room.pendingHits[uid]
	delete room.threat[uid]
	// 沒有真人就不留 AI 自己打
	if (humanSeats(room).length === 0) for (const b of botSeats(room)) dropBot(room, b)
	if (room.hostUid === uid) room.hostUid = humanSeats(room)[0] ?? null
	if (room.seatOrder.length === 0) return resetBossToLobby(room)
	// 全隊只差離場者時，由這裡推進回合（單人剩餘時沒有逾時保護，會永遠卡住）
	if (room.status !== 'playing') return
	syncPartyHp(room)
	if (!checkEnd(room)) advanceIfReady(room, now)
}

export function resetBossToLobby(room: BossRoomState): void {
	room.status = 'lobby'
	if (defOf(room).mate) for (const b of botSeats(room)) dropBot(room, b)
	clearMatch(room)
}

export function startBossMatch(
	room: BossRoomState,
	starter: { uid: string; name: string },
	now = Date.now(),
): boolean {
	if (room.status === 'playing') return false
	if (!room.players[starter.uid] && !joinBossRoom(room, starter)) return false
	room.status = 'playing'
	// 不可由開局時間推回，否則前端能算出實際範圍
	room.seed = (globalThis.crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff) | 1
	const { mate } = defOf(room)
	if (mate && !botSeats(room).length) seatMate(room)
	clearMatch(room)
	if (!room.hostUid) room.hostUid = starter.uid
	room.props = defOf(room).props.flatMap(({ kind, spots, count, opening = count }, set) => {
		// 每一種各抽各的；第一種維持原本的號碼
		const slot = set ? 80 + set : 90
		const picked = shuffle(spots, (i) => rollBossSlot(room.seed, 0, slot, i)).slice(0, opening)
		return Array.from({ length: count }, (_, i) => ({
			kind,
			...(picked[i] ?? { x: 0, z: 0 }),
			standing: i < picked.length,
		}))
	})
	for (const u of room.seatOrder) {
		const p = room.players[u]
		Object.assign(p, nearestSpot(defOf(room).floor, room.props, othersOf(room, u), p))
		p.from = { x: p.x, z: p.z }
	}
	if (mate)
		for (const u of botSeats(room))
			Object.assign(room.players[u], mate, { from: mate, hp: 0, downed: true })
	syncPartyHp(room)
	poseLesson(room, true)
	room.phaseStartedAt = now
	return true
}

function shuffle<T>(list: readonly T[], rnd: (i: number) => number): T[] {
	const out = [...list]
	for (let i = out.length - 1; i > 0; i--) {
		const j = Math.floor(rnd(i) * (i + 1))
		;[out[i], out[j]] = [out[j], out[i]]
	}
	return out
}

// ── 回合 ───────────────────────────────────────────

/** 第幾回合用哪一招：每輪洗牌，換輪時不會連出同一招；last 是上一招，換階段時也避開 */
export function moveAtTurn(
	def: BossDef,
	seed: number,
	turn: number,
	stage = 0,
	last?: string,
): BossMove {
	const list = def.moves.filter((m) => def.phases[stage].moves.includes(m.id))
	const n = list.length
	const bag = (k: number): BossMove[] => {
		const b = shuffle(list, (i) => rollBossSlot(seed, k, 91, i))
		if (k > 0 && n > 1 && b[0] === bag(k - 1)[n - 1]) b.push(b.shift()!)
		return b
	}
	const now = bag(Math.floor((turn - 1) / n))
	const pick = now[(turn - 1) % n]
	return pick.id === last && n > 1 ? now[turn % n] : pick
}

/** 公布這回合的招名與兩個候選範圍 */
function announce(room: BossRoomState): void {
	const def = defOf(room)
	const last = room.turnNo > 1 ? room.boss.move : undefined
	const script = scriptOf(room)
	const move =
		def.moves.find((m) => m.id === script?.move) ??
		moveAtTurn(def, room.seed, room.turnNo, room.boss.stage, last)
	room.boss.move = move.id
	// 魔王不會打過來的課，不用預告
	if (room.lesson && !script) {
		room.candidates = [[], []]
		return
	}
	room.candidates = move.aim({
		boss: def.at,
		facing: room.boss.facing,
		heroes: activeSeats(room).map((u) => {
			const { x, z, stay } = room.players[u]
			return { uid: u, x, z, stay }
		}),
		rnd: (i) => roll(room, 10, i),
	})
}

/** 魔王倒下或全隊倒地就結束 */
function checkEnd(room: BossRoomState): boolean {
	if (room.status !== 'playing') return true
	const won = room.boss.hp <= 0
	if (!won && activeSeats(room).length > 0) return false
	room.status = 'finished'
	room.winner = won ? 'village' : 'boss'
	room.strike = null
	return true
}

/** 站著的人都結束回合（或都防守）就推進 */
function advanceIfReady(room: BossRoomState, now: number): boolean {
	if (room.status !== 'playing') return false
	if (room.phase === 'player_turn') {
		if (!activeSeats(room).every((u) => room.actedUids.includes(u))) return false
		enterBossTurn(room, now)
		return true
	}
	const waiting = Object.keys(room.pendingHits)
	if (!waiting.every((u) => room.defendedUids.includes(u) || room.players[u]?.downed)) return false
	// 沒人被打到：等他揮完，由時鐘推進
	const last = room.strike?.hits.at(-1) ?? 0
	if (!waiting.length && now < room.phaseStartedAt + last + WHIFF_MS) return false
	resolveBossTurn(room, now)
	return true
}

/** fresh：教學重新出題；同一題還沒做完就不重擺 */
function startPlayerTurn(room: BossRoomState, now: number, fresh = true): void {
	room.turnNo += 1
	room.phase = 'player_turn'
	room.phaseStartedAt = now
	room.actedUids = []
	room.defendedUids = []
	room.pendingDefenses = {}
	room.pendingHits = {}
	room.strike = null
	room.threat = {}
	tickStatuses(room.boss)
	for (const u of room.seatOrder) {
		const p = room.players[u]
		p.ap = clamp(Math.min(p.ap, MAX_AP - TURN_AP) + TURN_AP - p.stagger + p.rally, 1, MAX_AP)
		p.stagger = 0
		p.rally = 0
		p.spare = 0
		p.attacked = false
		p.casts = 0
		p.hops = 0
		p.guarded = false
		if (p.buff > 0) p.buff -= 1
		p.stay = dist(p, p.from) < SETTLED ? p.stay + 1 : 0
		p.from = { x: p.x, z: p.z }
	}
	// 輪到魔王教的課，玩家不用按結束回合
	if (lessonOf(room)?.side === 'guard') room.actedUids = activeSeats(room)
	poseLesson(room, fresh)
}
/** 出題時看得到的局勢 */
function lessonView(room: BossRoomState, uid: string): LessonView {
	const def = defOf(room)
	const p = room.players[uid]
	const mate = botSeats(room).map((u) => room.players[u])[0]
	let near: (Vec & { cost: number })[] | null = null
	return {
		me: { uid, x: p.x, z: p.z, elements: heroOf(p).elements },
		boss: def.at,
		foot: def.foot,
		mate: mate && { x: mate.x, z: mate.z },
		surfaces: room.surfaces,
		spots() {
			if (near) return near
			near = [{ x: p.x, z: p.z, cost: 0 }]
			for (const r of def.floor)
				for (let x = r.x0 + 0.4; x <= r.x1 - 0.2; x += 0.5)
					for (let z = r.z0 + 0.4; z <= r.z1 - 0.2; z += 0.5) {
						const at = { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 }
						const plan = isHigh(def, at) ? null : planMove(room, uid, at)
						if (plan) near.push({ ...at, cost: plan.cost })
					}
			return near.sort((a, b) => a.cost - b.cost || dist(a, p) - dist(b, p))
		},
		danger(at) {
			const all = (room.candidates ?? []).map((c) => hitsAt(room, c, at, uid))
			return { inside: all.some((h) => h.inside), covered: all.every((h) => !!h.cover) }
		},
		flank: (at) => isFlank(room, at),
		reach: (at) => damageFrom(room, uid, 'steady', at) > 0,
	}
}
/** 擺好這一課的場面，宣告下一招，再決定落點 */
function poseLesson(room: BossRoomState, fresh: boolean): void {
	const lesson = lessonOf(room)
	const uid = humanSeats(room)[0]
	if (!lesson || !room.lesson || lesson.side !== 'field' || !uid) return announce(room)
	const { guided } = room.lesson
	const p = room.players[uid]
	p.ap = MAX_AP
	p.hp = p.maxHp
	// 隊友只是在場，不替玩家行動
	room.actedUids = botSeats(room)
	if (fresh) {
		const { props, surfaces, facing } = lesson.scene(lessonView(room, uid), guided)
		if (props) room.props = room.props.map((c, i) => props[i] ?? { ...c, standing: false })
		if (surfaces)
			room.surfaces = surfaces.map((s, i) => ({
				...s,
				id: i + 1,
				r: SURFACE_R,
				high: false,
				left: LESSON_SURFACE_TURNS,
				by: '',
			}))
		if (facing !== undefined) room.boss.facing = facing
	}
	announce(room)
	room.lesson = { ...room.lesson, goal: lesson.goal(lessonView(room, uid), guided) }
}
/** 這一步或這一擊的事實，拿去評量 */
function lessonFacts(room: BossRoomState, more: Partial<LessonFacts>): LessonFacts {
	const p = room.players[humanSeats(room)[0]]
	const hit = room.strike && p && hitsAt(room, room.strike.shapes, p, p.uid)
	return {
		qte: null,
		taken: 0,
		countered: false,
		fooled: false,
		beat: 'step',
		kind: '',
		at: p ? { x: p.x, z: p.z } : { x: 0, z: 0 },
		goal: room.lesson?.goal,
		flank: !!p && isFlank(room, p),
		inside: !!hit?.inside,
		covered: !!hit?.cover,
		rescued: false,
		scorched: room.surfaces.some((s) => !!s.fed && atFoot(defOf(room), s)),
		frozen: !!room.strike && room.strike.hits.length < moveOf(room).hitOffsetsMs.length,
		ground: room.surfaces.length > 0,
		...more,
	}
}
/** 評這一步，換到下一步；null 是還沒做完。血量就是進度，全部學會時歸零 */
function gradeLesson(room: BossRoomState, facts: LessonFacts): boolean | null {
	const { lessons } = defOf(room)
	const lesson = lessonOf(room)
	if (!lessons || !room.lesson || !lesson) return null
	const ok = lesson.verdict(facts)
	const next = ok === null ? room.lesson : nextLesson(lessons, room.lesson, ok)
	if (next) room.lesson = next
	room.boss.hp = next ? Math.round(room.boss.maxHp * (1 - lessonProgress(lessons, next))) : 0
	return ok
}

/** 這一招會打幾段：被凍住時少一段，只有一段的招式不受影響、凍結留到下一招 */
export function strikesOf(room: BossRoomState): number {
	return strikesWith(room.boss, moveOf(room).hitOffsetsMs.length)
}

function enterBossTurn(room: BossRoomState, now: number): void {
	const move = moveOf(room)
	room.phase = 'boss_turn'
	room.phaseStartedAt = now
	const pick = roll(room, 2) < oddsOfFirst(room) ? 0 : 1
	const v = roll(room, 3)
	const { quick } = phaseOf(room)
	// 腳踩在冰上快不起來
	const icy = footHas(room, 'ice')
	const script = scriptOf(room)
	const rolled: Tempo = v < quick ? (icy ? 'even' : 'quick') : v < quick + 0.33 ? 'late' : 'even'
	const tempo = script?.tempo ?? rolled
	const cut = strikesOf(room)
	const hits = tempoHits(move.hitOffsetsMs.slice(0, cut), tempo)
	const n = hits.length
	const feint = script?.feint ?? (tempo === 'late' && n > 1 && roll(room, 4) < 0.5)
	const shapes = room.candidates?.[pick] ?? []
	room.strike = {
		id: move.id,
		name: move.name,
		hits,
		tempo,
		feintAt: feint ? Math.round((hits[n - 2] + hits[n - 1]) / 2) - 60 : null,
		pick,
		shapes,
		heavy: hits.map((_, i) => !!move.heavy?.includes(i)),
		breaks: [],
		chips: [],
	}
	for (const uid of activeSeats(room)) {
		const { from, count, inside, cover } = hitsAt(room, shapes, room.players[uid], uid)
		if (cover && 'prop' in cover && !room.strike.breaks.some((b) => b.prop === cover.prop))
			room.strike.breaks.push({ prop: cover.prop, at: Math.max(0, from - 1) })
		if (cover && 'zone' in cover && !room.strike.chips.includes(cover.zone))
			room.strike.chips.push(cover.zone)
		if (!count) continue
		room.pendingHits[uid] = {
			hits: hits.slice(from),
			dmg: move.dmg * (inside ? 1 : REACH_SCALE),
			heavy: room.strike.heavy.slice(from),
			covered: !!cover,
			outside: !inside,
		}
	}
	spendStrikes(room.boss, move.hitOffsetsMs.length)
}

/** 這個人這回合擋了幾段；沒回報就當全中 */
const defenseOf = (room: BossRoomState, uid: string): Submission =>
	room.pendingDefenses[uid] ?? {
		parries: 0,
		dodges: 0,
		hitsTaken: room.pendingHits[uid].hits.length,
		fullParry: false,
	}
const blowOn = (p: BossPlayerState, dmg: number, power: number): number =>
	Math.round(dmg * (p.guarded ? GUARD_SCALE : 1) * power)

/** 誰替誰擋下沒防住的一段：血最少的先，每人最多擋一次、被擋一次，擋了自己會倒就不擋 */
function planWards(room: BossRoomState, power: number): BossDefenseRecord['warded'] {
	const out: BossDefenseRecord['warded'] = []
	if (room.lesson) return out
	const alive = activeSeats(room).map((u) => room.players[u])
	const taken = (p: BossPlayerState) =>
		room.pendingHits[p.uid] ? defenseOf(room, p.uid).hitsTaken : 0
	for (const g of alive) {
		const { ward } = heroOf(g)
		if (!ward) continue
		const mate = alive
			.filter((m) => !heroOf(m).ward && taken(m) && dist(m, g) <= ward)
			.filter((m) => !out.some((w) => w.mate === m.uid))
			.sort((a, b) => a.hp - b.hp)[0]
		if (!mate) continue
		const dmg = blowOn(g, room.pendingHits[mate.uid].dmg, power)
		const own = taken(g) ? blowOn(g, taken(g) * room.pendingHits[g.uid].dmg, power) : 0
		if (own + dmg < g.hp) out.push({ by: g.uid, mate: mate.uid, dmg })
	}
	return out
}

function resolveBossTurn(room: BossRoomState, now: number): void {
	const def = defOf(room)
	const move = moveOf(room)
	const rec: BossDefenseRecord = {
		seq: ++room.defenseSeq,
		move: move.id,
		name: move.name,
		struck: Object.keys(room.pendingHits),
		totalParries: 0,
		totalDodges: 0,
		totalHitsTaken: 0,
		damageTaken: 0,
		counterTriggered: false,
		counterDamage: 0,
		damageBy: {},
		warded: [],
		pulled: [],
		burned: {},
		burnedBoss: 0,
		spread: 0,
		at: now,
	}
	const power = powerOf(room)
	const ctx = moveContext(room, rec, now)
	const seen = room.lesson && lessonFacts(room, { beat: 'swing' })
	const effects = (fn: (e: MoveEffect) => void) => move.effects?.forEach(fn)
	rec.warded = planWards(room, power)
	for (const { by, dmg } of rec.warded) {
		rec.damageTaken += dmg
		room.players[by].hp -= dmg
	}
	for (const uid of rec.struck) {
		const p = room.players[uid]
		const pend = room.pendingHits[uid]
		if (!p || p.downed) continue
		const own = defenseOf(room, uid)
		const spared = rec.warded.some((w) => w.mate === uid) ? 1 : 0
		const sub = { ...own, hitsTaken: own.hitsTaken - spared }
		rec.totalParries += sub.parries
		rec.totalDodges += sub.dodges
		rec.totalHitsTaken += sub.hitsTaken
		if (sub.fullParry) {
			rec.counterTriggered = true
			rec.counterDamage = Math.max(rec.counterDamage, counterFrom(room, uid, p))
		}
		if (sub.parries) p.rally = PARRY_AP
		const dmg = blowOn(p, sub.hitsTaken * pend.dmg, power)
		rec.damageBy[uid] = dmg
		rec.damageTaken += dmg
		// 教學不會死：最多剩一口氣，下一次出手前補滿
		p.hp = Math.max(room.lesson ? 1 : 0, p.hp - dmg)
		p.downed = p.hp <= 0
		// 範圍外的餘波只傷血，不拉人也不踉蹌
		if (!sub.hitsTaken || p.downed || pend.outside) continue
		effects((e) => e.onStruck(ctx, uid))
	}
	// 這一擊也會毀掉替人擋刀的東西
	for (const { prop } of room.strike?.breaks ?? []) room.props[prop].standing = false
	for (const z of room.strike?.chips ?? []) room.cover[z] -= 1
	effects((e) => e.onSwung(ctx))
	if (rec.counterTriggered) {
		room.boss.shieldActive = false
		hurtBoss(room, rec.counterDamage)
	}
	burn(room, rec)
	const aged = ageGround(room.surfaces)
	const lit = room.props.filter((c) => c.burn).length
	const next = ageProps({ surfaces: aged.list, props: room.props, reactions: [] })
	const burst = room.props.find((c, i) => c.burn && !next.props[i].standing)
	rec.spread = aged.lit + Math.max(0, next.props.filter((c) => c.burn).length - lit)
	if (next.reactions.length) publish(room, '', 'fire', burst ?? def.at, now, weigh(room, '', next))
	else Object.assign(room, { surfaces: next.surfaces, props: next.props })
	// 新留下的火這回合不燒人，給大家一回合離開
	effects((e) => e.onDone(ctx))
	room.lastDefense = rec
	const graded =
		seen &&
		gradeLesson(room, {
			...seen,
			taken: rec.totalHitsTaken,
			countered: rec.counterTriggered,
			fooled: rec.struck.some((u) => !!room.pendingDefenses[u]?.fooled),
			ground: room.surfaces.length > 0,
		})
	changeArena(room, now)
	syncPartyHp(room)
	if (checkEnd(room)) return
	// 轉向這回合打他最痛的人
	const worst = Object.entries(room.threat).sort((a, b) => b[1] - a[1])[0]?.[0]
	if (worst && room.players[worst]) {
		const a = angleFrom(def.at, room.players[worst])
		room.boss.facing = a < -0.25 ? -1 : a > 0.25 ? 1 : 0
	}
	startPlayerTurn(room, now, graded !== null)
}

/** 魔王換了階段：預告下一招之前，場地先變好。跳過的階段也要補上 */
function changeArena(room: BossRoomState, now: number): void {
	const def = defOf(room)
	if (room.boss.hp <= 0 || room.arenaStage >= room.boss.stage) return
	const ctx: ArenaContext = {
		raise: (kind, near) => raiseProp(room, kind, near),
		collapse: (zone) => (room.cover[zone] = 0),
		leave: (element, at) => spill(room, '', element, at, now),
	}
	while (room.boss.hp > 0 && room.arenaStage < room.boss.stage) {
		room.arenaStage += 1
		for (const c of def.phases[room.arenaStage].enter ?? []) c.apply(ctx)
	}
	// 掉進火裡的東西也會著火；油桶一樣先冒煙一回合
	const { surfaces, props } = kindle(
		{ surfaces: room.surfaces, props: room.props, reactions: [] },
		false,
	)
	Object.assign(room, { surfaces, props })
}

/** 在附近立起一個東西：不壓到人、不貼著別的東西，也不能把任何人的路堵死 */
function raiseProp(room: BossRoomState, kind: PropKind, near: Vec): void {
	const def = defOf(room)
	const slot = room.props.findIndex((c) => c.kind === kind && !c.standing)
	if (slot < 0) return
	// 倒地的人也算：救起來之後要走得出去
	const people = room.seatOrder.map((u) => room.players[u])
	const foot = { x: def.at.x, z: def.at.z + def.foot + 1 }
	/** 每個人都還走得到魔王跟前 */
	const open = (at: Vec) => {
		const props = room.props.map((c, i) => (i === slot ? { kind, ...at, standing: true } : c))
		const front = nearestSpot(def.floor, props, [], foot)
		return people.every((p) => findPath(def.floor, props, p, front))
	}
	const { radius } = propOf({ kind })
	for (const r of [0, 0.7, 1.4])
		for (let i = 0; i < (r ? 8 : 1); i++) {
			const a = (i / 8) * Math.PI * 2
			const at = { x: near.x + Math.cos(a) * r, z: near.z + Math.sin(a) * r }
			if (!onFloor(def.floor, at)) continue
			if (people.some((p) => dist(p, at) < radius + 0.6)) continue
			if (room.props.some((c) => c.standing && dist(c, at) < radius + propOf(c).radius + 0.3))
				continue
			if (!open(at)) continue
			room.props[slot] = { kind, ...at, standing: true }
			return
		}
}

/** 招式效果能用的功能 */
function moveContext(room: BossRoomState, rec: BossDefenseRecord, now: number): MoveContext {
	const def = defOf(room)
	return {
		pull(uid, to) {
			const p = room.players[uid]
			const d = dist(def.at, p)
			if (d <= to) return
			const k = to / d
			const at = { x: def.at.x + (p.x - def.at.x) * k, z: def.at.z + (p.z - def.at.z) * k }
			Object.assign(p, nearestSpot(def.floor, room.props, othersOf(room, uid), at))
			p.path = [{ x: p.x, z: p.z }]
			p.steps += 1
			rec.pulled.push(uid)
		},
		stagger: (uid, points) => (room.players[uid].stagger += points),
		shield: () => (room.boss.shieldActive = true),
		leave(element) {
			for (const s of room.strike?.shapes ?? [])
				if (s.type === 'disc') spill(room, '', element, s, now)
		},
		raise(kind) {
			for (const s of room.strike?.shapes ?? []) if (s.type === 'disc') raiseProp(room, kind, s)
		},
	}
}

/** 魔王出手之後，站在火裡的都掉血，不分敵我；疊了好幾塊也只算一次 */
function burn(room: BossRoomState, rec: BossDefenseRecord): void {
	for (const uid of activeSeats(room)) {
		const p = room.players[uid]
		const hurt = burnAt(room, p)
		if (!hurt) continue
		rec.burned[uid] = Math.min(p.hp, hurt)
		harm(room, p, hurt)
	}
	const def = defOf(room)
	const hot = Math.max(
		0,
		...room.surfaces.filter((s) => atFoot(def, s)).map((s) => GROUND[s.kind].boss(s)),
	)
	if (hot) {
		rec.burnedBoss = Math.min(room.boss.hp, hot)
		hurtBoss(room, hot)
	}
}
/** 教學不會死，最多剩一口氣 */
function harm(room: BossRoomState, p: BossPlayerState, dmg: number): void {
	p.hp = Math.max(room.lesson ? 1 : 0, p.hp - dmg)
	p.downed = p.hp <= 0
}
export interface PourPlan {
	surfaces: Surface[]
	props: PropState[]
	reactions: Spill['reactions']
}
/** 在某處放下元素會變成什麼樣子、炸到誰；只推算不改狀態，前端拿來預覽 */
export function planPour(room: BossRoomState, by: string, element: Element, at: Vec): PourPlan {
	const def = defOf(room)
	const { list, reactions } = pour(room.surfaces, {
		kind: element,
		x: at.x,
		z: at.z,
		r: SURFACE_R,
		high: isHigh(def, at),
		left: SURFACE_TURNS,
		by,
	})
	// 魔王留下的火不會當場引爆油桶，大家還有一回合
	return weigh(room, by, kindle({ surfaces: list, props: room.props, reactions }, !!by))
}
/** 這些反應炸到誰、傷魔王多少 */
function weigh(room: BossRoomState, by: string, g: Ground): PourPlan {
	const def = defOf(room)
	return {
		surfaces: g.surfaces,
		props: g.props,
		reactions: g.reactions.map((e) => {
			const area = { ...e, id: 0, kind: 'fire' as const, left: 0, by, r: e.r + BLAST_REACH }
			const near = activeSeats(room).filter((u) =>
				inSurface(area, room.players[u], isHigh(def, room.players[u])),
			)
			const { hero, boss } = ruleOf(e.type)
			return {
				...e,
				hurt: hero ? Object.fromEntries(near.map((u) => [u, hero])) : {},
				boss: atFoot(def, e) ? boss : 0,
			}
		}),
	}
}
export interface TopplePlan extends PourPlan {
	/** 推的是第幾個 */
	prop: number
	/** 砸在魔王腳邊的哪裡 */
	at: Vec
	/** 潑出來的元素；沒有就只是砸過去 */
	element?: Element
}
/** 從 from 推倒身旁的東西會怎樣；沒有推得動的就是 null。前端拿來預覽 */
export function planTopple(
	room: BossRoomState,
	uid: string,
	from: Vec = room.players[uid],
): TopplePlan | null {
	const def = defOf(room)
	const prop = propNear(room, from)
	if (prop < 0) return null
	const it = room.props[prop]
	const k = (def.foot + 1) / Math.max(0.1, dist(def.at, it))
	const at = { x: def.at.x + (it.x - def.at.x) * k, z: def.at.z + (it.z - def.at.z) * k }
	const load = propOf(it).load(!!it.burn)
	const { burn: _, ...rest } = it
	const props = room.props.map((c, i) => (i === prop ? { ...rest, standing: false } : c))
	const wet = splash(room.surfaces, at, load, uid)
	const plan = weigh(room, uid, load.length ? kindle({ ...wet, props }, true) : { ...wet, props })
	return { ...plan, prop, at, element: load.at(-1) }
}
function spill(room: BossRoomState, by: string, element: Element, at: Vec, now: number): void {
	publish(room, by, element, at, now, planPour(room, by, element, at))
}
/** 把推算好的地面變成現況，並照反應扣血 */
function publish(
	room: BossRoomState,
	by: string,
	element: Element,
	at: Vec,
	now: number,
	{ surfaces, props, reactions }: PourPlan,
	prop?: number,
): void {
	room.surfaces = surfaces
	room.props = props
	// 魔王這一擊同時留下好幾樣：併成一筆，前面的反應才不會漏演
	const same = !by && room.spill?.at === now && !room.spill.by ? room.spill.reactions : []
	room.spill = {
		seq: (room.spill?.seq ?? 0) + 1,
		at: now,
		by,
		element,
		x: at.x,
		z: at.z,
		high: isHigh(defOf(room), at),
		reactions: [...same, ...reactions],
		...(prop === undefined ? {} : { prop }),
	}
	for (const e of reactions) {
		// 記下真正扣掉的量：連環爆裡已經倒下的人不再受傷
		for (const u in e.hurt) {
			e.hurt[u] = Math.min(room.players[u].hp, e.hurt[u])
			harm(room, room.players[u], e.hurt[u])
		}
		const { status } = ruleOf(e.type)
		if (status && atFoot(defOf(room), e)) addStatus(room.boss, status)
		if (!e.boss) continue
		if (by && room.players[by]) deal(room, by, e.boss)
		else hurtBoss(room, e.boss)
	}
}

function hurtBoss(room: BossRoomState, dmg: number): void {
	const b = room.boss
	b.hp = Math.max(0, b.hp - dmg)
	const { phases } = defOf(room)
	while (b.stage < phases.length - 1 && b.hp <= b.maxHp * phases[b.stage + 1].below) b.stage += 1
	b.raged = phases.length > 1 && b.stage === phases.length - 1
}

// ── 玩家的行動 ─────────────────────────────────────

export interface BossSubmitResult {
	accepted: boolean
	winner: 'village' | 'boss' | null
}
const grade = (v: unknown): BossQteGrade => (v === 'perfect' || v === 'miss' ? v : 'good')
const canAct = (room: BossRoomState, uid: string): boolean => {
	const p = room.players[uid]
	return !!p && !p.downed && room.phase === 'player_turn' && !room.actedUids.includes(uid)
}
/** 搆得到、還立著、推得倒的東西，挑最近的；-1 是沒有 */
export function propNear(room: BossRoomState, at: Vec): number {
	let best = -1
	room.props.forEach((c, i) => {
		const d = dist(c, at)
		if (!c.standing || !propOf(c).topple || d > TOUCH) return
		if (best < 0 || d < dist(room.props[best], at)) best = i
	})
	return best
}

function executeMove(room: BossRoomState, uid: string, input: BossSubmitInput): boolean {
	const to = {
		x: Math.round(Number(input.x) * 100) / 100,
		z: Math.round(Number(input.z) * 100) / 100,
	}
	const plan = planMove(room, uid, to)
	if (!plan) return false
	const p = room.players[uid]
	p.ap -= plan.cost
	p.spare = plan.spare
	p.path = plan.path
	p.steps += 1
	p.hops += 1
	p.x = to.x
	p.z = to.z
	return true
}

function record(
	room: BossRoomState,
	uid: string,
	now: number,
	act: Partial<BossActionRecord>,
): void {
	room.lastAction = {
		seq: ++room.actionSeq,
		uid,
		name: room.players[uid].name,
		card: 'steady',
		qte: 'good',
		hits: 0,
		strikes: 0,
		damage: 0,
		flank: false,
		shieldBroken: false,
		reached: [],
		at: now,
		...act,
	}
}

function executeAttack(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now: number,
): boolean {
	const p = room.players[uid]
	const card = (['steady', 'power', 'smash', 'guard', 'rally'] as const).find(
		(c) => c === input.card,
	)
	if (!card || p.attacked || p.ap < COST[card]) return false
	const support = card === 'guard' || card === 'rally'
	const reachable = damageFrom(room, uid, card)
	if (!reachable && !support) return false
	const qte = grade(input.qte)
	const damage = Math.round(reachable * BOSS_QTE_MULT[qte])
	const reached = support ? activeSeats(room).filter((u) => dist(room.players[u], p) <= AURA) : []
	const flank = damage > 0 && isFlank(room, p)
	p.ap -= COST[card]
	p.attacked = true
	if (qte === 'perfect') p.perfects += 1
	const shieldBroken = card === 'smash' && room.boss.shieldActive
	if (shieldBroken) room.boss.shieldActive = false
	for (const u of reached) {
		const m = room.players[u]
		if (card === 'guard') m.guarded = true
		else {
			m.hp = Math.min(m.maxHp, m.hp + RALLY_HEAL)
			// 回合開始會先扣 1，所以是這回合剩下的時間加之後兩回合
			m.buff = 3
		}
	}
	deal(room, uid, damage)
	const strikes = STRIKES[card]
	record(room, uid, now, {
		card,
		qte,
		strikes,
		hits: qte === 'miss' ? 1 : strikes,
		damage,
		flank,
		shieldBroken,
		reached,
	})
	return true
}
function deal(room: BossRoomState, uid: string, damage: number): void {
	room.threat[uid] = (room.threat[uid] ?? 0) + damage
	room.players[uid].dealt += damage
	hurtBoss(room, damage)
}

/** 這回合還能放幾次元素 */
export const castsLeft = (p: BossPlayerState): number => heroOf(p).casts - p.casts
/** 能不能把這種元素放到那裡 */
export function canCast(room: BossRoomState, uid: string, element: unknown, at: Vec): boolean {
	const p = room.players[uid]
	return (
		canAct(room, uid) &&
		castsLeft(p) > 0 &&
		p.ap >= CAST_COST &&
		heroOf(p).elements.includes(element as Element) &&
		Number.isFinite(at.x) &&
		Number.isFinite(at.z) &&
		onFloor(defOf(room).floor, at) &&
		dist(p, at) <= heroOf(p).castRange
	)
}
function executeCast(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now: number,
): boolean {
	const at = { x: Number(input.x), z: Number(input.z) }
	if (!canCast(room, uid, input.element, at)) return false
	const p = room.players[uid]
	p.ap -= CAST_COST
	p.casts += 1
	spill(room, uid, input.element as Element, at, now)
	return true
}

/** 推倒身旁的石柱砸向魔王：掩護就此消失 */
function executeTopple(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now: number,
): boolean {
	const p = room.players[uid]
	const plan = planTopple(room, uid)
	if (!plan || p.ap < COST.topple) return false
	const { prop } = plan
	p.ap -= COST.topple
	const shieldBroken = room.boss.shieldActive
	room.boss.shieldActive = false
	const qte = grade(input.qte)
	const damage = Math.round(propOf(room.props[prop]).topple * BOSS_QTE_MULT[qte])
	deal(room, uid, damage)
	if (plan.element) publish(room, uid, plan.element, plan.at, now, plan, prop)
	else room.props = plan.props
	record(room, uid, now, { card: 'topple', qte, damage, shieldBroken, prop })
	return true
}

/** 救起身旁倒地的隊友；剛被救起的人這回合不行動 */
function executeRescue(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now: number,
): boolean {
	const p = room.players[uid]
	const mate = typeof input.target === 'string' ? room.players[input.target] : undefined
	if (!mate?.downed || p.ap < COST.rescue || dist(p, mate) > TOUCH) return false
	p.ap -= COST.rescue
	mate.downed = false
	mate.hp = Math.round(mate.maxHp * RESCUE_RATIOS[Math.min(mate.rescued, RESCUE_RATIOS.length - 1)])
	mate.rescued += 1
	if (!room.actedUids.includes(mate.uid)) room.actedUids.push(mate.uid)
	record(room, uid, now, { card: 'rescue', target: mate.uid })
	return true
}

function executeDefense(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now: number,
): boolean {
	const p = room.players[uid]
	const pend = room.pendingHits[uid]
	if (!p || p.downed || !pend || room.phase !== 'boss_turn' || room.defendedUids.includes(uid))
		return false
	const lastHit = pend.hits[pend.hits.length - 1]
	// 連擊還沒打完就回報：照單收下，但一律算全中（拒收會讓前端卡到逾時）
	const tooEarly = now - room.phaseStartedAt < lastHit - 250
	const modes = lessonOf(room)?.modes
	const inputs = (tooEarly ? [] : cleanInputs(input.inputs, lastHit)).filter(
		(x) => !modes || modes.includes(x.mode),
	)
	const bonus = p.guarded ? BOSS_GUARD_BONUS_MS : 0
	const feintAt = room.strike?.feintAt ?? null
	const { results, fooled } = judgeDefense(pend.hits, inputs, bonus, Infinity, pend.heavy, feintAt)
	const parries = results.filter((x) => x === 'parry').length
	const dodges = results.filter((x) => x === 'dodge').length
	p.parries += parries
	room.pendingDefenses[uid] = {
		parries,
		dodges,
		hitsTaken: pend.hits.length - parries - dodges,
		// 要正面吃下整套才有反擊；只擋餘波、躲在掩體後都不算
		fullParry: parries === pend.hits.length && !pend.covered && !pend.outside,
		fooled: fooled >= 0,
	}
	room.defendedUids.push(uid)
	return true
}

/** 統一入口：move、attack、cast、topple、rescue、end、defend */
export function submitBossBeat(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now = Date.now(),
): BossSubmitResult {
	const reply = (accepted: boolean) => ({ accepted, winner: room.winner })
	if (room.status !== 'playing' || !allowed(room, input.kind ?? '', input.card)) return reply(false)
	if (input.kind === 'defend') {
		if (!executeDefense(room, uid, input, now)) return reply(false)
		advanceIfReady(room, now)
		return reply(true)
	}
	if (!canAct(room, uid)) return reply(false)
	const ok =
		input.kind === 'end' ||
		(input.kind === 'move' && executeMove(room, uid, input)) ||
		(input.kind === 'attack' && executeAttack(room, uid, input, now)) ||
		(input.kind === 'cast' && executeCast(room, uid, input, now)) ||
		(input.kind === 'topple' && executeTopple(room, uid, input, now)) ||
		(input.kind === 'rescue' && executeRescue(room, uid, input, now))
	if (!ok) return reply(false)
	if ((input.kind === 'end' || room.players[uid].ap <= 0) && !room.actedUids.includes(uid))
		room.actedUids.push(uid)
	syncPartyHp(room)
	if (room.lesson) {
		const step = (kind = input.kind ?? '') =>
			gradeLesson(
				room,
				lessonFacts(room, { kind, qte: grade(input.qte), rescued: kind === 'rescue' }),
			)
		let ok = step()
		if (ok === null) {
			if (!room.actedUids.includes(uid)) return reply(true)
			// 這一課魔王會出手，就等他揮完再評
			if (scriptOf(room)) return reply(advanceIfReady(room, now) || true)
			ok = step('end')
		}
		if (!checkEnd(room)) startPlayerTurn(room, now, ok !== null)
	} else if (!checkEnd(room)) advanceIfReady(room, now)
	return reply(true)
}

/** 房間時鐘：揮空結算與逾時保護（只有一位真人時不限制思考時間） */
export function bossTick(room: BossRoomState, now = Date.now()): boolean {
	if (room.status !== 'playing') return false
	const waited = now - room.phaseStartedAt
	const lesson = lessonOf(room)
	if (lesson) {
		// 時間會為示範停下來，所以教學的防守沒有時限
		if (room.phase === 'player_turn') {
			if (lesson.side !== 'guard' || waited < LESSON_REST_MS) return false
			for (const u of activeSeats(room)) room.players[u].hp = room.players[u].maxHp
		}
		return advanceIfReady(room, now)
	}
	if (room.phase === 'player_turn') {
		if (humanSeats(room).length <= 1 || waited < PLAYER_TIMEOUT_MS) return false
		room.actedUids = activeSeats(room)
		return advanceIfReady(room, now)
	}
	if (waited >= DEFENSE_TIMEOUT_MS)
		for (const uid of Object.keys(room.pendingHits)) executeDefense(room, uid, {}, now)
	return advanceIfReady(room, now)
}
