// Boss 對決（反應式回合制＋地形博弈・1~4 人合作／單挑）房間引擎
// 戰鬥節奏：
//   1. player_turn：看預告的兩個候選站位 → 普攻（可先移動）／物攻／技能／推倒石柱／救人
//   2. boss_turn：全員行動後才抽出實際目標。目標站位吃完整連擊，其餘只吃一段餘波
//      目標站位上全段格擋才觸發「完美反擊」；格擋與閃避由伺服器依按鍵時間判定（judgeDefense）
// 規格：docs/superpowers/specs/2026-12-22-boss-terrain-gambit-design.md

import { randomInt } from 'node:crypto'

export type BossSlotOutcome = 'hit' | 'miss' | 'focus'
export type BossCardId = 'steady' | 'power' | 'smash' | 'guard' | 'rally'
export type BossStatus = 'lobby' | 'playing' | 'finished'
export type BossIntent = 'strike' | 'slam' | 'shield' | 'rage'
export type BossPhase = 'player_turn' | 'boss_turn'
export type BossQteGrade = 'perfect' | 'good' | 'miss'
export type BossPatternId = 'abyss_slash' | 'wolnir_slam' | 'void_barrage' | 'shield_ritual'

export type BossLane = 0 | 1 | 2
export type BossTerrainId = 'pillar' | 'bridge' | 'rune'
export type BossTempo = 'quick' | 'even' | 'late'
export type BossDefenseMode = 'parry' | 'dodge'
export type BossHitResult = 'parry' | 'dodge' | 'hit'
/** 出招紀錄用：五張卡之外的兩種行動 */
export type BossActId = BossCardId | 'topple' | 'rescue'

export const BOSS_LANES: readonly BossLane[] = [0, 1, 2]
export const BOSS_TOPPLE_COST = 2
export const BOSS_TOPPLE_DMG = 40
export const BOSS_RUNE_MULT = 1.5
/** 物攻威力：依已在同一路停留的回合數遞減，換位歸零 */
export const BOSS_STAY_MULT = [1, 0.7, 0.45] as const
export const stayMult = (stay: number): number =>
	BOSS_STAY_MULT[clamp(stay, 0, BOSS_STAY_MULT.length - 1)]
export const BOSS_RUNE_HITS = 2
export const BOSS_FALL_DMG = 10
export const BOSS_AFTERSHOCK_SCALE = 0.4
export const BOSS_RESCUE_RATIO = 0.3
export const BOSS_MIN_GAP_MS = 380
export const BOSS_MAX_COMBO_MS = 3600

export const BOSS_MAX_PLAYERS = 4
export const BOSS_MIN_PLAYERS = 1
export const BOSS_HP = 120
/** 每位成員的血量 */
export const BOSS_PARTY_MAX_HP = 100

export function bossMaxHpForParty(partySize: number): number {
	const n = Math.max(1, Math.min(BOSS_MAX_PLAYERS, Math.floor(partySize)))
	if (n === 1) return 220
	if (n === 2) return 470
	if (n === 3) return 730
	return 1000
}

export const BOSS_DMG_SCALE = 5
export const BOSS_FOCUS_START = 3
export const BOSS_FOCUS_MAX = 6
export const BOSS_PERFECT_MULT = 1.25
export const BOSS_SLAM_PERIOD = 3
export const BOSS_SLAM_ACCURACY_PENALTY = 0.2
export const BOSS_SHIELD_RESIST = 0.35
export const BOSS_RAGE_THRESHOLD = 0.3
export const BOSS_SMASH_MULT = 1.5
export const BOSS_RALLY_MULT = 1.35
export const BOSS_RALLY_HEAL = 15
export const BOSS_COUNTER_DMG = 24
export const BOSS_PLAYER_TIMEOUT_MS = 25000
export const BOSS_DEFENSE_TIMEOUT_MS = 10000

export const BOSS_QTE_MULT: Record<BossQteGrade, number> = {
	perfect: 1.45,
	good: 1.0,
	miss: 0.65,
}

export interface BossAttackPattern {
	id: BossPatternId
	name: string
	hitOffsetsMs: number[]
	dmgPerHit: number
	/** 快慢刀：霸王回合開始才決定 */
	tempo?: BossTempo
	/** 假動作的時刻（沒有出刀閃光） */
	feintAtMs?: number | null
	appliesDebuff?: boolean
	grantsShield?: boolean
}

export const BOSS_PATTERNS: Record<BossPatternId, BossAttackPattern> = {
	abyss_slash: {
		id: 'abyss_slash',
		name: '深淵二連斬',
		hitOffsetsMs: [950, 1850],
		dmgPerHit: 20,
	},
	wolnir_slam: {
		id: 'wolnir_slam',
		name: '霸王延遲重砸',
		hitOffsetsMs: [1050, 2350],
		dmgPerHit: 28,
		appliesDebuff: true,
	},
	void_barrage: {
		id: 'void_barrage',
		name: '虛空三連擊',
		hitOffsetsMs: [850, 1550, 2250],
		dmgPerHit: 16,
	},
	shield_ritual: {
		id: 'shield_ritual',
		name: '岩甲護盾衝擊',
		hitOffsetsMs: [1050, 1900],
		dmgPerHit: 14,
		grantsShield: true,
	},
}

export interface BossCardMeta {
	id: BossCardId
	name: string
	emoji: string
	slots: number
	accuracy: number
	pullPerHit: number
	cost: number
	color: string
	desc: string
}

export const BOSS_CARDS: Record<BossCardId, BossCardMeta> = {
	steady: {
		id: 'steady',
		name: '疾風連斬',
		emoji: '⚔️',
		slots: 3,
		accuracy: 0.8,
		pullPerHit: 0.75,
		cost: 0,
		color: '#4fc08d',
		desc: '普攻：免費、回1專注，可先移動一格',
	},
	power: {
		id: 'power',
		name: '全力重擊',
		emoji: '💥',
		slots: 4,
		accuracy: 0.65,
		pullPerHit: 1.7,
		cost: 2,
		color: '#ff6b57',
		desc: '物攻：傷害最高，不能移動',
	},
	smash: {
		id: 'smash',
		name: '破盾重錘',
		emoji: '🔨',
		slots: 3,
		accuracy: 0.75,
		pullPerHit: 1.2,
		cost: 2,
		color: '#ffd166',
		desc: '物攻：≥2中碎盾且傷害1.5倍，不能移動',
	},
	guard: {
		id: 'guard',
		name: '守護姿態',
		emoji: '🛡️',
		slots: 3,
		accuracy: 0.75,
		pullPerHit: 0.35,
		cost: 1,
		color: '#5aa9e6',
		desc: '技能：≥2中放寬格擋、全隊減傷50%',
	},
	rally: {
		id: 'rally',
		name: '遠征戰吼',
		emoji: '🔥',
		slots: 4,
		accuracy: 0.65,
		pullPerHit: 0.8,
		cost: 1,
		color: '#ff922b',
		desc: '技能：≥3中全隊回血15、+1專注、增傷2回合',
	},
}

export const BOSS_CARD_LIST: readonly BossCardId[] = ['steady', 'power', 'smash', 'guard', 'rally']

/** 可選角色：0 騎士、1 法師、2 弓手、3 聖騎士（可重複） */
export const BOSS_HERO_COUNT = 4
export const BOSS_HERO_NAMES = ['騎士', '法師', '弓手', '聖騎士'] as const
/** AI 隊友上限；至少要留一席給真人 */
export const BOSS_MAX_BOTS = 3

export interface BossPlayerState {
	uid: string
	name: string
	hero: number
	focus: number
	maxFocus: number
	debuffTurns: number
	totalHits: number
	totalSlots: number
	perfectTurns: number
	totalParries: number
	lane: BossLane
	/** 連續幾回合沒換站位：越久越容易被盯上 */
	stay: number
	hp: number
	maxHp: number
	downed: boolean
	/** AI 隊友。判斷一律看這個欄位，不看 uid */
	bot: boolean
}

export interface BossTerrain {
	id: BossTerrainId
	/** spent：用掉或熄滅，仍可站；collapsed：坍塌，不能再站 */
	state: 'intact' | 'spent' | 'collapsed'
	hits: number
}

/** 某位玩家這回合要面對的攻擊 */
export interface BossPendingHits {
	hits: number[]
	dmg: number
	covered: boolean
	aftershock: boolean
}

export interface BossDefenseInput {
	at: number
	mode: BossDefenseMode
}

export interface BossState {
	hp: number
	maxHp: number
	nextIntent: BossIntent
	shieldActive: boolean
	raged: boolean
	attackCount: number
	lastSlamAttack: number
}

export interface BossPlayerRoll {
	card: BossActId
	focusSpent: number
	slots: BossSlotOutcome[]
	hits: number
	perfect: boolean
	qte: BossQteGrade
	force: number
	accuracy: number
	focusAfter: number
}

export interface BossActionRecord {
	seq: number
	uid: string
	name: string
	roll: BossPlayerRoll
	damage: number
	guarded: boolean
	shieldBroken: boolean
	rallied: boolean
	/** 普攻前的換位（沒換則兩者相同） */
	fromLane: BossLane
	lane: BossLane
	/** 救起的隊友 */
	target?: string
	at: number
}

export interface BossDefenseRecord {
	seq: number
	patternId: BossPatternId
	patternName: string
	totalParries: number
	totalDodges: number
	totalHitsTaken: number
	damageTaken: number
	counterTriggered: boolean
	counterDamage: number
	lane: BossLane
	/** 這一擊讓站位坍塌 */
	collapsed: boolean
	/** 各人實際受到的傷害 */
	damageBy: Record<string, number>
	at: number
}

export interface BossDefenseSubmission {
	parries: number
	dodges: number
	hitsTaken: number
	fullParry: boolean
}

export interface BossSubmitInput {
	kind?: 'attack' | 'topple' | 'rescue' | 'defend' | string
	card?: string
	focus?: number
	qte?: string
	/** 普攻前要移動到的站位 */
	move?: number
	/** 要救起的隊友 */
	target?: string
	/** 防守按鍵紀錄：相對於霸王出手起算的毫秒 */
	inputs?: unknown
}

export interface BossRoomState {
	status: BossStatus
	seed: number
	hostUid: string | null
	seatOrder: string[]
	players: Record<string, BossPlayerState>
	boss: BossState
	phase: BossPhase
	phaseStartedAt: number
	turnNo: number
	actedUids: string[]
	defendedUids: string[]
	pendingDefenses: Record<string, BossDefenseSubmission>
	bossPattern: BossAttackPattern | null
	terrain: BossTerrain[]
	/** 預告：這回合可能被打的站位（霸王卡住時為空） */
	candidates: BossLane[]
	/** 實際目標：全員行動後才抽出 */
	strikeLane: BossLane | null
	/** 霸王還要卡住幾次行動 */
	stuckTurns: number
	pendingHits: Record<string, BossPendingHits>
	/** 全隊血量合計（由每人血量推算） */
	partyHp: number
	partyMaxHp: number
	partyGuardTurns: number
	partyBuffTurns: number
	actionSeq: number
	defenseSeq: number
	lastAction: BossActionRecord | null
	lastDefense: BossDefenseRecord | null
	winner: 'village' | 'boss' | null
}

function clamp(v: number, lo: number, hi: number): number {
	return Math.max(lo, Math.min(hi, v))
}

function isBossCard(v: unknown): v is BossCardId {
	return typeof v === 'string' && v in BOSS_CARDS
}

function normalizeQte(v: unknown): BossQteGrade {
	if (v === 'perfect' || v === 'miss' || v === 'good') return v
	return 'good'
}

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

/** 依目前狀態推算「下一回合」Boss 的預告意圖 */
export function computeNextBossIntent(boss: BossState, nextAttackNo: number): BossIntent {
	if (nextAttackNo > 0 && nextAttackNo % BOSS_SLAM_PERIOD === 0) return 'slam'
	if (
		boss.lastSlamAttack > 0 &&
		nextAttackNo === boss.lastSlamAttack + 1 &&
		boss.hp > boss.maxHp * BOSS_RAGE_THRESHOLD
	) {
		return 'shield'
	}
	if (boss.hp <= boss.maxHp * BOSS_RAGE_THRESHOLD || boss.raged) return 'rage'
	return 'strike'
}

export function pickBossPattern(intent: BossIntent, attackCount: number): BossAttackPattern {
	if (intent === 'slam') return BOSS_PATTERNS.wolnir_slam
	if (intent === 'shield') return BOSS_PATTERNS.shield_ritual
	if (intent === 'rage') return BOSS_PATTERNS.void_barrage
	return attackCount % 2 === 0 ? BOSS_PATTERNS.abyss_slash : BOSS_PATTERNS.void_barrage
}

// ── 快慢刀 ─────────────────────────────────────────────

/** 同一招的三種出刀節奏 */
export function tempoHits(base: readonly number[], tempo: BossTempo): number[] {
	if (tempo === 'even') return [...base]
	const out = [tempo === 'quick' ? base[0] - 100 : base[0]]
	for (let i = 1; i < base.length; i++) {
		const gap = base[i] - base[i - 1]
		const last = i === base.length - 1
		const next = tempo === 'quick' ? gap * 0.5 : last ? gap * 1.6 : gap
		out.push(Math.round(out[i - 1] + Math.max(BOSS_MIN_GAP_MS, next)))
	}
	const over = out[out.length - 1] - BOSS_MAX_COMBO_MS
	if (over > 0) out[out.length - 1] -= over
	return out
}

// ── 防守判定（客戶端 BossCine.judge 是同一份邏輯，改一邊要改兩邊）──

export const BOSS_PARRY_MS = 145
export const BOSS_DODGE_MS = 245
export const BOSS_LATE_MS = 165
export const BOSS_EARLY_FAIL_MS = 380
export const BOSS_INPUT_COOLDOWN_MS = 260
export const BOSS_GUARD_BONUS_MS = 45

/** 依按鍵時間判定每一段。until：目前時刻，還沒過期的段回傳 null */
export function judgeDefense(
	hits: readonly number[],
	inputs: readonly BossDefenseInput[],
	bonus = 0,
	until = Infinity,
): { results: Array<BossHitResult | null>; leads: number[] } {
	const results: Array<BossHitResult | null> = hits.map(() => null)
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
		let result: BossHitResult | null = null
		if (input.mode === 'parry' && diff <= parryWin) result = 'parry'
		else if (input.mode === 'dodge' && diff <= dodgeWin) result = 'dodge'
		else if (diff <= BOSS_EARLY_FAIL_MS) result = 'hit'
		if (result) {
			results[best] = result
			leads[best] = hits[best] - input.at
		}
	}
	expire(until)
	return { results, leads }
}

/** 前端回報不可信：格式不對、時間倒退或超出範圍就整筆作廢 */
function cleanInputs(raw: unknown, lastHit: number): BossDefenseInput[] {
	if (!Array.isArray(raw) || raw.length > 40) return []
	const out: BossDefenseInput[] = []
	let prev = 0
	for (const item of raw) {
		const at = (item as BossDefenseInput | null)?.at
		const mode = (item as BossDefenseInput | null)?.mode
		if (typeof at !== 'number' || !Number.isFinite(at) || at < prev || at > lastHit + 1000)
			return []
		if (mode !== 'parry' && mode !== 'dodge') return []
		out.push({ at, mode })
		prev = at
	}
	return out
}

// ── 站位與地形 ──────────────────────────────────────────

export function openLanes(room: BossRoomState): BossLane[] {
	return BOSS_LANES.filter((l) => room.terrain[l].state !== 'collapsed')
}

/** 相鄰且沒坍塌才能走；中間坍塌時左右可直接互跳 */
export function canMoveTo(room: BossRoomState, from: BossLane, to: unknown): to is BossLane {
	const open = openLanes(room)
	const a = open.indexOf(from)
	const b = open.indexOf(to as BossLane)
	return a >= 0 && b >= 0 && Math.abs(a - b) === 1
}

/** 還站著的成員：出招、防守、逾時與勝負都只看他們 */
export function activeSeats(room: BossRoomState): string[] {
	return room.seatOrder.filter((u) => room.players[u] && !room.players[u].downed)
}

function roll(room: BossRoomState, salt: number, idx = 0): number {
	return rollBossSlot(room.seed, room.turnNo, 40 + salt, idx)
}

function laneStay(room: BossRoomState, lane: BossLane): number {
	let best = 0
	for (const u of activeSeats(room)) {
		if (room.players[u].lane === lane) best = Math.max(best, Math.min(2, room.players[u].stay))
	}
	return best
}

function shuffledTerrain(room: BossRoomState): BossTerrain[] {
	const ids: BossTerrainId[] = ['pillar', 'bridge', 'rune']
	for (let i = ids.length - 1; i > 0; i--) {
		const j = Math.floor(rollBossSlot(room.seed, 0, 90, i) * (i + 1))
		;[ids[i], ids[j]] = [ids[j], ids[i]]
	}
	return ids.map((id) => ({ id, state: 'intact', hits: 0 }))
}

/** 預告兩個候選站位；待得久與亮著的符文陣更容易入選 */
function pickCandidates(room: BossRoomState): BossLane[] {
	if (room.stuckTurns > 0) return []
	const pool = openLanes(room)
	while (pool.length > 2) {
		// 抽掉一個：權重越高越不容易被抽掉
		const weights = pool.map((l) => {
			const t = room.terrain[l]
			const rune = t.id === 'rune' && t.state === 'intact' ? 0.5 : 0
			return 1 / (1 + rune + laneStay(room, l) * 0.5)
		})
		let v = roll(room, 1) * weights.reduce((a, b) => a + b, 0)
		let drop = 0
		while (drop < pool.length - 1 && v >= weights[drop]) {
			v -= weights[drop]
			drop += 1
		}
		pool.splice(drop, 1)
	}
	return pool
}

/** 兩個候選各半，待得越久越容易被選中（最高 70%） */
function pickStrikeLane(room: BossRoomState): BossLane {
	const [a, b] = room.candidates
	if (a === undefined) return openLanes(room)[0]
	if (b === undefined) return a
	const pa = 0.5 + 0.1 * (laneStay(room, a) - laneStay(room, b))
	return roll(room, 2) < pa ? a : b
}

function syncPartyHp(room: BossRoomState): void {
	const all = room.seatOrder.map((u) => room.players[u]).filter(Boolean)
	room.partyHp = all.reduce((n, p) => n + p.hp, 0)
	room.partyMaxHp = Math.max(
		1,
		all.reduce((n, p) => n + p.maxHp, 0),
	)
}

function hurt(p: BossPlayerState, dmg: number): void {
	p.hp = Math.max(0, p.hp - dmg)
	if (p.hp <= 0) p.downed = true
}

/** 對外狀態：不含亂數種子，否則前端可推算命中與下一個目標 */
export function publicBossView(room: BossRoomState): Omit<BossRoomState, 'seed'> {
	const view: Partial<BossRoomState> = { ...room }
	delete view.seed
	return view as Omit<BossRoomState, 'seed'>
}

function freshBossPlayer(uid: string, name: string, hero: number, bot = false): BossPlayerState {
	return {
		uid,
		name,
		hero,
		focus: BOSS_FOCUS_START,
		maxFocus: BOSS_FOCUS_MAX,
		debuffTurns: 0,
		totalHits: 0,
		totalSlots: 0,
		perfectTurns: 0,
		totalParries: 0,
		lane: 1,
		stay: 0,
		hp: BOSS_PARTY_MAX_HP,
		maxHp: BOSS_PARTY_MAX_HP,
		downed: false,
		bot,
	}
}

function freshBoss(): BossState {
	return {
		hp: BOSS_HP,
		maxHp: BOSS_HP,
		nextIntent: 'strike',
		shieldActive: false,
		raged: false,
		attackCount: 0,
		lastSlamAttack: 0,
	}
}

function defaultTerrain(): BossTerrain[] {
	return (['pillar', 'bridge', 'rune'] as const).map((id) => ({ id, state: 'intact', hits: 0 }))
}

export function newBossRoom(): BossRoomState {
	return {
		status: 'lobby',
		seed: 1,
		hostUid: null,
		seatOrder: [],
		players: {},
		boss: freshBoss(),
		phase: 'player_turn',
		phaseStartedAt: 0,
		turnNo: 1,
		actedUids: [],
		defendedUids: [],
		pendingDefenses: {},
		bossPattern: null,
		terrain: defaultTerrain(),
		candidates: [],
		strikeLane: null,
		stuckTurns: 0,
		pendingHits: {},
		partyHp: BOSS_PARTY_MAX_HP,
		partyMaxHp: BOSS_PARTY_MAX_HP,
		partyGuardTurns: 0,
		partyBuffTurns: 0,
		actionSeq: 0,
		defenseSeq: 0,
		lastAction: null,
		lastDefense: null,
		winner: null,
	}
}

// ── 房間生命週期 ───────────────────────────────────────────

export function joinBossRoom(room: BossRoomState, player: { uid: string; name: string }): boolean {
	if (room.players[player.uid]) {
		room.players[player.uid].name = player.name
		return true
	}
	// 開打後不收新人：否則只是打開分頁的人會變成全隊每回合都要等的席位
	if (room.status === 'playing') return false
	if (room.seatOrder.length >= BOSS_MAX_PLAYERS) {
		// 滿房時 AI 讓位給真人
		const bots = botSeats(room)
		if (bots.length === 0) return false
		dropBot(room, bots[bots.length - 1])
	}
	room.players[player.uid] = freshBossPlayer(player.uid, player.name, freeHero(room))
	room.seatOrder.push(player.uid)
	if (!room.hostUid) room.hostUid = player.uid
	return true
}

// ── AI 隊友的席位（決策在 tugbossBot.ts） ─────────────────────

export function humanSeats(room: BossRoomState): string[] {
	return room.seatOrder.filter((u) => room.players[u] && !room.players[u].bot)
}

export function botSeats(room: BossRoomState): string[] {
	return room.seatOrder.filter((u) => room.players[u]?.bot)
}

/** 還沒人用的角色，都有人用就回到第一個 */
function freeHero(room: BossRoomState): number {
	const taken = room.seatOrder.map((u) => room.players[u].hero)
	return Array.from({ length: BOSS_HERO_COUNT }, (_, i) => i).find((i) => !taken.includes(i)) ?? 0
}

const botName = (hero: number): string => `AI ${BOSS_HERO_NAMES[hero]}`

function dropBot(room: BossRoomState, uid: string): void {
	delete room.players[uid]
	room.seatOrder = room.seatOrder.filter((u) => u !== uid)
}

/** 設定 AI 隊友總數（不是增減量，連點也不會超加） */
export function setBossBots(room: BossRoomState, byUid: string, count: unknown): boolean {
	const by = room.players[byUid]
	if (!by || by.bot || room.status === 'playing' || !Number.isInteger(count)) return false
	const want = count as number
	if (want < 0 || want > Math.min(BOSS_MAX_BOTS, BOSS_MAX_PLAYERS - humanSeats(room).length)) {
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

/** 選角：開打後不能換 */
export function chooseBossHero(room: BossRoomState, uid: string, hero: unknown): boolean {
	const p = room.players[uid]
	if (!p || room.status === 'playing') return false
	if (!Number.isInteger(hero) || (hero as number) < 0 || (hero as number) >= BOSS_HERO_COUNT) {
		return false
	}
	// 選到 AI 正在用的角色：兩邊互換，隊伍才不會無故重複
	const holder = botSeats(room).find((u) => u !== uid && room.players[u].hero === hero)
	if (holder) {
		room.players[holder].hero = p.hero
		room.players[holder].name = botName(p.hero)
	}
	p.hero = hero as number
	return true
}

export function leaveBossRoom(room: BossRoomState, uid: string, now = Date.now()): void {
	delete room.players[uid]
	room.seatOrder = room.seatOrder.filter((u) => u !== uid)
	room.actedUids = room.actedUids.filter((u) => u !== uid)
	room.defendedUids = room.defendedUids.filter((u) => u !== uid)
	delete room.pendingDefenses[uid]
	delete room.pendingHits[uid]
	// 沒有真人就不留 AI 自己打
	if (humanSeats(room).length === 0) for (const b of botSeats(room)) dropBot(room, b)
	if (room.hostUid === uid) room.hostUid = humanSeats(room)[0] ?? null
	if (room.status === 'playing' && room.seatOrder.length < BOSS_MIN_PLAYERS) {
		room.status = 'finished'
		room.winner = 'boss'
	}
	if (room.seatOrder.length === 0) {
		resetBossToLobby(room)
	}
	// 全隊只差離場者時，由這裡推進回合（否則單人剩餘時沒有逾時保護，會永遠卡住）
	if (room.status !== 'playing') return
	syncPartyHp(room)
	if (checkWipe(room)) return
	advanceIfReady(room, now)
}

export function startBossMatch(
	room: BossRoomState,
	starter: { uid: string; name: string },
	now = Date.now(),
): boolean {
	if (room.status === 'playing') return false
	if (!room.players[starter.uid]) joinBossRoom(room, starter)
	if (room.seatOrder.length < BOSS_MIN_PLAYERS || room.seatOrder.length > BOSS_MAX_PLAYERS)
		return false
	room.status = 'playing'
	// 不可由開局時間推回，否則前端能算出命中與目標站位
	room.seed = randomInt(1, 0x7fffffff)
	room.winner = null
	room.boss = freshBoss()
	const scaledHp = bossMaxHpForParty(room.seatOrder.length)
	room.boss.hp = scaledHp
	room.boss.maxHp = scaledHp
	room.phase = 'player_turn'
	room.phaseStartedAt = now
	room.turnNo = 1
	room.actedUids = []
	room.defendedUids = []
	room.pendingDefenses = {}
	room.bossPattern = null
	room.strikeLane = null
	room.stuckTurns = 0
	room.pendingHits = {}
	room.partyGuardTurns = 0
	room.partyBuffTurns = 0
	room.actionSeq = 0
	room.defenseSeq = 0
	room.lastAction = null
	room.lastDefense = null
	for (const uid of room.seatOrder) {
		const { name, hero, bot } = room.players[uid]
		room.players[uid] = freshBossPlayer(uid, name, hero, bot)
	}
	if (!room.hostUid) room.hostUid = starter.uid
	room.terrain = shuffledTerrain(room)
	room.candidates = pickCandidates(room)
	syncPartyHp(room)
	return true
}

function checkWipe(room: BossRoomState): boolean {
	if (activeSeats(room).length > 0) return false
	room.status = 'finished'
	room.winner = 'boss'
	room.bossPattern = null
	return true
}

/** 站著的人都行動（或都防守）完就推進 */
function advanceIfReady(room: BossRoomState, now: number): boolean {
	if (room.status !== 'playing') return false
	const done = room.phase === 'player_turn' ? room.actedUids : room.defendedUids
	if (!activeSeats(room).every((u) => done.includes(u))) return false
	if (room.phase === 'boss_turn') resolveBossDefensePhase(room, now)
	else if (room.stuckTurns > 0) {
		// 霸王卡在斷橋裡：這次行動直接跳過
		room.stuckTurns -= 1
		startNextPlayerTurn(room, now)
	} else enterBossTurn(room, now)
	return true
}

function startNextPlayerTurn(room: BossRoomState, now: number): void {
	room.turnNo += 1
	if (room.partyGuardTurns > 0) room.partyGuardTurns -= 1
	if (room.partyBuffTurns > 0) room.partyBuffTurns -= 1
	room.phase = 'player_turn'
	room.phaseStartedAt = now
	room.actedUids = []
	room.defendedUids = []
	room.pendingDefenses = {}
	room.pendingHits = {}
	room.bossPattern = null
	room.strikeLane = null
	room.candidates = pickCandidates(room)
}

function enterBossTurn(room: BossRoomState, now: number): void {
	room.phase = 'boss_turn'
	room.phaseStartedAt = now
	room.defendedUids = []
	room.pendingDefenses = {}
	const base = pickBossPattern(room.boss.nextIntent, room.boss.attackCount)
	const v = roll(room, 3)
	const quick = room.boss.raged ? 0.5 : 0.34
	const tempo: BossTempo = v < quick ? 'quick' : v < quick + 0.33 ? 'late' : 'even'
	const hits = tempoHits(base.hitOffsetsMs, tempo)
	const n = hits.length
	const feint = tempo === 'late' && n > 1 && roll(room, 4) < 0.5
	room.bossPattern = {
		...base,
		hitOffsetsMs: hits,
		tempo,
		feintAtMs: feint ? Math.round((hits[n - 2] + hits[n - 1]) / 2) - 60 : null,
	}
	const lane = pickStrikeLane(room)
	room.strikeLane = lane
	const t = room.terrain[lane]
	const covered = t.id === 'pillar' && t.state === 'intact'
	room.pendingHits = {}
	for (const uid of activeSeats(room)) {
		const inLane = room.players[uid].lane === lane
		room.pendingHits[uid] = inLane
			? { hits: covered ? hits.slice(1) : hits, dmg: base.dmgPerHit, covered, aftershock: false }
			: {
					hits: hits.slice(-1),
					dmg: base.dmgPerHit * BOSS_AFTERSHOCK_SCALE,
					covered: false,
					aftershock: true,
				}
	}
}

function resolveBossDefensePhase(room: BossRoomState, now: number): void {
	const pat = room.bossPattern || BOSS_PATTERNS.abyss_slash
	const lane = room.strikeLane ?? 1
	const seats = activeSeats(room)
	const guardScale = room.partyGuardTurns > 0 ? 0.5 : 1.0
	const soloScale = room.seatOrder.length <= 1 ? 0.85 : 1.0
	const damageBy: Record<string, number> = {}
	let totalParries = 0
	let totalDodges = 0
	let totalHitsTaken = 0
	let damageTaken = 0
	let anyFullParry = false

	for (const uid of seats) {
		const pend = room.pendingHits[uid]
		if (!pend) continue
		const sub = room.pendingDefenses[uid] || {
			parries: 0,
			dodges: 0,
			hitsTaken: pend.hits.length,
			fullParry: false,
		}
		totalParries += sub.parries
		totalDodges += sub.dodges
		totalHitsTaken += sub.hitsTaken
		if (sub.fullParry) anyFullParry = true
		const dmg = Math.round(sub.hitsTaken * pend.dmg * guardScale * soloScale)
		damageBy[uid] = dmg
		damageTaken += dmg
		hurt(room.players[uid], dmg)
		if (pat.appliesDebuff && dmg > 0 && !pend.aftershock) room.players[uid].debuffTurns = 1
	}

	// 霸王這一擊也會破壞地形
	const t = room.terrain[lane]
	let collapsed = false
	if (t.state === 'intact') {
		t.hits += 1
		if (t.id === 'pillar') t.state = 'spent'
		else if (t.id === 'rune' && t.hits >= BOSS_RUNE_HITS) t.state = 'spent'
		else if (t.id === 'bridge' && pat.id === 'wolnir_slam') {
			t.state = 'collapsed'
			collapsed = true
			room.stuckTurns = 1
			const open = openLanes(room)
			for (const uid of room.seatOrder) {
				const p = room.players[uid]
				if (!p || p.lane !== lane) continue
				p.lane = open.reduce((a, b) => (Math.abs(b - lane) < Math.abs(a - lane) ? b : a))
				p.stay = 0
				if (p.downed) continue
				hurt(p, BOSS_FALL_DMG)
				damageBy[uid] = (damageBy[uid] ?? 0) + BOSS_FALL_DMG
				damageTaken += BOSS_FALL_DMG
			}
		}
	}

	if (pat.grantsShield) room.boss.shieldActive = true
	let counterDamage = 0
	if (anyFullParry) {
		counterDamage = BOSS_COUNTER_DMG
		room.boss.shieldActive = false
		damageBoss(room, counterDamage)
		for (const uid of activeSeats(room)) gainFocus(room.players[uid], 1)
	}

	room.boss.attackCount += 1
	if (room.boss.nextIntent === 'slam') room.boss.lastSlamAttack = room.boss.attackCount
	room.defenseSeq += 1
	room.lastDefense = {
		seq: room.defenseSeq,
		patternId: pat.id,
		patternName: pat.name,
		totalParries,
		totalDodges,
		totalHitsTaken,
		damageTaken,
		counterTriggered: anyFullParry,
		counterDamage,
		lane,
		collapsed,
		damageBy,
		at: now,
	}
	syncPartyHp(room)

	if (room.boss.hp <= 0) {
		room.status = 'finished'
		room.winner = 'village'
		room.bossPattern = null
		return
	}
	if (checkWipe(room)) return
	room.boss.nextIntent = computeNextBossIntent(room.boss, room.boss.attackCount + 1)
	startNextPlayerTurn(room, now)
}

function gainFocus(p: BossPlayerState, n: number): void {
	p.focus = Math.min(p.maxFocus, p.focus + n)
}

function damageBoss(room: BossRoomState, dmg: number): void {
	const b = room.boss
	b.hp = Math.max(0, b.hp - dmg)
	if (b.hp > 0 && b.hp <= b.maxHp * BOSS_RAGE_THRESHOLD) b.raged = true
}

export interface BossSubmitResult {
	resolved: boolean
	accepted: boolean
	winner: 'village' | 'boss' | null
}

const REJECTED = (room: BossRoomState): BossSubmitResult => ({
	resolved: false,
	accepted: false,
	winner: room.winner,
})

function canAct(room: BossRoomState, uid: string): boolean {
	const p = room.players[uid]
	return !!p && !p.downed && room.phase === 'player_turn' && !room.actedUids.includes(uid)
}

/** 記錄行動、檢查勝負、推進回合 */
function commitAction(
	room: BossRoomState,
	uid: string,
	act: Omit<BossActionRecord, 'seq' | 'uid' | 'name' | 'lane' | 'at'>,
	now: number,
): BossSubmitResult {
	const p = room.players[uid]
	room.actionSeq += 1
	room.actedUids.push(uid)
	room.lastAction = { ...act, seq: room.actionSeq, uid, name: p.name, lane: p.lane, at: now }
	syncPartyHp(room)
	if (room.boss.hp <= 0) {
		room.status = 'finished'
		room.winner = 'village'
	} else advanceIfReady(room, now)
	return { resolved: true, accepted: true, winner: room.winner }
}

function plainRoll(card: BossActId, qte: BossQteGrade, focusAfter: number): BossPlayerRoll {
	return {
		card,
		focusSpent: 0,
		slots: [],
		hits: 0,
		perfect: false,
		qte,
		force: 0,
		accuracy: 1,
		focusAfter,
	}
}

/** 推倒所在站位的石柱砸向霸王：掩護就此消失 */
function executeTopple(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now: number,
): BossSubmitResult {
	const p = room.players[uid]
	if (!canAct(room, uid) || p.focus < BOSS_TOPPLE_COST) return REJECTED(room)
	const t = room.terrain[p.lane]
	if (t.id !== 'pillar' || t.state !== 'intact') return REJECTED(room)
	const qte = normalizeQte(input.qte)
	p.focus -= BOSS_TOPPLE_COST
	p.stay += 1
	t.state = 'spent'
	const shieldBroken = room.boss.shieldActive
	room.boss.shieldActive = false
	const damage = Math.round(BOSS_TOPPLE_DMG * BOSS_QTE_MULT[qte])
	damageBoss(room, damage)
	return commitAction(
		room,
		uid,
		{
			roll: plainRoll('topple', qte, p.focus),
			damage,
			guarded: false,
			shieldBroken,
			rallied: false,
			fromLane: p.lane,
		},
		now,
	)
}

/** 花一回合救起倒地的隊友 */
function executeRescue(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now: number,
): BossSubmitResult {
	const mate = typeof input.target === 'string' ? room.players[input.target] : undefined
	if (!canAct(room, uid) || !mate || !mate.downed) return REJECTED(room)
	const p = room.players[uid]
	mate.downed = false
	mate.hp = Math.round(mate.maxHp * BOSS_RESCUE_RATIO)
	mate.stay = 0
	// 剛被救起的人這回合不行動
	if (!room.actedUids.includes(mate.uid)) room.actedUids.push(mate.uid)
	p.stay += 1
	return commitAction(
		room,
		uid,
		{
			roll: plainRoll('rescue', 'good', p.focus),
			damage: 0,
			guarded: false,
			shieldBroken: false,
			rallied: false,
			fromLane: p.lane,
			target: mate.uid,
		},
		now,
	)
}

function executePlayerAttack(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now: number,
): BossSubmitResult {
	if (!canAct(room, uid)) return REJECTED(room)
	const p = room.players[uid]

	const seatIdx = Math.max(0, room.seatOrder.indexOf(uid))
	let cardId: BossCardId = isBossCard(input.card) ? input.card : 'steady'
	let meta = BOSS_CARDS[cardId]
	if (p.focus < meta.cost) {
		cardId = 'steady'
		meta = BOSS_CARDS.steady
	}
	p.focus -= meta.cost

	// 只有普攻能先移動；不合法的站位視為原地
	const fromLane = p.lane
	if (cardId === 'steady' && canMoveTo(room, p.lane, input.move)) {
		p.lane = input.move as BossLane
		p.stay = 0
	} else p.stay += 1

	const reqFocus = Math.max(0, Math.floor(Number(input.focus) || 0))
	const focusSpent = clamp(reqFocus, 0, Math.min(p.focus, meta.slots))
	p.focus -= focusSpent

	const accPenalty = p.debuffTurns > 0 ? BOSS_SLAM_ACCURACY_PENALTY : 0
	if (p.debuffTurns > 0) p.debuffTurns -= 1
	const accuracy = clamp(meta.accuracy - accPenalty, 0.15, 0.98)

	const nextSeq = room.actionSeq + 1
	const slots: BossSlotOutcome[] = []
	const randomCount = meta.slots - focusSpent
	let hits = 0
	for (let i = 0; i < meta.slots; i++) {
		if (i >= randomCount) {
			slots.push('focus')
			hits += 1
		} else {
			const rv = rollBossSlot(room.seed, nextSeq, seatIdx, i)
			if (rv < accuracy) {
				slots.push('hit')
				hits += 1
			} else {
				slots.push('miss')
			}
		}
	}

	const qte = normalizeQte(input.qte)
	const perfect = hits === meta.slots
	p.totalHits += hits
	p.totalSlots += meta.slots
	if (perfect) p.perfectTurns += 1

	let force = hits * meta.pullPerHit * (perfect ? BOSS_PERFECT_MULT : 1) * BOSS_QTE_MULT[qte]
	let guarded = false
	let shieldBroken = false
	let rallied = false

	if (cardId === 'guard' && hits >= 2) {
		guarded = true
		room.partyGuardTurns = 1
	}
	if (cardId === 'smash' && hits >= 2) {
		force *= BOSS_SMASH_MULT
		if (room.boss.shieldActive) {
			room.boss.shieldActive = false
			shieldBroken = true
		}
	}
	if (cardId === 'rally' && hits >= 3) {
		rallied = true
		room.partyBuffTurns = 2
		for (const u of activeSeats(room)) {
			const m = room.players[u]
			m.hp = Math.min(m.maxHp, m.hp + BOSS_RALLY_HEAL)
			gainFocus(m, 1)
		}
	}
	const terrain = room.terrain[p.lane]
	if (cardId === 'power' || cardId === 'smash') {
		// 物攻不能移動，上面已經把 stay 加過 1，這裡要用出手前的回合數
		force *= stayMult(p.stay - 1)
		if (terrain.id === 'rune' && terrain.state === 'intact') force *= BOSS_RUNE_MULT
	}

	const buffMult = room.partyBuffTurns > 0 ? BOSS_RALLY_MULT : 1
	const resist = room.boss.shieldActive ? BOSS_SHIELD_RESIST : 1
	const damage = Math.round(force * buffMult * BOSS_DMG_SCALE * resist)
	damageBoss(room, damage)

	// 只有普攻能回專注：重擊之間必須穿插普攻，換位才有時機
	if (cardId === 'steady') gainFocus(p, qte === 'perfect' ? 2 : 1)
	return commitAction(
		room,
		uid,
		{
			roll: {
				card: cardId,
				focusSpent,
				slots,
				hits,
				perfect,
				qte,
				force,
				accuracy,
				focusAfter: p.focus,
			},
			damage,
			guarded,
			shieldBroken,
			rallied,
			fromLane,
		},
		now,
	)
}

function executePlayerDefense(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now: number,
): BossSubmitResult {
	const p = room.players[uid]
	const pend = room.pendingHits[uid]
	if (!p || p.downed || !pend || room.phase !== 'boss_turn' || room.defendedUids.includes(uid)) {
		return REJECTED(room)
	}
	const lastHit = pend.hits[pend.hits.length - 1]
	// 連擊還沒打完就回報：照單收下，但一律算全中（拒收會讓前端卡到逾時）
	const tooEarly = now - room.phaseStartedAt < lastHit - 250
	const inputs = tooEarly ? [] : cleanInputs(input.inputs, lastHit)
	const bonus = room.partyGuardTurns > 0 ? BOSS_GUARD_BONUS_MS : 0
	const { results } = judgeDefense(pend.hits, inputs, bonus)
	const parries = results.filter((x) => x === 'parry').length
	const dodges = results.filter((x) => x === 'dodge').length
	const hitsTaken = pend.hits.length - parries - dodges
	// 反擊只給在目標站位、沒躲在石柱後、每段都格擋的人
	const fullParry = parries === pend.hits.length && !pend.covered && !pend.aftershock

	p.totalParries += parries
	// 每次防守最多回 1 專注，物攻才不會無限連發
	gainFocus(p, Math.min(1, parries))
	room.pendingDefenses[uid] = { parries, dodges, hitsTaken, fullParry }
	room.defendedUids.push(uid)
	const allDefended = advanceIfReady(room, now)
	return { resolved: allDefended, accepted: true, winner: room.winner }
}

/** 統一入口：依 kind 執行我方出招（attack）或霸王回合防禦回報（defend） */
export function submitBossTurn(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now = Date.now(),
): BossSubmitResult {
	if (room.status !== 'playing') {
		return { resolved: false, accepted: false, winner: room.winner }
	}
	if (input.kind === 'defend') {
		return executePlayerDefense(room, uid, input, now)
	}
	if (input.kind === 'topple') return executeTopple(room, uid, input, now)
	if (input.kind === 'rescue') return executeRescue(room, uid, input, now)
	return executePlayerAttack(room, uid, input, now)
}

/** 向下相容端點別名 */
export const submitBossBeat = submitBossTurn

/** 逾時保護：多人時防止隊友斷線卡住回合（只有一位真人時 player_turn 不強制逾時，讓玩家從容思考） */
export function bossTick(room: BossRoomState, now = Date.now()): boolean {
	if (room.status !== 'playing') return false
	if (room.phase === 'player_turn') {
		if (humanSeats(room).length <= 1) return false
		if (now - room.phaseStartedAt < BOSS_PLAYER_TIMEOUT_MS) return false
		for (const uid of activeSeats(room)) {
			if (!room.actedUids.includes(uid)) {
				executePlayerAttack(room, uid, { card: 'steady', focus: 0, qte: 'good' }, now)
				if (room.status !== 'playing' || room.phase !== 'player_turn') break
			}
		}
		return true
	}
	if (room.phase === 'boss_turn' && room.bossPattern) {
		if (now - room.phaseStartedAt < BOSS_DEFENSE_TIMEOUT_MS) return false
		for (const uid of activeSeats(room)) {
			if (!room.defendedUids.includes(uid)) {
				executePlayerDefense(room, uid, {}, now)
				if (room.status !== 'playing' || room.phase !== 'boss_turn') break
			}
		}
		return true
	}
	return false
}

export function resetBossToLobby(room: BossRoomState): void {
	room.status = 'lobby'
	room.winner = null
	room.boss = freshBoss()
	room.phase = 'player_turn'
	room.phaseStartedAt = 0
	room.turnNo = 1
	room.actedUids = []
	room.defendedUids = []
	room.pendingDefenses = {}
	room.bossPattern = null
	room.strikeLane = null
	room.stuckTurns = 0
	room.pendingHits = {}
	room.partyGuardTurns = 0
	room.partyBuffTurns = 0
	room.actionSeq = 0
	room.defenseSeq = 0
	room.lastAction = null
	room.lastDefense = null
	for (const uid of room.seatOrder) {
		const { name, hero, bot } = room.players[uid]
		room.players[uid] = freshBossPlayer(uid, name, hero, bot)
	}
	room.terrain = defaultTerrain()
	room.candidates = []
	syncPartyHp(room)
}

export function formatBossShare(room: BossRoomState): string {
	const names = room.seatOrder.map((u) => room.players[u]?.name ?? u)
	const lines = [`⚔️ **Boss 對決戰報**（反應式回合制・${room.boss.maxHp} HP）`]
	if (room.status === 'lobby' || room.seatOrder.length === 0) {
		lines.push(`尚無討伐隊（支援 ${BOSS_MIN_PLAYERS}~${BOSS_MAX_PLAYERS} 人），一起來討伐霸王吧！`)
		return lines.join('\n')
	}
	lines.push(`👥 討伐隊：${names.join('、')}`)
	if (room.winner === 'village') {
		lines.push(
			`🏆 **討伐成功！** 第 ${room.turnNo} 回合擊潰霸王・剩餘 HP ${Math.ceil(room.partyHp)}/${room.partyMaxHp}`,
		)
	} else if (room.winner === 'boss') {
		lines.push(
			`💀 **討伐失敗…** 隊伍全滅（Boss 剩餘 HP ${Math.ceil(room.boss.hp)}/${room.boss.maxHp}）`,
		)
	} else {
		lines.push(
			`⚔️ 第 ${room.turnNo} 回合・Boss ${Math.ceil(room.boss.hp)}/${room.boss.maxHp}・隊伍 HP ${Math.ceil(room.partyHp)}/${room.partyMaxHp}`,
		)
	}
	return lines.join('\n')
}
