// 走位回合制戰鬥的規則核心。魔王是哪一隻由資料（bossdata.ts）決定，這裡不認得任何一隻。
// 一回合：
//   player_turn：看得到招名與兩個候選範圍。每人 4 點，走動、出招、推柱、救人，順序自由
//   boss_turn：全員結束後才抽出實際範圍。範圍內要擋整套，範圍外只挨最後的餘波，躲在掩體後再少一段
// 傷害沒有運氣成分，只看位置與按鍵節奏；前端可以直接 import 這個檔做預覽。
import { climbBetween, climbOn, dropHurt, groundAt, heightAt, levelAt, zoneAt } from './heights.js'
import type { Errand } from './agenda.js'
import { TOWER, type Journey } from './journey.js'
import { areaOf } from './walk/index.js'
import { type Combo, comboFor, type ComboId } from './combos.js'
import {
	angleFrom,
	type Body,
	canStand,
	coverFor,
	dist,
	findPath,
	fromAbove,
	HERO_R,
	inAny,
	moveCost,
	nearestSpot,
	radiusOf,
	type Rect,
	type Solid,
	turnBetween,
	onFloor,
	pathLength,
	type Shape,
	type Vec,
	streetOf,
} from './arena.js'
import { type Act, curtainOf } from './acts.js'
import type { ArenaContext } from './arenaChanges.js'
import { advance, type EventLog, type Plight, type StageEvent } from './events.js'
import { FRESH, type Past, type Stance } from './openings.js'
import { asPowered, type IdlePower, powered } from './power.js'
import { deviceOf, devicesOf, type DeviceView } from './devices.js'
import { type DeviceSpot, groundOf, type Laid, type Lamp, layoutOf, layoutsOf } from './layout.js'
import { coatsOf } from './body.js'
import type {
	BossMove,
	BossPhase,
	Encounter,
	FoeDef,
	FoePlacement,
	Scene,
	Zone,
} from './bossdata.js'
import { OLDTOWN_FIGHT } from './bosses/goblins.js'
import { GATE_HALL } from './bosses/brann.js'
import { WIND_SHAFT } from './bosses/blackwing.js'
import { CHILDREN } from './bosses/eve.js'
import {
	agedDecoys,
	DECOY_GRASP,
	DECOYS,
	decoyUid,
	type DecoyKind,
	type DecoyState,
	placed,
} from './decoys.js'
import { CHILL, ECHO_REST, lightsOf, lightAt, litAt } from './echoes.js'
import { MINERS } from './bosses/miners.js'
import { QUEUE } from './bosses/queue.js'
import { STRINGER_FIGHT } from './bosses/stringer.js'
import { WALLED_UP } from './bosses/timekeeper.js'
import { COURT } from './bosses/court.js'
import { FIELD_FIGHT } from './bosses/field.js'
import { FREIGHT_FIGHT } from './bosses/freight.js'
import { GATE_FIGHT, YARD_FIGHT } from './bosses/herlan.js'
import { DRILL, HARD_DRILL } from './bosses/quintain.js'
import { hungGround, intact } from './strings.js'
import { equip, type Owned, type TraitContext, wearable } from './gear.js'
import { DEFEAT_ALL } from './goals.js'
import { ageGround } from './ground.js'
import { welling } from './springs.js'
import { HEROES, heroOf, sourcesOf } from './heroes.js'
import { ageProps, type Ground, kindle } from './kindle.js'
import { type Item, type ItemId, ITEMS, type Pack, packed } from './items.js'
import { loadoutOf } from './loadout.js'
import {
	firstLesson,
	type Lesson,
	type LessonFacts,
	lessonProgress,
	type LessonState,
	type LessonView,
	nextLesson,
} from './lessons.js'
import type { FoeGuard } from './guards.js'
import type { MoveContext, MoveEffect } from './moves.js'
import { anyoneActing, clockRate, freezes, isPace, type PaceState } from './pace.js'
import { holds } from './outline.js'
import { type Cavein, type PropKind, propOf, type PropState } from './props.js'
import { type Block, roll as rollCart, type Roll } from './rails.js'
import { pour, ruleOf, stir } from './reactions.js'
import { eased, resistOf, roundHp } from './resist.js'
import { afflict, reactionHurt, searOf, type Soaked, soak, standsIn } from './soak.js'
import { contact, endure, trail, underfoot } from './contact.js'
import type { Delivery, ElementSource, Flasks } from './sources.js'
import {
	addStatus,
	boundBy,
	cleansed,
	dealtWith,
	edgeOn,
	endStatus,
	hasStatus,
	mendingOf,
	paceWith,
	confusedBy,
	glideWith,
	payTax,
	shatter,
	soothed,
	slackWith,
	slowed,
	soiled,
	sourcesWith,
	spendStrikes,
	STATUSES,
	type StatusState,
	strikesWith,
	takenWith,
	tickStatuses,
	unguarded,
	weighedDown,
} from './status.js'
import {
	BLAST_REACH,
	type Element,
	type Flash,
	icyLength,
	type Reaction,
	standingIn,
	type Surface,
	SURFACE_R,
	SURFACE_TURNS,
} from './surfaces.js'
import type { Relay } from './throng.js'
import { type Trap, trapOf } from './traps.js'
import { type Target, targetOf } from './targets.js'
import type { Arrival, Travel } from './travel.js'
import {
	FALL_DMG,
	FALL_TAX,
	type Gust,
	gustAt,
	haulSpot,
	type Hold,
	averted,
	holdAt,
	inDraft,
	type Shove,
	shove,
	waft,
} from './wind.js'

export type BossCardId = 'steady' | 'power' | 'smash' | 'guard' | 'rally'
export type BossActId = BossCardId | 'topple' | 'rescue' | 'device' | 'item'
export type BossQteGrade = 'perfect' | 'good' | 'miss'
export type Tempo = 'quick' | 'even' | 'late'
export type HitResult = 'parry' | 'dodge' | 'hit'

/** 開場前登記；測試會加入假的遭遇戰 */
export const ENCOUNTERS: Record<string, Encounter> = {
	[GATE_FIGHT.id]: GATE_FIGHT,
	[YARD_FIGHT.id]: YARD_FIGHT,
	[FIELD_FIGHT.id]: FIELD_FIGHT,
	[FREIGHT_FIGHT.id]: FREIGHT_FIGHT,
	[DRILL.id]: DRILL,
	[HARD_DRILL.id]: HARD_DRILL,
	[COURT.id]: COURT,
	[GATE_HALL.id]: GATE_HALL,
	[MINERS.id]: MINERS,
	[WIND_SHAFT.id]: WIND_SHAFT,
	[CHILDREN.id]: CHILDREN,
	[WALLED_UP.id]: WALLED_UP,
	[QUEUE.id]: QUEUE,
	[STRINGER_FIGHT.id]: STRINGER_FIGHT,
	[OLDTOWN_FIGHT.id]: OLDTOWN_FIGHT,
}

// ── 數值 ──
export const TURN_AP = 4
export const MAX_AP = 6
export const COST: Record<BossActId, number> = {
	steady: 2,
	power: 3,
	smash: 3,
	guard: 2,
	rally: 3,
	topple: 2,
	rescue: 2,
	device: 2,
	item: 1,
}
export const BASE_DMG: Record<BossActId, number> = {
	steady: 13,
	power: 32,
	smash: 22,
	guard: 5,
	rally: 5,
	topple: 40,
	rescue: 0,
	device: 60,
	item: 0,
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
	device: 1,
	item: 0,
}
export const BOSS_QTE_MULT: Record<BossQteGrade, number> = { perfect: 1.3, good: 1, miss: 0.65 }
/** 走不到這麼遠就算沒換位置 */
export const SETTLED = 1.5
export const FLANK_ANGLE = 0.6
export const FLANK_MULT = 1.25
export const SHIELD_RESIST = 0.35
export const RALLY_HEAL = 15
/** 守護與戰吼影響多遠的隊友 */
export const AURA = 4
export const TOUCH = 1.9
export const COUNTER_DMG = 26
export const COUNTER_NEAR = 1.5
/** 第幾次被救起，回多少血：越救越虛弱 */
export const RESCUE_RATIOS = [0.3, 0.2, 0.1]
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
/** 上一個敵人揮完，下一個隔多久才出手；剛被反擊就等反擊演完 */
export const SWING_GAP_MS = 900
export const COUNTER_SHOW_MS = 3200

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
	/** 這回合施過幾次法 */
	casts: number
	/** 腰上每種瓶子剩幾個 */
	flasks: Flasks
	/** 包裡的藥與油脂各剩幾份 */
	items: Pack
	/** 其中自己帶來的還剩幾份：先用掉關卡發的。沒帶就不寫 */
	bag?: Pack
	/** 身上穿戴的裝備；沒有就不寫 */
	gear?: readonly Owned[]
	/** 這回合沾過火了：一回合只能沾一次 */
	lit: boolean
	/** 連續幾回合沒走動：越久越容易被盯上 */
	stay: number
	/** 回合開始時的位置 */
	from: Vec
	/** 最近一次走動的路線與流水號，畫面用 */
	path: Vec[]
	steps: number
	/** 這回合自己走了幾步 */
	hops: number
	/** 這回合替人擋過幾次 */
	wards: number
	/** 身上沾著的東西、增益與減益，和敵人同一套 */
	statuses: StatusState[]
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
export interface FoeState extends Vec {
	/** 在這場裡的編號，中途加入的也不會重複 */
	id: string
	/** 第幾個：亂數靠它錯開 */
	slot: number
	hp: number
	maxHp: number
	shieldActive: boolean
	/** 第幾階段，從 0 起 */
	stage: number
	/** 最後一個階段 */
	raged: boolean
	/** 面向：-1 左、0 正中、1 右 */
	facing: number
	/** 這回合要用的招 */
	move: string
	statuses: StatusState[]
	/** 預告的兩個候選範圍 */
	candidates: [Shape[], Shape[]] | null
	/** 這一招要推的是第幾個東西（車） */
	cart?: number
	/** 公布的行程：第一項就是這回合。只有照行程走的敵人才有 */
	agenda?: Errand[]
	/** 一共排過幾項。一回合可能劃掉兩項，所以不能照回合數排 */
	planned?: number
	/** 這回合上一個碰到牠的隊友，連續技要換人接 */
	touchedBy?: string
	/** 照行程走了幾回合：越久越快 */
	beats?: number
	/** 這回合已經蓄力多久（毫秒） */
	charge: number
	/** 這回合能忍多久（毫秒），null 是會一直等。回合開始時定好：中途被打進下一階段，不會突然就等不及 */
	patience: number | null
	/** 場地已經隨牠變到第幾階段 */
	arenaStage: number
	/** 哪些階段的開場招已經出過 */
	opened?: number
	/** 這回合打不到任何人，只靠過去 */
	holding?: boolean
	/** 最近一次走過來的路線與流水號，畫面用 */
	path?: Vec[]
	steps?: number
	/** 離地多高（公尺）；沒寫就是在地上 */
	y?: number
	/** 站在高處不下來，等事件叫牠下來；和 y 一起寫，不是在飛 */
	perched?: boolean
	/** 摔懵了：到這一回合為止都出不了手 */
	stunned?: number
	/** 是誰的分身：一起預告，但不出手、不佔回合，倒下也不算數 */
	echo?: string
	/** 還沒到場：不在場上，也不能打 */
	absent?: boolean
	/** 分身被打散、群眾倒下後，還要幾回合才再出現 */
	fading?: number
	/** 這回合各人對牠造成的傷害：牠會轉向打最痛的人 */
	threat: Record<string, number>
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
	/** 打的是誰 */
	foe?: string
	flank: boolean
	shieldBroken: boolean
	/** 受守護或戰吼影響的人 */
	reached: string[]
	target?: string
	/** 推倒的是第幾個 */
	prop?: number
	/** 頂板塌下來砸到的自己人各掉多少血 */
	crushed?: Record<string, number>
	/** 推的是車：停在哪裡 */
	rolled?: Vec
	/** 接成了哪一種隊友連續技 */
	combo?: ComboId
	/** 用掉的道具 */
	item?: ItemId
	at: number
	/** 用的是哪一個機關 */
	device?: string
	/** 拉發的陷阱打到誰 */
	shot?: Shot
}
export interface Shot {
	traps: string[]
	hurt: Record<string, number>
	foes: Record<string, number>
}
export interface Blown {
	from: Vec
	/** 掉下去的是離開地面的那一點；人已經被拉回繫繩點 */
	to: Vec
	fell: boolean
}
export interface BossDefenseRecord {
	seq: number
	/** 誰出的手 */
	foe: string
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
	/** 站在火裡的人掉的血；著火的敵人記在 burnedFoes */
	burned: Record<string, number>
	/** 站在分身範圍裡的人各少了多少血 */
	chilled?: Record<string, number>
	burnedFoes: Record<string, number>
	/** 火勢蔓延，又燒起幾塊 */
	spread: number
	/** 被風或翅膀推走的人：從哪裡到哪裡、有沒有掉下去 */
	blown?: Record<string, Blown>
	/** 陷阱發動：哪幾個、打到誰各掉多少血 */
	shot?: Shot
	/** 推出去的車：第幾個、停在哪、撞到哪個同伴 */
	rolled?: Strike['rolled']
	at: number
}
/** 最近一次往地上放東西：畫面照這份演出 */
export interface Spill extends Vec {
	seq: number
	at: number
	/** 施放的人；魔王留下的是空字串 */
	by: string
	element: Element
	level: number
	/** 打在誰身上；丟在地上就沒有 */
	foe?: string
	/** 打在哪個自己人身上 */
	mate?: string
	/** 怎麼送過去的；魔王留下的沒有 */
	via?: Delivery
	/** 推過去的東西潑出來的：第幾個 */
	prop?: number
	reactions: (Reaction & { hurt: Record<string, number>; foes: Record<string, number> })[]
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
	/** 打哪一個敵人；沒說就是最近的 */
	foe?: string
	/** 防守的是第幾次出手；晚到的不會算到下一個敵人頭上 */
	strike?: number
	element?: string
	/** 用哪一個機關 */
	device?: string
	/** 用哪一種道具 */
	item?: string
	/** 此刻在做什麼，見 pace.ts */
	pace?: string
	/** 防守按鍵紀錄：相對於魔王出手起算的毫秒 */
	inputs?: unknown
}
/** 魔王這次怎麼揮：回合開始才決定 */
export interface Strike {
	/** 這一場的第幾次出手：同一回合可能有好幾次 */
	seq: number
	foe: string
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
	/** 這一下推出去的車：第幾個、停在哪、撞到哪個同伴 */
	rolled?: { prop: number; to: Vec; foe?: string }
}
export interface BossRoomState {
	status: 'lobby' | 'playing' | 'finished'
	seed: number
	/** 哪一場遭遇戰 */
	bossId: string
	hostUid: string | null
	seatOrder: string[]
	players: Record<string, BossPlayerState>
	foes: FoeState[]
	phase: 'player_turn' | 'boss_turn'
	phaseStartedAt: number
	turnNo: number
	/** 已結束回合的人 */
	actedUids: string[]
	defendedUids: string[]
	pendingDefenses: Record<string, Submission>
	pendingHits: Record<string, BossPendingHits>
	strike: Strike | null
	/** 這回合還沒出手的敵人，依序 */
	queue: string[]
	/** 群眾的燈傳到哪裡；只有 Throng 的場合才有 */
	relay?: Relay
	/** 這回合出過手的：留在地上的東西要等全部揮完才放 */
	/** parts：把好幾招併在一起打的時候才有 */
	swung: { foe: string; shapes: Shape[]; parts?: Errand[] }[]
	strikeSeq: number
	props: PropState[]
	surfaces: Surface[]
	/** 我方留下的假人；沒有就不寫 */
	decoys?: DecoyState[]
	spill: Spill | null
	/** 各區剩下的掩護次數 */
	cover: Record<string, number>
	partyHp: number
	partyMaxHp: number
	actionSeq: number
	defenseSeq: number
	lastAction: BossActionRecord | null
	lastDefense: BossDefenseRecord | null
	winner: 'village' | 'boss' | null
	/** 第幾幕，從 0 起；沒有分幕的不寫 */
	act?: number
	/** 換幕的演出演到什麼時候 */
	curtain?: number
	/** 教學進度；一般戰鬥沒有 */
	lesson?: LessonState
	/** 從容：敵人等玩家想完，不蓄力 */
	calm: boolean
	/** 蓄力算到哪個時刻 */
	clockAt: number
	/** 每位真人此刻在做什麼 */
	paces: Record<string, PaceState>
	/** 每位 AI 下一步最早的時間 */
	botAt?: Record<string, number>
	/** 現在這一份 Layout 鋪出來的地面；沒有 Layout 的場地不寫 */
	ground?: Laid
	layout?: string
	/** 下一回合要換成哪一份 Layout、是誰弄的；沒有就不寫 */
	looming?: Looming
	/** 這一場是哪一種開場；只有一種的場地不寫 */
	opening?: string
	/** 發生過與有預兆的事 */
	events?: EventLog
	/** 這支隊伍在每一場的輸贏 */
	pasts?: Record<string, Past>
	/** 斷掉的弦；沒有弦的場地不寫 */
	cut?: string[]
	/** 每個機關用過幾次 */
	spent?: Record<string, number>
	/** 這回合敵人都出完手之後會吹的風；沒有風的場地不寫 */
	gust?: Gust | null
	/** 這回合已經被人拉發的陷阱；沒有就不寫 */
	loosed?: string[]
	/** 被關掉、停著的動力；都在轉就不寫 */
	still?: string[]
	/** 敵人已經拉了繩子、這回合結束就會重新轉起來的動力 */
	stirring?: string[]
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v))
export const defOf = (room: BossRoomState): Encounter => {
	const base = ENCOUNTERS[room.bossId]
	return room.ground ? { ...base, ...room.ground } : base
}

export interface Looming {
	readonly layout: string
	readonly by: string
}

/** 地面現在是哪一種：換 Layout 或斷了一條弦都算變了 */
export const groundKey = (room: Pick<BossRoomState, 'layout' | 'cut'>): string =>
	room.layout ? [room.layout, ...(room.cut ?? [])].join('/') : ''
/** 最近一次變的是什麼：斷的那條弦，或換上的 Layout */
export const changeOf = ({ layout, cut }: Pick<BossRoomState, 'layout' | 'cut'>): string =>
	cut?.length ? `cut-${cut.at(-1)}` : (layout ?? '')

// ── 敵人 ──────────────────────────────────────────

export const livingFoes = (room: BossRoomState): FoeState[] => room.foes.filter((f) => f.hp > 0)
/** 群眾裡提著燈的那一個；沒有群眾的場合一律沒有 */
export const bearerOf = (room: BossRoomState): FoeState | undefined => {
	const foe = room.relay?.bearer ? foeById(room, room.relay.bearer) : undefined
	return foe && foe.hp > 0 ? foe : undefined
}
/** 有人提著走的那盞燈 */
export const CARRIED = 'carried'
/** 場上的燈，包括有人提著走的 */
const lampsOf = (room: BossRoomState): readonly Lamp[] => {
	const { lamps = [], throng } = defOf(room)
	const foe = throng && bearerOf(room)
	return foe ? [...lamps, { id: CARRIED, x: foe.x, z: foe.z, r: throng.glow }] : lamps
}
/** 打這一個有多少進展 0～1：群眾裡只有提燈的算數。AI 挑對象用 */
export const meritOf = (room: BossRoomState, foe: FoeState): number => {
	const { throng } = defOf(room)
	if (!throng || !room.relay || bearerOf(room) === foe) return 1
	return throng.still(foe.id, room.relay) ? 0.05 : 0.3
}
/** 這個人分不分得出這是本尊還是分身：照得到光就看得見影子。沒有分身的場合一律分得出 */
export const discerns = (room: BossRoomState, foe: FoeState): boolean =>
	!room.foes.some((f) => f.echo) || litAt(foe, { lamps: lampsOf(room), surfaces: room.surfaces })
/** 場上照得出影子的光，給畫面用 */
export const roomLights = (room: BossRoomState): Lamp[] =>
	lightsOf({ lamps: lampsOf(room), surfaces: room.surfaces })
/** 這個敵人是真的還是誰的分身：分身的血、蓄力都照本尊顯示，介面才不會露餡 */
export const trueSelf = (room: BossRoomState, foe: FoeState): FoeState =>
	(foe.echo && foeById(room, foe.echo)) || foe
/** 主角：提燈的那一個，沒有就是第一個還站著的；都倒了就是第一個 */
export const leadFoe = (room: BossRoomState): FoeState =>
	bearerOf(room) ?? livingFoes(room)[0] ?? room.foes[0]
export const foeById = (room: BossRoomState, id: unknown): FoeState | undefined =>
	room.foes.find((f) => f.id === id)
/** 離某處最近、還站著的敵人 */
export const nearestFoe = (room: BossRoomState, at: Vec): FoeState =>
	livingFoes(room).reduce((a, b) => (dist(b, at) < dist(a, at) ? b : a), leadFoe(room))
/** 這個敵人是哪一種 */
export const kindOf = (room: BossRoomState, foe: FoeState): FoeDef =>
	(defOf(room).foes.find((f) => f.id === foe.id) ?? defOf(room).foes[0]).foe
export const phaseOf = (room: BossRoomState, foe: FoeState): BossPhase =>
	kindOf(room, foe).phases[foe.stage]
/** 傷害隨人數調整 */
export const powerOf = (room: BossRoomState, foe: FoeState): number =>
	kindOf(room, foe).power[clamp(room.seatOrder.length, 1, 4) - 1]
export const moveOf = (room: BossRoomState, foe: FoeState): BossMove => {
	const { moves } = kindOf(room, foe)
	return moves.find((m) => m.id === foe.move) ?? moves[0]
}
const effectsOf = (room: BossRoomState, foe: FoeState, move: string): readonly MoveEffect[] =>
	kindOf(room, foe).moves.find((m) => m.id === move)?.effects ?? []
/** 正面朝哪個角度 */
export const facingOf = (room: BossRoomState, foe: FoeState): number =>
	foe.facing * kindOf(room, foe).turn
/** 近身：近戰全額、遠程打折 */
export const isNear = (room: BossRoomState, foe: FoeState, at: Vec): boolean =>
	dist(foe, at) <= kindOf(room, foe).near && inReachUp(room, foe, at)
/** 兵器往上搆得到多高 */
export const REACH_UP = 1.2
/** 站在高處的人，兵器往下搆得到多低 */
export const REACH_DOWN = 1
/** 高低差太多，近戰搆不著：牠飛得太高，或自己站得比牠的頭還高 */
export const inReachUp = (room: BossRoomState, foe: FoeState, at: Vec): boolean => {
	const mine = heightAt(defOf(room), at)
	const { tall } = kindOf(room, foe)
	if (tall !== undefined && mine - (foe.y ?? 0) - tall > REACH_DOWN) return false
	return !foe.y || foe.y - mine <= REACH_UP
}
/** 反擊牠的演出多長 */
export const reelOf = (room: BossRoomState, foe: FoeState): number =>
	kindOf(room, foe).reel ?? COUNTER_SHOW_MS
/** 正在出手的敵人 */
export const swingingFoe = (room: BossRoomState): FoeState | undefined =>
	foeById(room, room.strike?.foe)

/** 正在上的那一課；一般戰鬥沒有 */
export const lessonOf = (room: BossRoomState): Lesson | undefined =>
	room.lesson && defOf(room).lessons?.[room.lesson.step]
const scriptOf = (room: BossRoomState) => lessonOf(room)?.scriptFor(!!room.lesson?.guided)
/** 這時候收不收這個操作：教學只開放正在教的那一件事 */
export const allowed = (room: BossRoomState, kind: string, card?: string): boolean =>
	lessonOf(room)?.allows(kind, card) ?? true
const seatsOf = (room: BossRoomState): number => defOf(room).seats ?? BOSS_MAX_PLAYERS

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

export { heightAt, levelAt, zoneAt }

// ── 位置 ──────────────────────────────────────────

const inKind = (room: BossRoomState, kind: Surface['kind'], at: Vec): boolean =>
	standingIn(room.surfaces, kind, at, levelAt(defOf(room), at))
/** 這個人站在這裡，魔王出手後會被身上與腳下的元素傷掉多少 */
export const burnAt = (room: BossRoomState, p: BossPlayerState, at: Vec): number =>
	room.surfaces.length || soiled(p)
		? endure(
				{ ...soakedHero(room, p), ...pick(at), level: levelAt(defOf(room), at) },
				room.surfaces,
			).hurt
		: 0
export const steamAt = (room: BossRoomState, at: Vec): boolean => inKind(room, 'steam', at)
/** 會沾上元素的：主角、隊友、小怪、魔王 */
export type Host = FoeState | BossPlayerState
export const isHero = (h: Host): h is BossPlayerState => 'uid' in h
export const soakedOf = (room: BossRoomState, h: Host): Soaked =>
	isHero(h) ? soakedHero(room, h) : soakedFoe(room, h)
export const soakedHero = (room: BossRoomState, p: BossPlayerState): Soaked => ({
	x: p.x,
	z: p.z,
	build: 'hero',
	level: levelAt(defOf(room), p),
	grounded: true,
	statuses: p.statuses,
	resists: [...loadoutOf(p).resists, ...sourcesWith(p)],
})
/** 敵人沾上元素時要看的那一面 */
export const soakedFoe = (room: BossRoomState, foe: FoeState): Soaked => {
	const { body, resists = {} } = kindOf(room, foe)
	const { x, z, statuses } = foe
	return {
		x,
		z,
		build: 'boss',
		level: 0,
		grounded: !!body && !foe.y,
		statuses,
		resists: [{ origin: 'nature', resists }, ...sourcesWith(foe)],
	}
}
/** 牠是不是真的踩在這塊地面裡。嵌在場景裡的魔王碰不到地 */
export const treads = (
	room: BossRoomState,
	foe: FoeState,
	s: Vec & { r: number; level: number },
): boolean => standsIn(soakedFoe(room, foe), s)
export const treadsOn = (room: BossRoomState, foe: FoeState, kind: Surface['kind']): boolean =>
	room.surfaces.some((s) => s.kind === kind && treads(room, foe, s))
/** 離牠的身體邊緣多遠 */
export const edgeGap = (room: BossRoomState, foe: FoeState, at: Vec): number =>
	Math.max(0, dist(foe, at) - kindOf(room, foe).foot)
/** 身旁有沒有火可以沾：場景裡的、地上的、燒著的東西 */
export function flameNear(room: BossRoomState, at: Vec): boolean {
	const def = defOf(room)
	const level = levelAt(def, at)
	return (
		(!level && !!def.flames?.some((f) => dist(f, at) <= TOUCH)) ||
		room.surfaces.some((s) => s.kind === 'fire' && s.level === level && dist(s, at) < s.r + 0.8) ||
		(!level && room.props.some((c) => c.standing && !!c.burn && dist(c, at) <= TOUCH))
	)
}
/** 還站著的成員：出招、防守、逾時與勝負都只看他們 */
export function activeSeats(room: BossRoomState): string[] {
	return room.seatOrder.filter((u) => room.players[u] && !room.players[u].downed)
}
/** 別人占住的位置；倒地的人也占著 */
export const othersOf = (room: BossRoomState, uid: string): Vec[] =>
	room.seatOrder.filter((u) => u !== uid && room.players[u]).map((u) => room.players[u])

/** 佔著位置的敵人 */
const bodiesOf = (room: BossRoomState, except?: FoeState): Body[] =>
	livingFoes(room).flatMap((f) => {
		const { body } = kindOf(room, f)
		return body && !f.y && f !== except ? [{ body, x: f.x, z: f.z, standing: true }] : []
	})
/** 擋路的全部東西：立著的東西與敵人 */
export function solidsOf(room: BossRoomState, props = room.props): readonly Solid[] {
	const bodies = bodiesOf(room)
	// 長條的東西不是一個大圓：換成幾個小的
	const list: readonly Solid[] = props.some((c) => propOf(c).feet.length)
		? props.flatMap((c): Solid[] => {
				const { feet } = propOf(c)
				if (!feet.length || !c.standing) return [c]
				return feet.map((f) => ({ body: f.r, x: c.x + f.x, z: c.z + f.z, standing: true }))
			})
		: props
	return bodies.length ? [...list, ...bodies] : list
}

/** 從一區走到另一區，要多花幾點攀爬 */
export const climbCost = (p: BossPlayerState, from?: Zone, to?: Zone): number =>
	loadoutOf(p).nimble ? 0 : climbBetween(from, to)

/** 1 點走幾公尺：腳程，再算上身上的冰 */
export const strideOf = (p: BossPlayerState): number => loadoutOf(p).stride * paceWith(p)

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
	const solids = solidsOf(room)
	if (!canStand(def.floor, solids, othersOf(room, uid), to)) return null
	const path = findPath(def.floor, solids, p, to)
	if (!path) return null
	const len = pathLength(p, path)
	if (len < 0.05) return null
	// 冰上滑過去的那一段不花力氣
	const stride = strideOf(p)
	const far = len - icyLength(room.surfaces, p, path, (q) => levelAt(def, q))
	const walk = moveCost(far, p.spare, stride)
	const paid = Math.max(0, walk - (p.hops ? 0 : glideWith(p)))
	const climb = loadoutOf(p).nimble ? 0 : climbOn(def, p, path)
	if (paid + climb > p.ap) return null
	return { path, cost: paid + climb, spare: Math.max(0, p.spare + walk * stride - far) }
}

/** 指偏了、指到掩護或別人腳下：旁邊這麼近還有站得住的地方，就當作是指那裡 */
export const AIM_SLACK = 0.6
/** 離 to 最近、現在走得到的地方；to 本身就行的話就是 to。附近都不行是 null */
export function aimNear(room: BossRoomState, uid: string, to: Vec, slack = AIM_SLACK): Vec | null {
	if (planMove(room, uid, to)) return to
	for (let r = 0.15; r <= slack + 1e-6; r += 0.15)
		for (let i = 0; i < 16; i++) {
			const a = (i / 16) * Math.PI * 2
			const at = {
				x: Math.round((to.x + Math.sin(a) * r) * 100) / 100,
				z: Math.round((to.z + Math.cos(a) * r) * 100) / 100,
			}
			if (planMove(room, uid, at)) return at
		}
	return null
}

/** 牠沒面向的那一側 */
export const isFlank = (room: BossRoomState, at: Vec, foe = nearestFoe(room, at)): boolean =>
	offFront(room, foe, at) > (guardOf(room, foe)?.flank ?? FLANK_ANGLE)
const offFront = (room: BossRoomState, foe: FoeState, at: Vec): number =>
	turnBetween(angleFrom(foe, at), facingOf(room, foe))
/** 此刻舉著的防護；門戶大開時沒有 */
export const guardOf = (room: BossRoomState, foe: FoeState): FoeGuard | undefined =>
	unguarded(foe) ? undefined : kindOf(room, foe).guard
/** 從這裡打過去，防護放過幾成 */
export const throughGuard = (room: BossRoomState, foe: FoeState, at: Vec): number =>
	guardOf(room, foe)?.through(offFront(room, foe, at)) ?? 1

/** 這回合走開夠遠就重新算起 */
export const stayMult = (p: BossPlayerState, at: Vec): number =>
	loadoutOf(p).footing(dist(at, p.from) >= SETTLED, p.stay)

/** 看不清楚時打得到幾成：挨打的站得越亮越清楚，敵我都一樣。不暗的場地都是 1 */
export const seenThrough = (room: BossRoomState, at: Vec): number => {
	const { murk = 0 } = defOf(room)
	return murk ? 1 - murk * (1 - lightAt(at, { lamps: lampsOf(room), surfaces: room.surfaces })) : 1
}

/** 從某處出這一招的傷害（節奏「好」）；打不到是 0 */
export function damageFrom(
	room: BossRoomState,
	uid: string,
	card: BossActId,
	at: Vec = room.players[uid],
	foe: FoeState = nearestFoe(room, at),
): number {
	const def = defOf(room)
	const p = room.players[uid]
	if (card === 'topple') {
		const i = propNear(room, at)
		return i < 0 || foe.y ? 0 : tippedOnto(room, i, foe, at)
	}
	const own = loadoutOf(p)
	const { melee } = own
	const near = isNear(room, foe, at)
	if (melee && (dist(foe, at) > kindOf(room, foe).reach || !inReachUp(room, foe, at))) return 0
	const zone = zoneAt(def, at)
	const shield = foe.shieldActive && card !== 'smash' ? SHIELD_RESIST : 1
	return (
		BASE_DMG[card] *
		own.might *
		own.atRange(near) *
		(isFlank(room, at, foe) ? FLANK_MULT : 1) *
		(melee ? 1 : (zone?.ranged ?? 1)) *
		(zone?.out ?? 1) *
		dealtWith(p) *
		own.dealt({
			moved: dist(at, p.from) >= SETTLED,
			flank: isFlank(room, at, foe),
			foe,
			weight: BASE_DMG[card] / BASE_DMG.smash,
			walked: dist(at, p.from),
			wind: room.gust?.force ?? 0,
			gap: edgeGap(room, foe, at),
		}) *
		takenWith(foe) *
		stayMult(p, at) *
		shield *
		throughGuard(room, foe, at) *
		seenThrough(room, foe) *
		// 出手靠魔力的，要過得了對方的魔力抗性
		(own.arcane ? 1 - resistOf(soakedFoe(room, foe).resists, 'magic') : 1) *
		(comboWith(room, uid, card, at, foe)?.boost ?? 1)
	)
}
/** 從某處出這一招，會接成哪一種隊友連續技 */
export const comboWith = (
	room: BossRoomState,
	uid: string,
	card: BossActId,
	at: Vec,
	foe: FoeState,
): Combo | undefined =>
	comboFor({
		card,
		has: (id) => hasStatus(foe, id),
		flank: isFlank(room, at, foe),
		relay: foe.touchedBy !== undefined && foe.touchedBy !== uid,
	})

/** 在某處擋下整套，反擊打多少 */
export function counterFrom(room: BossRoomState, foe: FoeState, uid: string, at: Vec): number {
	const near = isNear(room, foe, at) ? COUNTER_NEAR : 1
	return COUNTER_DMG * near * loadoutOf(room.players[uid]).riposte
}

/** 站在這裡會不會被某一組範圍打到 */
export const threatened = (foe: FoeState, shapes: readonly Shape[], at: Vec, uid = ''): boolean =>
	inAny(shapes, foe, at, uid)

/** 替他擋掉一段的東西：蒸汽、石柱編號、區域，或沒有。從天而降與點名的攻擊只有蒸汽藏得住 */
export function coverAt(
	room: BossRoomState,
	foe: FoeState,
	shapes: readonly Shape[],
	at: Vec,
): { steam: true } | { prop: number } | { zone: string } | null {
	const def = defOf(room)
	if (steamAt(room, at)) return { steam: true }
	if (inAny(shapes.filter(fromAbove), foe, at)) return null
	const prop = coverFor(room.props, foe, at)
	if (prop >= 0) return { prop }
	const zone = zoneAt(def, at)
	return zone && room.cover[zone.id] > 0 ? { zone: zone.id } : null
}

/** 這一招最後幾段掃過全場 */
export const reachOf = (room: BossRoomState, foe: FoeState): number =>
	moveOf(room, foe).reach ?? phaseOf(room, foe).reach

/** 站在這裡會挨哪幾段：範圍內整套，範圍外只有餘波，掩護再少一段 */
export function hitsAt(
	room: BossRoomState,
	foe: FoeState,
	shapes: readonly Shape[],
	at: Vec,
	uid: string,
): { from: number; count: number; inside: boolean; cover: ReturnType<typeof coverAt> } {
	const n = strikesOf(room, foe)
	const inside = threatened(foe, shapes, at, uid) && !beneath(room, foe, moveOf(room, foe), at)
	const reach = shapes.length ? Math.min(n, reachOf(room, foe)) : 0
	const raw = inside ? n : reach
	const cover = raw ? coverAt(room, foe, shapes, at) : null
	const count = cover ? raw - 1 : raw
	return { from: n - count, count, inside, cover }
}

function stayIn(room: BossRoomState, foe: FoeState, shapes: readonly Shape[]): number {
	let best = 0
	for (const u of activeSeats(room)) {
		const p = room.players[u]
		if (threatened(foe, shapes, p, u)) best = Math.max(best, Math.min(2, p.stay))
	}
	return best
}
/** 身上結了冰、腳踩在冰上，都快不起來 */
const sluggish = (room: BossRoomState, foe: FoeState): boolean =>
	slowed(foe) || treadsOn(room, foe, 'ice')
/** 第一個候選（魔王面向或盯上的那邊）被選中的機率 */
export function oddsOfFirst(room: BossRoomState, foe: FoeState): number {
	if (!foe.candidates) return 0.5
	const [a, b] = foe.candidates
	const { agenda } = phaseOf(room, foe)
	if (agenda) return 1 - (sluggish(room, foe) ? 0 : agenda.haste(foe.beats ?? 0))
	const base = clamp(0.55 + 0.075 * (stayIn(room, foe, a) - stayIn(room, foe, b)), 0.3, 0.7)
	const muddle = confusedBy(foe)
	if (!room.decoys?.length && !muddle) return base
	return clamp(base + swayOf(room, foe, a, b) - muddle * leanOf(room, foe, a, b), 0.1, 0.9)
}
/** 看錯人的時候偏向人少的那邊：a 那邊多站幾成的人，-1～1，照魔力抗性打折 */
export function leanOf(
	room: BossRoomState,
	foe: FoeState,
	a: readonly Shape[],
	b: readonly Shape[],
): number {
	const seats = activeSeats(room)
	const side = seats.reduce((n, u) => {
		const p = room.players[u]
		return n + +threatened(foe, a, p, u) - +threatened(foe, b, p, u)
	}, 0)
	const resist = resistOf(soakedFoe(room, foe).resists, 'magic')
	return (side / Math.max(1, seats.length)) * (1 - resist)
}
/** 牠有幾成把這個假人當真 */
export const beliefOf = (room: BossRoomState, foe: FoeState, d: DecoyState): number =>
	DECOYS[d.kind].belief(
		resistOf(soakedFoe(room, foe).resists, 'magic'),
		litAt(d, { lamps: lampsOf(room), surfaces: room.surfaces }),
	)
/** 假人站在哪一個候選裡，就把牠往那邊推；兩邊都有或都沒有就不影響 */
function swayOf(
	room: BossRoomState,
	foe: FoeState,
	a: readonly Shape[],
	b: readonly Shape[],
): number {
	return (room.decoys ?? []).reduce((n, d) => {
		const side = +threatened(foe, a, d) - +threatened(foe, b, d)
		return n + side * DECOYS[d.kind].sway * beliefOf(room, foe, d)
	}, 0)
}

/** 每個敵人各抽各的；第一個維持原本的號碼 */
const FOE_SLOTS = 100
const roll = (room: BossRoomState, foe: FoeState, salt: number, idx = 0): number =>
	rollBossSlot(room.seed, room.turnNo, 40 + salt + foe.slot * FOE_SLOTS, idx)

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
		hp: loadoutOf({ hero }).maxHp,
		maxHp: loadoutOf({ hero }).maxHp,
		downed: false,
		ap: TURN_AP,
		spare: 0,
		casts: 0,
		flasks: { ...HEROES[hero].flasks },
		items: {},
		lit: false,
		stay: 0,
		from: { x: 0, z: 0 },
		path: [],
		steps: 0,
		hops: 0,
		wards: 0,
		statuses: [],
		stagger: 0,
		rally: 0,
		rescued: 0,
		perfects: 0,
		parries: 0,
		dealt: 0,
	}
}

const patienceOf = (foe: FoeDef, stage: number, lag = 0): number | null =>
	foe.phases[stage].patience === undefined ? null : foe.phases[stage].patience + lag
const freshFoe = (
	{ id, foe, at, lag, echo, absent, share = 1 }: FoePlacement,
	slot: number,
	players: number,
	{ perch, facing = 0 }: Stance = {},
): FoeState => ({
	id,
	slot,
	x: at.x,
	z: at.z,
	hp: Math.ceil(foe.hp[clamp(players, 1, 4) - 1] * share),
	maxHp: foe.hp[clamp(players, 1, 4) - 1],
	shieldActive: false,
	stage: 0,
	raged: false,
	facing,
	move: foe.moves[0].id,
	statuses: [],
	candidates: null,
	charge: 0,
	patience: patienceOf(foe, 0, lag),
	arenaStage: 0,
	threat: {},
	...(echo ? { echo, hp: 1, maxHp: 1 } : {}),
	...(absent ? { absent, hp: 0 } : {}),
	...(perch ? { y: perch, perched: true } : {}),
})

/** 每場都要歸零的欄位 */
function openGround(room: BossRoomState): void {
	const base = ENCOUNTERS[room.bossId]
	const first = layoutsOf(base)[0]
	if (base.strings) room.cut = []
	else delete room.cut
	if (!first) {
		delete room.ground
		delete room.layout
		delete room.spent
		return
	}
	room.layout = first.id
	room.ground = groundOf(first)
	room.spent = {}
}

function clearMatch(room: BossRoomState): void {
	openGround(room)
	const def = defOf(room)
	room.winner = null
	if (def.acts) room.act = 0
	else delete room.act
	delete room.curtain
	const party = room.seatOrder.length
	const opening = def.casting?.pick(
		room.pasts?.[room.bossId] ?? FRESH,
		rollBossSlot(room.seed, 0, 60, 0),
	)
	if (opening) room.opening = opening.id
	else delete room.opening
	delete room.events
	const start = opening?.start ?? def.start
	room.foes = def.foes
		.filter((f) => party >= (f.crew ?? 0))
		.map((f, i) => {
			const stance = opening?.foes?.[f.id]
			return freshFoe({ ...f, ...stance }, i, party, stance)
		})
	if (def.throng) {
		room.relay = { bearer: def.throng.first(room.foes), passed: 0, held: 0 }
		// 開場時每個人都還背對著來的人
		for (const f of room.foes) f.facing = Math.PI
	} else delete room.relay
	room.phase = 'player_turn'
	room.phaseStartedAt = 0
	room.turnNo = 1
	room.actedUids = []
	room.defendedUids = []
	room.pendingDefenses = {}
	room.pendingHits = {}
	room.strike = null
	room.queue = []
	room.swung = []
	room.clockAt = 0
	room.paces = {}
	delete room.botAt
	delete room.gust
	delete room.loosed
	delete room.still
	delete room.stirring
	room.strikeSeq = 0
	room.props = []
	room.surfaces = []
	delete room.decoys
	room.spill = null
	room.cover = Object.fromEntries(def.zones.filter((z) => z.cover).map((z) => [z.id, z.cover!]))
	room.actionSeq = 0
	room.defenseSeq = 0
	room.lastAction = null
	room.lastDefense = null
	if (def.lessons) room.lesson = firstLesson()
	room.seatOrder.forEach((uid, i) => {
		const { name, hero, bot, gear, bag } = room.players[uid]
		const at = start[i % start.length]
		room.players[uid] = {
			...freshBossPlayer(uid, name, hero, bot),
			...at,
			from: { ...at },
			...(gear ? { gear } : {}),
			...(bag ? { bag } : {}),
		}
	})
	syncPartyHp(room)
}

export function newBossRoom(bossId = GATE_FIGHT.id): BossRoomState {
	const room = {
		status: 'lobby',
		calm: false,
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
function become(room: BossRoomState, p: BossPlayerState, hero: number): void {
	p.hero = hero
	shed(room, p)
}
/** 這個角色拿不動、這個場地容不下的先收起來 */
function shed(room: BossRoomState, p: BossPlayerState): void {
	const kept = p.gear?.filter((o) => wearable(heroOf(p).id, o.def, defOf(room).age))
	if (kept?.length) p.gear = kept
	else delete p.gear
	p.hp = p.maxHp = loadoutOf(p).maxHp
}
/** 換上一件裝備；null 是全部拿下來。東西是不是他的由伺服器先查過 */
export function wearBossGear(room: BossRoomState, uid: string, own: Owned | null): boolean {
	const p = room.players[uid]
	if (!p || room.status === 'playing') return false
	if (own && !wearable(heroOf(p).id, own.def, defOf(room).age)) return false
	if (own) p.gear = equip(p.gear ?? [], own)
	else delete p.gear
	p.hp = p.maxHp = loadoutOf(p).maxHp
	syncPartyHp(room)
	return true
}
/** 背著自己撿來的東西進場；開打後不能改 */
export function carryBossBag(room: BossRoomState, uid: string, bag: Pack): boolean {
	const p = room.players[uid]
	if (!p || room.status === 'playing') return false
	if (Object.keys(bag).length) p.bag = { ...bag }
	else delete p.bag
	return true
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
		become(room, room.players[holder], p.hero)
		room.players[holder].name = botName(p.hero)
	}
	become(room, p, hero as number)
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
	for (const f of room.foes) delete f.threat[uid]
	keepDecoys(room, (d) => d.by !== uid)
	// 沒有真人就不留 AI 自己打
	if (humanSeats(room).length === 0) for (const b of botSeats(room)) dropBot(room, b)
	if (room.hostUid === uid) room.hostUid = humanSeats(room)[0] ?? null
	if (room.seatOrder.length === 0) return resetBossToLobby(room)
	// 全隊只差離場者時，由這裡推進回合（單人剩餘時沒有逾時保護，會永遠卡住）
	if (room.status !== 'playing') return
	syncPartyHp(room)
	if (!checkEnd(room, now)) advanceIfReady(room, now)
}

/** 只留下符合的假人；一個都不剩就不寫 */
function keepDecoys(room: BossRoomState, keep: (d: DecoyState) => boolean): void {
	const list = room.decoys?.filter(keep) ?? []
	if (list.length) room.decoys = list
	else delete room.decoys
}

export function resetBossToLobby(room: BossRoomState): void {
	room.status = 'lobby'
	if (defOf(room).mate) for (const b of botSeats(room)) dropBot(room, b)
	clearMatch(room)
}

/** 打贏之後能去的下一站 */
export const nextStop = (room: Pick<BossRoomState, 'bossId'>, route: Journey = TOWER) =>
	route.after(room.bossId, (stage) => Object.hasOwn(ENCOUNTERS, stage))

/** 輸了這一場回到哪段路的營火；來的路上沒有營火是 null */
export const campOf = (stage: string, route: Journey = TOWER): string | null => {
	const way = areaOf(route.stop(stage)?.way)
	return way?.camp ? way.id : null
}
/** 整隊往上走：人、角色、裝備與 AI 隊友都帶著，到下一層的大廳等開打 */
export function climbBossRoom(room: BossRoomState, uid: string): boolean {
	const stop = nextStop(room)
	if (!room.players[uid] || room.status !== 'finished' || room.winner !== 'village' || !stop)
		return false
	travelBossRoom(room, stop.stage)
	return true
}
/** 整隊換到另一場的大廳：人、角色、裝備與 AI 隊友都帶著 */
export function travelBossRoom(room: BossRoomState, stage: string): void {
	room.bossId = stage
	for (const uid of room.seatOrder) shed(room, room.players[uid])
	resetBossToLobby(room)
}

/** 開打的同時大家都在換畫面：真人各自載入好了會說一聲，在那之前敵人等著 */
export function awaitLoading(room: BossRoomState, now: number): void {
	settle(room, now)
	for (const uid of humanSeats(room)) room.paces[uid] = { as: 'load', since: now }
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
		p.items = packed(defOf(room).packs?.[heroOf(p).id], p.bag)
		p.flasks = { ...p.flasks, ...defOf(room).flasks?.[heroOf(p).id] }
		Object.assign(p, nearestSpot(defOf(room).floor, solidsOf(room), othersOf(room, u), p))
		p.from = { x: p.x, z: p.z }
	}
	if (mate)
		for (const u of botSeats(room))
			Object.assign(room.players[u], mate, { from: mate, hp: 0, downed: true })
	syncPartyHp(room)
	poseLesson(room, true)
	room.phaseStartedAt = room.clockAt = now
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
	def: FoeDef,
	seed: number,
	turn: number,
	stage = 0,
	last?: string,
	slot = 0,
): BossMove {
	const { cycle, moves } = def.phases[stage]
	if (cycle) {
		const beat = cycle[(turn - 1) % cycle.length]
		const fresh = beat.length > 1 ? beat.filter((id) => id !== last) : beat
		const id = fresh[Math.floor(rollBossSlot(seed, turn, 91 + slot * FOE_SLOTS, 0) * fresh.length)]
		return def.moves.find((m) => m.id === id)!
	}
	const list = def.moves.filter((m) => moves.includes(m.id))
	const n = list.length
	const bag = (k: number): BossMove[] => {
		const b = shuffle(list, (i) => rollBossSlot(seed, k, 91 + slot * FOE_SLOTS, i))
		if (k > 0 && n > 1 && b[0] === bag(k - 1)[n - 1]) b.push(b.shift()!)
		return b
	}
	const now = bag(Math.floor((turn - 1) / n))
	const pick = now[(turn - 1) % n]
	return pick.id === last && n > 1 ? now[turn % n] : pick
}

/** 每個敵人公布這回合的招名與兩個候選範圍 */
export function announce(room: BossRoomState): void {
	const { gale } = defOf(room)
	if (gale) room.gust = gustAt(gale, room.turnNo, rollBossSlot(room.seed, 0, 70, 0))
	const script = scriptOf(room)
	const duty = onDuty(room)
	for (const foe of room.foes) {
		foe.candidates = null
		delete foe.cart
		if (foe.hp <= 0) continue
		if (duty) {
			const turn = duty.indexOf(foe.id)
			foe.holding = turn < 0
			if (foe.holding) continue
			// 一個接一個，不會同時撲上來
			foe.patience = patienceOf(kindOf(room, foe), foe.stage, turn * defOf(room).throng!.lag)
		}
		if (foe.echo) {
			mimic(room, foe)
			continue
		}
		if (phaseOf(room, foe).agenda) {
			keepAgenda(room, foe)
			continue
		}
		const def = kindOf(room, foe)
		const last = room.turnNo > 1 ? foe.move : undefined
		const scene = sceneFor(room, foe)
		const told =
			def.moves.find((m) => m.id === script?.move) ?? (script ? undefined : openerOf(room, foe))
		const fit = told ?? fittest(room, foe, scene, last)
		foe.holding = fit === null || (foe.stunned ?? 0) >= room.turnNo
		if (foe.holding) continue
		const move = fit ?? moveAtTurn(def, room.seed, room.turnNo, foe.stage, last, foe.slot)
		foe.move = move.id
		// 不會打過來的課，不用預告
		if (room.lesson && !script) {
			foe.candidates = [[], []]
			continue
		}
		foe.candidates = move.aim(scene)
		if (usesCart(move)) foe.cart = cartsFor(room, foe)[0]?.prop
	}
}
/** 群眾裡這回合輪到誰動手；沒有群眾就是 null，人人都動 */
function onDuty(room: BossRoomState): string[] | null {
	const { throng } = defOf(room)
	if (!throng || !room.relay) return null
	return throng.duty(
		room.foes,
		room.relay,
		activeSeats(room).map((u) => room.players[u]),
	)
}
/** 有人倒下：群眾過幾回合才站得起來；倒的是提燈的，燈就往下傳 */
function dropLamp(room: BossRoomState, foe: FoeState): void {
	const { throng } = defOf(room)
	const { relay } = room
	if (!throng || !relay) return
	foe.fading = throng.rest
	if (relay.bearer !== foe.id || relay.last) return
	relay.passed += 1
	relay.held = -1
	relay.bearer = throng.heir(room.foes, foe)
}
/** 群眾裡倒著的人從原地站起來 */
function standUp(room: BossRoomState, foe: FoeState): void {
	const at = { x: foe.x, z: foe.z }
	const slot = room.foes.indexOf(foe)
	const place = defOf(room).foes.find((f) => f.id === foe.id)!
	const next = freshFoe(place, slot, room.seatOrder.length)
	next.hp = Math.ceil(next.maxHp * defOf(room).throng!.share)
	next.facing = foe.facing
	room.foes[slot] = next
	Object.assign(next, clearSpot(room, next, at))
}
/** 新的一回合：躺夠久的站起來，沒有人提的燈有人撿 */
function stirThrong(room: BossRoomState): void {
	const { throng } = defOf(room)
	const { relay } = room
	if (!throng || !relay) return
	relay.held += 1
	for (const f of [...room.foes]) {
		// 最後一個人自己倒下就是結束，不會再站起來
		if (f.hp > 0 || (relay.last && f.id === relay.bearer)) continue
		f.fading = (f.fading ?? 1) - 1
		if (f.fading <= 0) standUp(room, f)
	}
	if (!relay.last && !bearerOf(room)) relay.bearer = throng.heir(room.foes, room.foes[0])
}
/** 倒著的全部叫起來；last：燈交給這個人，不再往下傳 */
function muster(room: BossRoomState, last?: string): void {
	const { relay } = room
	if (!relay) return
	if (last) Object.assign(relay, { bearer: last, held: 0, last: true })
	for (const f of [...room.foes]) if (f.hp <= 0 && f.id !== relay.bearer) standUp(room, f)
	const head = last && foeById(room, last)
	if (head) turnFoe(room, head)
}
const DRAWS = 12
/** 行程不夠長就往後排，並照第一項預告這回合 */
function keepAgenda(room: BossRoomState, foe: FoeState): void {
	const agenda = phaseOf(room, foe).agenda!
	const list = foe.agenda ?? []
	const scene = sceneFor(room, foe)
	while (list.length < agenda.ahead) {
		const i = list.length
		foe.planned = (foe.planned ?? 0) + 1
		const { id, aim } = moveAtTurn(
			kindOf(room, foe),
			room.seed,
			foe.planned,
			foe.stage,
			list.at(-1)?.move,
			foe.slot,
		)
		const rnd = (k: number) => roll(room, foe, 15, i * DRAWS * 3 + k)
		// 和前一項落在同一塊就重抽，免得站著不動也沒事
		const drawn = Array.from({ length: DRAWS }, (_, k) => k * 3).map(
			(k) => aim({ ...scene, heroes: [], rnd: (q) => rnd(k + q) })[0],
		)
		const before = JSON.stringify(list.at(-1)?.shapes)
		list.push({
			move: id,
			shapes: drawn.find((s) => JSON.stringify(s) !== before) ?? drawn[0],
		})
	}
	foe.agenda = list
	foe.move = list[0].move
	foe.holding = false
	foe.candidates = agenda.options(list)
}
/** 分身跟本尊做一樣的事，只是站在別的地方。本尊要排在前面，見 test/echo.spec.ts */
function mimic(room: BossRoomState, foe: FoeState): void {
	const real = trueSelf(room, foe)
	Object.assign(foe, {
		stage: real.stage,
		arenaStage: real.arenaStage,
		raged: real.raged,
		move: real.move,
		holding: real.holding,
	})
	foe.candidates = real.candidates && moveOf(room, foe).aim(sceneFor(room, foe))
}
/** 每回合換位置：本尊與分身重新分配同一批落腳處，散掉的時候到了也回來 */
function reshuffle(room: BossRoomState): void {
	const echoes = room.foes.filter((f) => f.echo)
	if (!echoes.length) return
	for (const f of echoes) {
		if (f.hp > 0) continue
		f.fading = (f.fading ?? 1) - 1
		if (f.fading <= 0) Object.assign(f, { hp: f.maxHp, statuses: [], fading: 0 })
	}
	const group = [...new Set(echoes.map((f) => trueSelf(room, f))), ...echoes].filter(
		(f) => f.hp > 0,
	)
	const spots = shuffle(defOf(room).marks?.haunts ?? [], (i) =>
		rollBossSlot(room.seed, room.turnNo, 71, i),
	)
	group.forEach((f, i) => {
		if (!spots[i]) return
		Object.assign(f, clearSpot(room, f, spots[i]))
		delete f.path
	})
}
/** 站在分身範圍裡的人：沒有真的挨打，只是一陣寒意。照得到影子的分身嚇不了人 */
function chill(room: BossRoomState, foe: FoeState, rec: BossDefenseRecord): void {
	const pick = room.strike?.pick ?? 0
	const echoes = livingFoes(room).filter((f) => f.echo === foe.id && !discerns(room, f))
	for (const uid of activeSeats(room)) {
		const p = room.players[uid]
		if (rec.struck.includes(uid)) continue
		if (!echoes.some((f) => threatened(f, f.candidates?.[pick] ?? [], p, uid))) continue
		const dmg = eased(CHILL * moveOf(room, foe).dmg, resistOf(soakedHero(room, p).resists, 'magic'))
		rec.chilled = { ...rec.chilled, [uid]: dmg }
		harm(room, p, dmg)
	}
}
/** 剛進入新的階段：先出這一階段的開場招 */
function openerOf(room: BossRoomState, foe: FoeState): BossMove | undefined {
	const { opener } = phaseOf(room, foe)
	if (!opener || (foe.opened ?? -1) >= foe.stage) return undefined
	foe.opened = foe.stage
	return kindOf(room, foe).moves.find((m) => m.id === opener)
}
function sceneFor(room: BossRoomState, foe: FoeState): Scene {
	const def = defOf(room)
	// 分身照本尊信的來：兩邊瞄得不一樣，誰是真的就露餡了
	const mind = trueSelf(room, foe)
	const fooled = (room.decoys ?? []).filter(
		(d) => roll(room, mind, 14, d.id) < beliefOf(room, mind, d),
	)
	return {
		boss: { x: foe.x, z: foe.z },
		facing: foe.facing,
		heroes: [
			...activeSeats(room).map((u) => {
				const { x, z, stay } = room.players[u]
				return { uid: u, x, z, stay }
			}),
			...fooled.map((d) => ({ uid: decoyUid(d), x: d.x, z: d.z, stay: 0 })),
		],
		marks: def.marks ?? {},
		open: (to) => inSight(def, foe, to),
		carts: cartsFor(room, foe).map((c) => c.go.lane),
		...(def.strings ? { strings: intact(def.strings, room.cut ?? []) } : {}),
		...(room.still ? { idle: idlePowers(room) } : {}),
		rnd: (i) => roll(room, foe, 10, i),
	}
}
/**
 * 看局勢挑招：偏好 × 打得到人的機會，剛用過的少用。都打不到人就是 null，這回合只靠過去。
 * 這一階段有一招沒寫 fit 就不挑（undefined）
 */
function fittest(
	room: BossRoomState,
	foe: FoeState,
	scene: Scene,
	last?: string,
): BossMove | null | undefined {
	const ids = phaseOf(room, foe).moves
	const list = kindOf(room, foe).moves.filter((m) => ids.includes(m.id))
	if (list.some((m) => !m.fit)) return undefined
	const odds = list.map(
		(m) => m.fit!(scene) * chanceOf(room, foe, scene, m) * (m.id === last ? 0.3 : 1),
	)
	let at = roll(room, foe, 12) * odds.reduce((x, y) => x + y, 0)
	return list.find((_, i) => odds[i] > 0 && (at -= odds[i]) <= 0) ?? null
}
/** 停著、敵人去得了繩子那裡重開的動力 */
const idlePowers = (room: BossRoomState): IdlePower[] =>
	(defOf(room).powers ?? []).flatMap(({ id, rope }) =>
		rope && !powered(room.still, id) ? [{ id, rope }] : [],
	)
/** 兩個候選裡有幾成打得到看得見的人；去開機關的那一招不看人 */
function chanceOf(room: BossRoomState, foe: FoeState, scene: Scene, move: BossMove): number {
	if (move.effects?.some((e) => e.tends)) return 1
	const seen = scene.heroes.filter((h) => scene.open?.(h) ?? true)
	const caught = move
		.aim(scene)
		.filter((c) => seen.some((h) => threatened(foe, c, h, h.uid) && !beneath(room, foe, move, h)))
	return caught.length / 2
}
/** 打不到那麼高：貼著地的招從腳下過去，矮個子的兵器舉不到樓上 */
const beneath = (room: BossRoomState, foe: FoeState, move: BossMove, at: Vec): boolean => {
	const def = defOf(room)
	const above = heightAt(def, at) - groundAt(def, foe)
	return (!!move.low && above >= 1) || (move.up !== undefined && above > move.up)
}
const SIGHT_STEP = 0.3
/** 兩點之間有沒有屋子：路上沒有地的地方是牆，比兩端都高的屋頂底下也是 */
export function inSight(def: Encounter, a: Vec, b: Vec): boolean {
	const yOf = (p: Vec) => heightAt(def, p)
	const top = Math.max(yOf(a), yOf(b)) + 0.5
	const n = Math.ceil(dist(a, b) / SIGHT_STEP)
	for (let i = 1; i < n; i++) {
		const p = { x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n }
		// 鷹架與高橋底下是空的，看得穿
		if (!onFloor(def.floor, p) || groundAt(def, p) > top) return false
	}
	return true
}

/** 達成目標或全隊倒地就結束；還有下一幕就換幕。回傳 true：這一回合到此為止，後面不用再做 */
function checkEnd(room: BossRoomState, now: number): boolean {
	if (room.status !== 'playing') return true
	const { acts, goal } = defOf(room)
	const act = acts?.[room.act ?? 0]
	const met = (act?.goal ?? goal ?? DEFEAT_ALL).met(room.foes, room.relay, room.seatOrder.length)
	const alive = activeSeats(room).length > 0
	const next = acts?.[(room.act ?? 0) + 1]
	if (met && next && alive) {
		raiseCurtain(room, next, now)
		return true
	}
	const won = met && !next
	if (!won && alive) return false
	room.status = 'finished'
	room.winner = won ? 'village' : 'boss'
	remember(room, won)
	room.strike = null
	return true
}

/** 記下這支隊伍在這裡的輸贏：下次來開場就不一樣。沒有好幾種開場的場地不記 */
function remember(room: BossRoomState, won: boolean): void {
	if (!defOf(room).casting) return
	const was = room.pasts?.[room.bossId] ?? FRESH
	room.pasts = {
		...room.pasts,
		[room.bossId]: won ? { ...was, won: was.won + 1 } : { ...was, lost: was.lost + 1 },
	}
}

/** 換到下一幕：上一幕留在半空的招全部作廢，場地與敵人就位，大家從新的回合開始 */
function raiseCurtain(room: BossRoomState, act: Act, now: number): void {
	room.act = (room.act ?? 0) + 1
	const ctx = arenaContext(room, now)
	for (const c of act.enter ?? []) c.apply(ctx)
	syncPartyHp(room)
	startPlayerTurn(room, now)
	room.curtain = room.clockAt = now + curtainOf(act)
}

/** 站著的人都結束回合（或都防守）就推進 */
function advanceIfReady(room: BossRoomState, now: number): boolean {
	if (room.status !== 'playing') return false
	if (room.phase === 'player_turn') {
		if (!everyoneDone(room)) return false
		enterBossTurn(room, now)
		return true
	}
	const waiting = Object.keys(room.pendingHits)
	if (!waiting.every((u) => room.defendedUids.includes(u) || room.players[u]?.downed)) return false
	// 沒人被打到：等他揮完，由時鐘推進
	const last = room.strike?.hits.at(-1) ?? 0
	if (!waiting.length && now < room.phaseStartedAt + last + WHIFF_MS) return false
	resolveSwing(room, now)
	return true
}

/** fresh：教學重新出題；同一題還沒做完就不重擺 */
/** 身上的藥慢慢發作；倒下的人回不了 */
function mend(h: Host): void {
	if (h.hp > 0) h.hp = Math.min(h.maxHp, roundHp(h.hp + mendingOf(h)))
}
/** 裝備的效果能做的事 */
const traitContext = (p: BossPlayerState): TraitContext => ({
	heal: (n) => (p.hp = Math.min(p.maxHp, roundHp(p.hp + n))),
	give: (status) => addStatus(p, status),
	ease: (element, stacks) =>
		(p.statuses = p.statuses.flatMap((s) => {
			if (STATUSES[s.id].coat !== element) return [s]
			const stack = (s.stack ?? 1) - stacks
			return stack > 0 ? [{ ...s, stack }] : []
		})),
	rally: (points) => (p.rally += points),
})
function startPlayerTurn(room: BossRoomState, now: number, fresh = true): void {
	room.turnNo += 1
	room.phase = 'player_turn'
	room.phaseStartedAt = now
	room.actedUids = []
	room.defendedUids = []
	room.pendingDefenses = {}
	room.pendingHits = {}
	room.strike = null
	room.queue = []
	room.swung = []
	delete room.loosed
	startClock(room, now)
	stirThrong(room)
	for (const f of room.foes) {
		f.threat = {}
		delete f.touchedBy
		f.charge = 0
		f.patience = patienceOf(
			kindOf(room, f),
			f.stage,
			defOf(room).foes.find((x) => x.id === f.id)?.lag,
		)
		mend(f)
		tickStatuses(f)
	}
	for (const u of room.seatOrder) {
		const p = room.players[u]
		// 先扣再過一回合：剛解凍的人這一輪都凍不住
		const tax = payTax(p)
		mend(p)
		tickStatuses(p)
		if (!p.downed) loadoutOf(p).onTurn(traitContext(p))
		p.ap = clamp(Math.min(p.ap, MAX_AP - TURN_AP) + TURN_AP - p.stagger - tax + p.rally, 1, MAX_AP)
		p.stagger = 0
		p.rally = 0
		p.spare = 0
		p.casts = 0
		p.lit = false
		p.hops = 0
		p.wards = 0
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
	const foe = leadFoe(room)
	const p = room.players[uid]
	const mate = botSeats(room).map((u) => room.players[u])[0]
	let near: (Vec & { cost: number })[] | null = null
	return {
		me: { uid, x: p.x, z: p.z, spells: heroOf(p).spells.map((s) => s.element) },
		boss: { x: foe.x, z: foe.z },
		foot: kindOf(room, foe).foot,
		mate: mate && { x: mate.x, z: mate.z },
		coats: coatsOf(foe.statuses).map((s) => s.kind),
		iced: hasStatus(foe, 'frozen'),
		spots() {
			if (near) return near
			near = [{ x: p.x, z: p.z, cost: 0 }]
			for (const r of def.floor)
				for (let x = r.x0 + 0.4; x <= r.x1 - 0.2; x += 0.5)
					for (let z = r.z0 + 0.4; z <= r.z1 - 0.2; z += 0.5) {
						const at = { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 }
						if (r.edge && !holds(r, at)) continue
						const plan = levelAt(def, at) ? null : planMove(room, uid, at)
						if (plan) near.push({ ...at, cost: plan.cost })
					}
			return near.sort((a, b) => a.cost - b.cost || dist(a, p) - dist(b, p))
		},
		danger(at) {
			const all = (foe.candidates ?? []).map((c) => hitsAt(room, foe, c, at, uid))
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
	p.statuses = []
	// 隊友只是在場，不替玩家行動
	room.actedUids = botSeats(room)
	// 丟偏了也不會沒瓶子可用
	const kit = lesson.kit(lessonView(room, uid))
	if (kit) p.flasks = kit
	if (fresh) {
		const view = lessonView(room, uid)
		const { props, surfaces, facing, coat } = lesson.scene(view, guided)
		if (coat !== undefined) leadFoe(room).statuses = coat ? [{ id: coat, left: null }] : []
		if (props) room.props = room.props.map((c, i) => props[i] ?? { ...c, standing: false })
		if (surfaces)
			room.surfaces = surfaces.map((s, i) => ({
				...s,
				id: i + 1,
				r: SURFACE_R,
				level: 0,
				left: LESSON_SURFACE_TURNS,
				by: '',
			}))
		if (facing !== undefined) leadFoe(room).facing = facing
	}
	announce(room)
	pointLesson(room, uid)
}
/** 這一刻該走去哪裡、該丟什麼 */
function pointLesson(room: BossRoomState, uid: string): void {
	const lesson = lessonOf(room)
	if (!lesson || !room.lesson) return
	const { guided } = room.lesson
	const view = lessonView(room, uid)
	const cue = lesson.cue(view, guided)
	room.lesson = {
		...room.lesson,
		goal: lesson.goal(view, guided),
		// 手上已經沒有那一種了，只能結束回合等下一輪
		cue: cue && !sourceFor(room.players[uid], cue) ? 'end' : cue,
	}
}
/** 這一步或這一擊的事實，拿去評量 */
function lessonFacts(room: BossRoomState, more: Partial<LessonFacts>): LessonFacts {
	const p = room.players[humanSeats(room)[0]]
	const foe = leadFoe(room)
	const hit = room.strike && p && hitsAt(room, foe, room.strike.shapes, p, p.uid)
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
		scorched: foe.statuses.some((s) => s.id === 'burning' && !!s.fed),
		frozen: !!room.strike && room.strike.hits.length < moveOf(room, foe).hitOffsetsMs.length,
		coated: coatsOf(foe.statuses).length > 0,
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
	const foe = leadFoe(room)
	foe.hp = next ? Math.round(foe.maxHp * (1 - lessonProgress(lessons, next))) : 0
	return ok
}

/** 這一招會打幾段：被凍住時少一段，只有一段的招式不受影響、凍結留到下一招 */
export function strikesOf(room: BossRoomState, foe: FoeState): number {
	return strikesWith(foe, moveOf(room, foe).hitOffsetsMs.length)
}

/** 這回合還沒出過手的敵人 */
const unswung = (room: BossRoomState): FoeState[] =>
	livingFoes(room).filter((f) => !f.echo && !f.holding && !room.swung.some((s) => s.foe === f.id))
const everyoneDone = (room: BossRoomState): boolean =>
	activeSeats(room).every((u) => room.actedUids.includes(u))

/** foes：這次輪到誰出手；沒說就是這回合還沒出手的全部 */
function enterBossTurn(room: BossRoomState, now: number, foes = unswung(room)): void {
	room.phase = 'boss_turn'
	room.queue = foes.map((f) => f.id)
	if (beginSwing(room, now)) return
	// 沒出手的都在玩家回合裡倒下了：直接收尾
	const rec = blankDefense(room, leadFoe(room), now)
	room.lastDefense = rec
	closeRound(room, rec, null, now)
}
/** 有敵人等不及先出手，打完接回同一個玩家回合：點數、走位與蓄力都接著算 */
function resumePlayerTurn(room: BossRoomState, now: number): void {
	room.phase = 'player_turn'
	room.phaseStartedAt = now
	startClock(room, now)
	room.defendedUids = []
	room.pendingDefenses = {}
	room.pendingHits = {}
	room.strike = null
	// 打完的不會再來，範圍收起來
	for (const { foe } of room.swung)
		for (const f of room.foes) if (f.id === foe || f.echo === foe) f.candidates = null
}

// ── 蓄力 ──────────────────────────────────────────

/** 還沒走完這回合的真人 */
const undecided = (room: BossRoomState): (PaceState | undefined)[] =>
	humanSeats(room)
		.filter((u) => !room.players[u].downed && !room.actedUids.includes(u))
		.map((u) => room.paces[u])
/** 換場地的演出，不算進蓄力 */
export const ARENA_SHOW_MS = 2000
function startClock(room: BossRoomState, now: number): void {
	room.clockAt = now
	// 魔王回合裡的演出不算進「最多擋多久」
	// 載入中的例外：一去不回的人只等他一次，不是每回合都重等
	for (const u in room.paces) if (!freezes(room.paces[u])) room.paces[u].since = now
}
/** 鐘走在誰身上：還沒出手的；全部都在走位、沒有人要出手時改算走位的，不然這回合永遠不會自己結束 */
const ticking = (room: BossRoomState): FoeState[] => {
	const ready = unswung(room)
	return ready.length
		? ready
		: livingFoes(room).filter((f) => !f.echo && !room.swung.some((s) => s.foe === f.id))
}
/** 這一場有沒有敵人會等不及 */
const pressed = (room: BossRoomState): boolean =>
	!room.calm && !room.lesson && livingFoes(room).some((f) => f.patience !== null)
/** 從上次算到現在，每個敵人又蓄了多久 */
const chargedSince = (room: BossRoomState, now: number): number =>
	room.phase === 'player_turn' && pressed(room)
		? Math.max(0, now - room.clockAt) *
			clockRate(undecided(room), humanSeats(room).length <= 1, now)
		: 0
/** 蓄力到幾成，0～1；出過手的是 0。畫面與規則讀同一個數字 */
export function chargeOf(room: BossRoomState, foe: FoeState, now: number): number {
	if (room.status !== 'playing' || !pressed(room) || !foe.patience) return 0
	if (foe.echo) return chargeOf(room, trueSelf(room, foe), now)
	if (!ticking(room).includes(foe)) return 0
	return clamp((foe.charge + chargedSince(room, now)) / foe.patience, 0, 1)
}
/** 離這個敵人出手還有幾毫秒 */
export const fuseOf = (room: BossRoomState, foe: FoeState, now: number): number =>
	(trueSelf(room, foe).patience ?? Infinity) * (1 - chargeOf(room, foe, now))
/** 沒有人在催時，離逾時還有幾毫秒；null 是這一場沒有時限 */
export const graceOf = (room: BossRoomState, now: number): number | null =>
	room.status !== 'playing' ||
	room.phase !== 'player_turn' ||
	lessonOf(room) ||
	pressed(room) ||
	humanSeats(room).length <= 1
		? null
		: Math.max(0, PLAYER_TIMEOUT_MS - (now - room.phaseStartedAt))
/** 把蓄力結算到現在：鐘的快慢要變之前都得先結 */
function settle(room: BossRoomState, now: number): void {
	const more = chargedSince(room, now)
	if (more) for (const f of ticking(room)) f.charge += more
	room.clockAt = Math.max(room.clockAt, now)
}
/** 等不及的敵人先出手；有人正在演出就等他做完 */
function losePatience(room: BossRoomState, now: number): boolean {
	settle(room, now)
	if (anyoneActing(undecided(room), now)) return false
	const due = ticking(room).filter((f) => chargeOf(room, f, now) >= 1)
	if (!due.length) return false
	// 走位的到了就換下一回合，不會憑空揮一下
	enterBossTurn(
		room,
		now,
		due.filter((f) => !f.holding),
	)
	return true
}
/** 房主決定要不要從容地打 */
export function setBossCalm(
	room: BossRoomState,
	uid: string,
	on: unknown,
	now = Date.now(),
): boolean {
	if (room.hostUid !== uid || typeof on !== 'boolean') return false
	settle(room, now)
	room.calm = on
	return true
}

/** 輪到下一個敵人出手；中途倒下的跳過。沒有人要出手了回傳 false */
function beginSwing(room: BossRoomState, at: number): boolean {
	const id = room.queue.find((q) => (foeById(room, q)?.hp ?? 0) > 0)
	room.queue = id ? room.queue.slice(room.queue.indexOf(id) + 1) : []
	const foe = foeById(room, id)
	if (!foe) return false
	const move = moveOf(room, foe)
	room.phaseStartedAt = at
	room.defendedUids = []
	room.pendingDefenses = {}
	room.pendingHits = {}
	const pick = roll(room, foe, 2) < oddsOfFirst(room, foe) ? 0 : 1
	const v = roll(room, foe, 3)
	const { quick } = phaseOf(room, foe)
	const icy = sluggish(room, foe)
	const script = scriptOf(room)
	const paced: Tempo = v < quick ? (icy ? 'even' : 'quick') : v < quick + 0.33 ? 'late' : 'even'
	const tempo = script?.tempo ?? paced
	const cut = strikesOf(room, foe)
	const hits = tempoHits(move.hitOffsetsMs.slice(0, cut), tempo)
	const n = hits.length
	const feint = script?.feint ?? (tempo === 'late' && n > 1 && roll(room, foe, 4) < 0.5)
	const rolled = recart(room, foe)
	const shapes = foe.candidates?.[pick] ?? []
	room.strike = {
		seq: ++room.strikeSeq,
		foe: foe.id,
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
		...(rolled ? { rolled } : {}),
	}
	for (const uid of activeSeats(room)) {
		const { from, count, inside, cover } = hitsAt(room, foe, shapes, room.players[uid], uid)
		if (
			cover &&
			'prop' in cover &&
			!propOf(room.props[cover.prop]).sturdy &&
			!room.strike.breaks.some((b) => b.prop === cover.prop)
		)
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
	spendStrikes(foe, move.hitOffsetsMs.length)
	return true
}

/** 這個人這回合擋了幾段；沒回報就當全中 */
const defenseOf = (room: BossRoomState, uid: string): Submission =>
	room.pendingDefenses[uid] ?? {
		parries: 0,
		dodges: 0,
		hitsTaken: room.pendingHits[uid].hits.length,
		fullParry: false,
	}
/** 挨到的傷害剩幾成：增益、減益與裝備 */
export const hurtShare = (p: BossPlayerState): number => takenWith(p) * loadoutOf(p).taken(p)
/** 同上，再算進 at 那裡有多亮 */
export const hurtShareAt = (room: BossRoomState, p: BossPlayerState, at: Vec = p): number =>
	hurtShare(p) * seenThrough(room, at)
const blowOn = (room: BossRoomState, p: BossPlayerState, dmg: number, power: number): number =>
	Math.round(dmg * hurtShareAt(room, p) * power)

/** 誰替誰擋下沒防住的一段：血最少的先，每人最多擋一次、被擋一次，擋了自己會倒就不擋 */
function planWards(room: BossRoomState, power: number): BossDefenseRecord['warded'] {
	const out: BossDefenseRecord['warded'] = []
	if (room.lesson) return out
	const alive = activeSeats(room).map((u) => room.players[u])
	const taken = (p: BossPlayerState) =>
		room.pendingHits[p.uid] ? defenseOf(room, p.uid).hitsTaken : 0
	for (const g of alive) {
		const { ward } = loadoutOf(g)
		if (!ward || g.wards) continue
		const mate = alive
			.filter((m) => !loadoutOf(m).ward && taken(m) && dist(m, g) <= ward)
			.filter((m) => !out.some((w) => w.mate === m.uid))
			.sort((a, b) => a.hp - b.hp)[0]
		if (!mate) continue
		const dmg = blowOn(room, g, room.pendingHits[mate.uid].dmg, power)
		const own = taken(g) ? blowOn(room, g, taken(g) * room.pendingHits[g.uid].dmg, power) : 0
		if (own + dmg < g.hp) out.push({ by: g.uid, mate: mate.uid, dmg })
	}
	return out
}

/** 一次出手由哪幾招組成：趕著走的敵人會把行程的下一項併進來，各有各的範圍與效果 */
const partsOf = (room: BossRoomState, foe: FoeState, shapes: Shape[]): Errand[] =>
	phaseOf(room, foe).agenda && foe.agenda && room.strike?.pick
		? foe.agenda.slice(0, 2)
		: [{ move: foe.move, shapes }]

/** 一次出手的紀錄，數字都還沒填 */
function blankDefense(room: BossRoomState, foe: FoeState, now: number): BossDefenseRecord {
	const move = moveOf(room, foe)
	return {
		seq: ++room.defenseSeq,
		foe: foe.id,
		move: move.id,
		name: move.name,
		struck: [],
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
		burnedFoes: {},
		spread: 0,
		at: now,
	}
}

/** 一個敵人揮完：結算這一次的傷害與反擊。還有人沒出手就輪到下一個，否則收尾這一回合 */
function resolveSwing(room: BossRoomState, now: number): void {
	const foe = swingingFoe(room)!
	const shapes = room.strike?.shapes ?? []
	const rec = { ...blankDefense(room, foe, now), struck: Object.keys(room.pendingHits) }
	const power = powerOf(room, foe)
	const parts = partsOf(room, foe, shapes)
	const acting = parts.map((part) => ({
		...part,
		ctx: moveContext(room, foe, part.shapes, rec, now),
		effects: effectsOf(room, foe, part.move),
	}))
	const seen = room.lesson && lessonFacts(room, { beat: 'swing' })
	rec.warded = planWards(room, power)
	for (const { by, dmg } of rec.warded) {
		rec.damageTaken += dmg
		room.players[by].hp -= dmg
		room.players[by].wards += 1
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
			rec.counterDamage = Math.max(rec.counterDamage, counterFrom(room, foe, uid, p))
		}
		if (sub.parries) p.rally = PARRY_AP
		const dmg = blowOn(room, p, sub.hitsTaken * pend.dmg, power)
		rec.damageBy[uid] = dmg
		rec.damageTaken += dmg
		harm(room, p, dmg)
		if (sub.hitsTaken) shatter(p)
		if (sub.fullParry && !p.downed) loadoutOf(p).onParried(traitContext(p))
		// 範圍外的餘波只傷血，不拉人也不踉蹌
		if (!sub.hitsTaken || p.downed || pend.outside) continue
		// 併在一起打的，只受打到自己的那一招影響
		for (const a of acting)
			if (parts.length === 1 || threatened(foe, a.shapes, p, uid))
				a.effects.forEach((e) => e.onStruck(a.ctx, uid))
	}
	chill(room, foe, rec)
	// 真的打到才散；分身掃過去，假人動也不動
	for (const d of room.decoys ?? []) if (threatened(foe, shapes, d)) d.struck ??= foe.id
	for (const a of acting) a.effects.forEach((e) => e.onSwung(a.ctx))
	// 這一擊也會毀掉替人擋刀的東西。先讓他衝完：撞上的就是那一根
	for (const { prop } of room.strike?.breaks ?? []) room.props[prop].standing = false
	for (const z of room.strike?.chips ?? []) room.cover[z] -= 1
	settleWings(room)
	if (rec.counterTriggered) {
		foe.shieldActive = false
		hurtFoe(room, foe, rec.counterDamage)
	}
	room.lastDefense = rec
	const { agenda } = phaseOf(room, foe)
	if (agenda && foe.agenda) {
		foe.agenda = foe.agenda.slice(agenda.done(room.strike?.pick ?? 0))
		foe.beats = (foe.beats ?? 0) + 1
	}
	room.swung.push({ foe: foe.id, shapes, ...(parts.length > 1 ? { parts } : {}) })
	const left = unswung(room)
	if (left.length) {
		syncPartyHp(room)
		if (checkEnd(room, now)) return
		if (!left.some((f) => room.queue.includes(f.id))) {
			// 等不及的都打完了：有人還沒走完就接著走，都走完了換剩下的
			recartAll(room)
			if (!everyoneDone(room)) return resumePlayerTurn(room, now)
			room.queue = left.map((f) => f.id)
		}
		beginSwing(room, now + (rec.counterTriggered ? reelOf(room, foe) : SWING_GAP_MS))
		return
	}
	closeRound(room, rec, seen || null, now)
}
/** 全部揮完之後才做的事：燃燒、地面變化、換場地、轉向、進入我方回合 */
function closeRound(
	room: BossRoomState,
	rec: BossDefenseRecord,
	seen: LessonFacts | null,
	now: number,
): void {
	burn(room, rec, now)
	const aged = ageGround(room.surfaces)
	const lit = room.props.filter((c) => c.burn).length
	const next = ageProps({ surfaces: aged.list, props: room.props, reactions: [] })
	const { gust } = room
	if (gust) {
		const blown = waft(next.surfaces, () => gust, ground(room))
		next.surfaces = blown.list
		next.reactions.push(...blown.reactions)
	}
	const stirred = stir(welling(next.surfaces, defOf(room).springs ?? []))
	next.surfaces = stirred.list
	next.reactions.push(...stirred.reactions)
	const burst = room.props.find((c, i) => c.burn && !next.props[i].standing)
	rec.spread = aged.lit + Math.max(0, next.props.filter((c) => c.burn).length - lit)
	if (next.reactions.length)
		publish(
			room,
			{ by: '', element: 'fire', at: burst ?? next.reactions[0] ?? leadFoe(room) },
			now,
			weigh(room, '', next),
		)
	else Object.assign(room, { surfaces: next.surfaces, props: next.props })
	// 新留下的火這回合不燒人，給大家一回合離開
	for (const { foe: id, shapes, parts } of room.swung) {
		const foe = foeById(room, id)!
		for (const part of parts ?? [{ move: foe.move, shapes }]) {
			const ctx = moveContext(room, foe, part.shapes, rec, now)
			effectsOf(room, foe, part.move).forEach((e) => e.onDone(ctx))
		}
	}
	scatter(room, now)
	if (gust) blowAll(room, gust, rec)
	const shot = looseAll(room, trapsDue(room))
	if (shot) rec.shot = shot
	restart(room)
	settleWings(room)
	const graded =
		seen &&
		gradeLesson(room, {
			...seen,
			taken: rec.totalHitsTaken,
			countered: rec.counterTriggered,
			fooled: rec.struck.some((u) => !!room.pendingDefenses[u]?.fooled),
		})
	const changed = changeArena(room, now)
	syncPartyHp(room)
	if (checkEnd(room, now)) return
	reshuffle(room)
	for (const f of livingFoes(room)) {
		approachFoe(room, f)
		turnFoe(room, f)
	}
	startPlayerTurn(room, now, graded !== null)
	// 先看清楚場地變成什麼樣，再開始算
	if (changed) room.clockAt = now + ARENA_SHOW_MS
}

const roads = new WeakMap<readonly Rect[], Map<number, readonly Rect[]>>()
/** 牠擠得進去的路；不上高台 */
function roadsFor(floor: readonly Rect[], girth: number): readonly Rect[] {
	let kept = roads.get(floor)
	if (!kept) roads.set(floor, (kept = new Map()))
	let out = kept.get(girth)
	if (!out) {
		out = streetOf(floor).filter((r) => r.shut || Math.min(r.x1 - r.x0, r.z1 - r.z0) >= girth)
		kept.set(girth, out)
	}
	return out
}
/** 站在軌道旁邊這麼近的人，也值得推車過去 */
const ASIDE = 1.5
/** 去找車的時候走得到平常的幾倍遠 */
const FETCH = 2.2
/** 會推車的敵人：繞到哪台車後面，推出去輾得到最多人；走不到或沒有人可輾就是 null */
function cartPost(
	room: BossRoomState,
	foe: FoeState,
	floor: readonly Rect[],
	solids: readonly Solid[],
	far: number,
): Vec[] | null {
	const { moves, body = 0 } = kindOf(room, foe)
	const able = phaseOf(room, foe).moves
	if (!moves.some((m) => able.includes(m.id) && m.effects?.some((e) => e.carts))) return null
	let best: { way: Vec[]; hit: number; len: number } | null = null
	room.props.forEach((c, i) => {
		const { rolls, radius } = propOf(c)
		if (!c.standing || !rolls) return
		const off = radius + body + 0.2
		for (const { from, to } of defOf(room).rails ?? []) {
			const k = off / dist(from, to)
			for (const s of [k, -k]) {
				const post = { x: c.x + (to.x - from.x) * s, z: c.z + (to.z - from.z) * s }
				if (!onFloor(floor, post) || dist(clearSpot(room, foe, post), post) > 0.05) continue
				const go = pushCart(room, i, post, foe)
				if (!go) continue
				const near = { ...go.lane, hx: go.lane.hx + ASIDE, hz: go.lane.hz + ASIDE }
				const hit = activeSeats(room).filter((u) => inAny([near], c, room.players[u], u)).length
				const way = hit && findPath(floor, solids, foe, post)
				const len = way ? pathLength(foe, way) : Infinity
				if (!way || len > far) continue
				if (!best || hit > best.hit || (hit === best.hit && len < best.len))
					best = { way, hit, len }
			}
		}
	})
	return (best as { way: Vec[] } | null)?.way ?? null
}
/** 動力停了：會開的敵人裡離繩子最近的那一個去拉，其他人照打 */
function errandOf(
	room: BossRoomState,
	foe: FoeState,
	floor: readonly Rect[],
	solids: readonly Solid[],
): Vec[] | null {
	const tends = (f: FoeState) => {
		const able = phaseOf(room, f).moves
		return kindOf(room, f).moves.flatMap((m) =>
			able.includes(m.id) ? (m.effects ?? []).flatMap((e) => e.tends ?? []) : [],
		)
	}
	for (const { id, rope } of idlePowers(room)) {
		if (!tends(foe).includes(id)) continue
		const near = livingFoes(room)
			.filter((f) => tends(f).includes(id))
			.sort((a, b) => dist(a, rope) - dist(b, rope))[0]
		if (near.id === foe.id)
			return findPath(floor, solids, foe, nearestSpot(floor, solids, [], rope))
	}
	return null
}
/** 沿著路走向這回合打牠最痛的人，沒有就找最近的 */
function approachFoe(room: BossRoomState, foe: FoeState): void {
	const { gait, body = 0 } = kindOf(room, foe)
	if (room.relay && defOf(room).throng?.still(foe.id, room.relay)) return
	if (!gait || foe.y || boundBy(foe) || hasStatus(foe, 'frozen')) return
	const floor = roadsFor(defOf(room).floor, gait.girth)
	const solids: Solid[] = [...room.props.filter((c) => c.standing), ...bodiesOf(room, foe)].map(
		(c) => ({ ...pick(c), body: Math.max(0, radiusOf(c) + body - HERO_R), standing: true }),
	)
	const post = cartPost(room, foe, floor, solids, gait.pace * FETCH * paceWith(foe))
	if (post) {
		if (dist(post.at(-1)!, foe) < 0.05) return
		foe.path = post
		foe.steps = (foe.steps ?? 0) + 1
		Object.assign(foe, pick(post.at(-1)!))
		return
	}
	const pace = gait.pace * paceWith(foe) * (foe.holding && !room.relay ? HURRY : 1)
	const errand = errandOf(room, foe, floor, solids)
	if (errand) return stride(room, foe, errand, pace)
	const worst = Object.entries(foe.threat).sort((a, b) => b[1] - a[1])[0]?.[0]
	const seats = activeSeats(room)
	const ways = (seats.includes(worst) ? [worst] : seats)
		.map((u) => {
			const to = room.players[u]
			// 貼太近揮不開，退到剛好的距離
			const gap = dist(foe, to)
			const back = gap < gait.gap * 0.65
			const k = gait.gap / (gap || 1)
			const goal = back ? { x: to.x + (foe.x - to.x) * k, z: to.z + (foe.z - to.z) * k } : to
			const way = findPath(floor, solids, foe, nearestSpot(floor, solids, [], goal))
			return way && { to, way, back, len: pathLength(foe, way) }
		})
		.filter((w) => w !== null)
		.sort((a, b) => a.len - b.len)
	if (!ways.length) return
	const { to, way, back } = ways[0]
	// 夠近還不算到，要看得到人
	const close = (p: Vec) => dist(p, to) <= gait.gap && inSight(defOf(room), p, to)
	stride(room, foe, way, pace, (p) => !back && close(p))
}
/** 沿著路走 left 公尺，或走到 there 說到了為止 */
function stride(
	room: BossRoomState,
	foe: FoeState,
	way: readonly Vec[],
	left: number,
	there: (p: Vec) => boolean = () => false,
): void {
	const path: Vec[] = []
	let at: Vec = pick(foe)
	for (const next of way) {
		while (dist(at, next) > 1e-6 && left > 0 && !there(at)) {
			const k = Math.min(1, WALK_STEP / dist(at, next))
			at = { x: at.x + (next.x - at.x) * k, z: at.z + (next.z - at.z) * k }
			left -= WALK_STEP
		}
		if (dist(at, next) > 1e-6) break
		path.push(next)
	}
	const end = clearSpot(room, foe, at)
	if (dist(end, foe) < 0.3) return
	foe.path = [...path.filter((p) => dist(p, end) > 0.05), end]
	foe.steps = (foe.steps ?? 0) + 1
	Object.assign(foe, end)
}
const WALK_STEP = 0.2
/** 沒得打的時候走得快一點 */
const HURRY = 1.5

/** 轉向這回合打牠最痛的人 */
function turnFoe(room: BossRoomState, foe: FoeState): void {
	if (boundBy(foe) || (room.relay && defOf(room).throng?.still(foe.id, room.relay))) return
	const worst = Object.entries(foe.threat).sort((a, b) => b[1] - a[1])[0]?.[0]
	if (kindOf(room, foe).body) {
		const near = activeSeats(room)
			.map((u) => room.players[u])
			.sort((a, b) => dist(foe, a) - dist(foe, b))[0]
		const to = room.players[worst] ?? near
		if (to) foe.facing = angleFrom(foe, to)
		return
	}
	if (!worst || !room.players[worst]) return
	const a = angleFrom(foe, room.players[worst])
	foe.facing = a < -0.25 ? -1 : a > 0.25 ? 1 : 0
}

/** 場地變化與換幕能動用的功能 */
function arenaContext(room: BossRoomState, now: number, by = ''): ArenaContext {
	return {
		spots: (mark) => defOf(room).marks?.[mark] ?? [],
		raise: (kind, near) => raiseProp(room, kind, near),
		fell: (kind, near) => {
			room.props = room.props.map((c) =>
				c.kind === kind && c.standing && dist(c, near) < 0.6 ? { ...c, standing: false } : c,
			)
		},
		collapse: (zone) => (room.cover[zone] = 0),
		leave: (element, at) => spill(room, '', element, at, now),
		rouse: (kind, share) => rouse(room, kind, share),
		rise: (id, stage, share, mark) => rise(room, id, stage, share, mark),
		tumble(id, share, mark) {
			const foe = foeById(room, id)
			const at = defOf(room).marks?.[mark]?.[0]
			if (!foe?.perched || foe.hp <= 0 || !at) return
			delete foe.perched
			Object.assign(foe, pick(at))
			bringDown(room, foe, Math.round(foe.maxHp * share))
			if (share) foe.stunned = room.turnNo + 1
		},
		muster(bearer, stage) {
			rise(room, bearer, stage, 1)
			muster(room, bearer)
		},
		reshape: (id) => reshape(room, id),
		// 已經是那個樣子就不必再來一次
		loom: (layout) => {
			if (room.layout !== layout) room.looming = { layout, by }
		},
	}
}
/** 這回合發生的事；只是有預兆也算有變化（空的），什麼都沒有是 null */
function stirEvents(room: BossRoomState): readonly StageEvent[] | null {
	const { events } = defOf(room)
	if (!events) return null
	const was = room.events ?? {}
	const scene: Omit<Plight, 'roll'> = {
		turn: room.turnNo,
		heroes: activeSeats(room)
			.map((u) => room.players[u])
			.map((p) => ({ ...p, level: levelAt(defOf(room), p) })),
		foeLeft(id) {
			const f = foeById(room, id)
			return !f || f.absent ? null : f.hp / f.maxHp
		},
		standing: livingFoes(room).length,
		opening: room.opening ?? '',
		used: (id) => !!room.spent?.[id],
		layout: room.layout ?? '',
		since(id) {
			const done = was[id]?.done
			return done === undefined ? null : room.turnNo - done
		},
	}
	const { log, due } = advance(events, was, (i) => ({
		...scene,
		roll: rollBossSlot(room.seed, room.turnNo, 61, i),
	}))
	if (Object.keys(log).length === Object.keys(was).length && !due.length) return null
	room.events = log
	return due
}
/** 有敵人換了階段：預告下一招之前，場地先變好。跳過的階段也要補上 */
function changeArena(room: BossRoomState, now: number): boolean {
	const due = livingFoes(room).filter((f) => f.arenaStage < f.stage)
	const { looming } = room
	const news = stirEvents(room)
	if (!due.length && !looming && !news) return false
	// 上一回合預告的先兌現，這一回合的預告留到下一回合
	if (looming) {
		delete room.looming
		reshape(room, looming.layout)
	}
	for (const foe of due) {
		const ctx = arenaContext(room, now, foe.id)
		while (foe.hp > 0 && foe.arenaStage < foe.stage) {
			foe.arenaStage += 1
			for (const c of kindOf(room, foe).phases[foe.arenaStage].enter ?? []) c.apply(ctx)
		}
	}
	for (const e of news ?? []) for (const c of e.then) c.apply(arenaContext(room, now))
	// 掉進火裡的東西也會著火；油桶一樣先冒煙一回合
	const { surfaces, props } = kindle(
		{ surfaces: room.surfaces, props: room.props, reactions: [] },
		false,
	)
	Object.assign(room, { surfaces, props })
	return true
}
/** 測試與換階段共用：把到期的場地變化一次做完 */
export const settleArena = (room: BossRoomState, now = Date.now()): boolean =>
	changeArena(room, now)

/** 換到另一個 Layout：人移到最近空位，懸空的火與東西清掉，掩護照新的區域重算 */
function reshape(room: BossRoomState, id: string): void {
	const layout = layoutOf(ENCOUNTERS[room.bossId], id)
	if (!layout) return
	const tops = new Map(room.seatOrder.map((u) => [u, heightAt(defOf(room), room.players[u])]))
	room.layout = id
	delete room.still
	delete room.stirring
	room.ground = hungGround(layout, ENCOUNTERS[room.bossId].strings ?? [], room.cut ?? [])
	const { floor, zones } = defOf(room)
	room.cover = Object.fromEntries(zones.filter((z) => z.cover).map((z) => [z.id, z.cover!]))
	const solids = solidsOf(room)
	const taken: Vec[] = []
	for (const uid of room.seatOrder) {
		const p = room.players[uid]
		const was = tops.get(uid) ?? 0
		if (!onFloor(floor, p) || !canStand(floor, solids, taken, p))
			Object.assign(p, nearestSpot(floor, solids, taken, p))
		const hurt = dropHurt(was, heightAt({ zones }, p))
		if (hurt && !p.downed) harm(room, p, hurt)
		taken.push(p)
	}
	for (const foe of room.foes) {
		// 地變了，公布的地方作廢重排
		delete foe.agenda
		const { body, wedged } = kindOf(room, foe)
		if (!body || wedged || foe.y) continue
		if (!onFloor(floor, foe)) Object.assign(foe, nearestSpot(floor, solids, taken, foe))
	}
	room.surfaces = room.surfaces.filter((s) => onFloor(floor, s))
	keepDecoys(room, (d) => onFloor(floor, d))
	room.props = room.props.map((c) =>
		c.standing && !onFloor(floor, c) ? { ...c, standing: false } : c,
	)
}

/** 倒下的這種敵人回到開場的位置站起來；有人佔著就挪到旁邊 */
function rouse(room: BossRoomState, kind: string, share: number): void {
	defOf(room).foes.forEach((place, slot) => {
		const old = room.foes[slot]
		if (place.foe.id !== kind || old.hp > 0) return
		const foe = freshFoe(place, slot, room.seatOrder.length)
		foe.hp = Math.ceil(foe.maxHp * (place.share ?? share))
		Object.assign(foe, clearSpot(room, foe, place.at))
		room.foes[slot] = foe
		// 倒著的時候旁邊可能落了石頭：起身時由近到遠撞開，直到路通
		const near = room.props.filter((c) => c.standing).sort((a, b) => dist(a, foe) - dist(b, foe))
		for (const c of near) {
			if (reachable(room, room.props)) break
			c.standing = false
		}
	})
}

/** 這一個敵人進場或重新站起來：身上的東西全清掉，換上新的血條 */
function rise(room: BossRoomState, id: string, stage: number, share: number, mark?: string): void {
	const slot = room.foes.findIndex((f) => f.id === id)
	const place = defOf(room).foes.find((f) => f.id === id)
	if (slot < 0 || !place) return
	const was = room.foes[slot]
	const foe = freshFoe({ ...place, absent: false }, slot, room.seatOrder.length)
	foe.hp = foe.maxHp = Math.ceil(foe.maxHp * share)
	foe.stage = foe.arenaStage = stage
	foe.raged = stage > 0 && stage === place.foe.phases.length - 1
	const at = (mark && defOf(room).marks?.[mark]?.[0]) || (was.absent ? place.at : was)
	Object.assign(foe, pick(at))
	room.foes[slot] = foe
	if (!place.foe.wedged) Object.assign(foe, clearSpot(room, foe, at))
	turnFoe(room, foe)
}

/** 照這樣擺，每個人都還走得到每個敵人跟前。倒地的人也算：救起來之後要走得出去 */
function reachable(room: BossRoomState, list: PropState[]): boolean {
	const { floor } = defOf(room)
	const solids = solidsOf(room, list)
	const bodies = bodiesOf(room)
	const people = room.seatOrder.map((u) => room.players[u])
	return livingFoes(room).every((f) => {
		const front = nearestSpot(floor, solids, [], { x: f.x, z: f.z + kindOf(room, f).foot + 1 })
		// 地本來就是斷開的，不算東西擋的
		return people.every(
			(p) => findPath(floor, solids, p, front) || !findPath(floor, bodies, p, front),
		)
	})
}

/** 在附近立起一個東西會變成什麼樣子：不壓到人、不貼著別的東西，也不能把任何人的路堵死。沒空位就原樣回傳 */
function withRaised(
	room: BossRoomState,
	props: PropState[],
	kind: PropKind,
	near: Vec,
): PropState[] {
	const def = defOf(room)
	const slot = props.findIndex((c) => c.kind === kind && !c.standing)
	if (slot < 0) return props
	const people = room.seatOrder.map((u) => room.players[u])
	const { radius } = propOf({ kind })
	for (const r of [0, 0.7, 1.4])
		for (let i = 0; i < (r ? 8 : 1); i++) {
			const a = (i / 8) * Math.PI * 2
			const at = { x: near.x + Math.cos(a) * r, z: near.z + Math.sin(a) * r }
			if (!onFloor(def.floor, at)) continue
			if (people.some((p) => dist(p, at) < radius + 0.6)) continue
			if (bodiesOf(room).some((b) => dist(b, at) < radius + b.body + 0.3)) continue
			if (props.some((c) => c.standing && dist(c, at) < radius + propOf(c).radius + 0.3)) continue
			const next = props.map((c, k) => (k === slot ? { kind, ...at, standing: true } : c))
			if (reachable(room, next)) return next
		}
	return props
}
function raiseProp(room: BossRoomState, kind: PropKind, near: Vec): void {
	room.props = withRaised(room, room.props, kind, near)
}

/** 跳到這裡會落在哪：不壓到人、東西與別的敵人，也不上高台 */
export function landingOf(room: BossRoomState, foe: FoeState, at: Vec): Vec {
	const { body = 0, berth = body + HERO_R + 0.1 } = kindOf(room, foe)
	const near = berth
	const d = dist(foe, at)
	// 落在朝自己來的那一側：砸中人，但不會越過他頭頂
	return clearSpot(
		room,
		foe,
		d > near
			? { x: at.x + ((foe.x - at.x) * near) / d, z: at.z + ((foe.z - at.z) * near) / d }
			: foe,
	)
}
/** 離某處最近、這個敵人站得下的地方 */
function clearSpot(room: BossRoomState, foe: FoeState, at: Vec): Vec {
	const { body = 0 } = kindOf(room, foe)
	const solids: Solid[] = [
		...room.props.filter((c) => c.standing),
		...bodiesOf(room, foe),
		...room.seatOrder.map((u) => ({
			body: HERO_R,
			...pick(room.players[u]),
			standing: true as const,
		})),
	].map((c) => ({ body: radiusOf(c) + body - HERO_R, ...pick(c), standing: true }))
	const { floor } = defOf(room)
	return pick(nearestSpot(streetOf(floor), solids, [], at))
}
const pick = ({ x, z }: Vec): Vec => ({ x, z })
/** 這次出手會換到哪裡；留在原地就是 null；prop 是撞上第幾個東西（-1 沒有）。畫面先過去，結算後站的就是同一點 */
export function leapOf(room: BossRoomState): (Vec & { airborne: boolean; prop: number }) | null {
	const foe = swingingFoe(room)
	const go = foe && travelOf(moveOf(room, foe))
	const to = go && arrive(room, foe, go, room.strike?.shapes ?? [])
	return to ? { ...to.at, airborne: go!.airborne, prop: to.prop } : null
}
const travelOf = (move: BossMove): Travel | undefined =>
	move.effects?.find((e) => e.travel)?.travel ?? undefined
const arrive = (room: BossRoomState, foe: FoeState, go: Travel, shapes: readonly Shape[]) =>
	go.arrive({
		from: pick(foe),
		shapes,
		landing: (at) => landingOf(room, foe, at),
		dash: (angle, far) => dash(room, foe, angle, far),
	})
/** 貼著地直衝：一步步往前，撞到東西、別的敵人、台階或場邊就停。人不擋路，會被撞開 */
function dash(room: BossRoomState, foe: FoeState, angle: number, far: number): Arrival {
	const def = defOf(room)
	const { body = 0 } = kindOf(room, foe)
	const s = Math.sin(angle)
	const c = Math.cos(angle)
	let at = pick(foe)
	for (let d = DASH_STEP; d <= far; d += DASH_STEP) {
		const next = { x: foe.x + s * d, z: foe.z + c * d }
		const nose = { x: next.x + s * body, z: next.z + c * body }
		// 本來就貼著的不算撞上，往外走得開
		const prop = room.props.findIndex(
			(p) => p.standing && dist(p, next) < body + propOf(p).radius && dist(p, next) < dist(p, at),
		)
		if (prop >= 0) return { at: clearSpot(room, foe, at), prop }
		if (!onFloor(def.floor, nose) || groundAt(def, nose) >= 1) break
		if (bodiesOf(room, foe).some((b) => dist(b, next) < b.body + body)) break
		at = next
	}
	return { at: clearSpot(room, foe, at), prop: -1 }
}
const DASH_STEP = 0.2

/** 招式效果能用的功能 */
function moveContext(
	room: BossRoomState,
	foe: FoeState,
	shapes: readonly Shape[],
	rec: BossDefenseRecord,
	now: number,
): MoveContext {
	const def = defOf(room)
	return {
		pull(uid, to) {
			const p = room.players[uid]
			const d = dist(foe, p)
			const was = heightAt(def, p)
			const down = was - groundAt(def, foe) >= 1
			if (d <= to && !down) return
			// 他就在頭頂上時沒有方向可言，往面前拖
			const k = to / d
			const at =
				d < 0.3
					? { x: foe.x, z: foe.z + to }
					: { x: foe.x + (p.x - foe.x) * k, z: foe.z + (p.z - foe.z) * k }
			// 站得比牠高的是被拖下來：落在牠踩的那一層，不會又掛回樓上
			Object.assign(
				p,
				nearestSpot(
					def.floor,
					solidsOf(room),
					othersOf(room, uid),
					at,
					(q) => !down || heightAt(def, q) <= groundAt(def, foe),
				),
			)
			drop(room, p, was, rec)
			p.path = [{ x: p.x, z: p.z }]
			p.steps += 1
			rec.pulled.push(uid)
		},
		stagger: (uid, points) => (room.players[uid].stagger += points),
		shield: () => (foe.shieldActive = true),
		afflict: (uid, status) => addStatus(room.players[uid], status),
		douse: (uid, element) => apply(room, planDouse(room, [element], room.players[uid])),
		land() {
			const go = travelOf(moveOf(room, foe))
			const to = go && arrive(room, foe, go, shapes)
			if (!to) return false
			Object.assign(foe, to.at)
			// 從高處躍下來的，之後就在地上
			if (foe.perched) {
				delete foe.perched
				delete foe.y
			}
			if (to.prop < 0) return false
			room.props[to.prop].standing = false
			return true
		},
		suffer: (status) => addStatus(foe, status),
		leave(element) {
			for (const s of shapes) if (s.type === 'disc') spill(room, '', element, s, now)
		},
		soar(mark, y) {
			const at = def.marks?.[mark] ?? []
			if (!at.length || weighedDown(foe)) return
			Object.assign(foe, pick(at[room.turnNo % at.length]), { y })
		},
		alight: () => delete foe.y,
		hop(mark) {
			if (foe.hp <= 0 || boundBy(foe)) return
			const spots = (def.marks?.[mark] ?? []).filter((p) => onFloor(def.floor, p))
			if (!spots.length) return
			const here = spots.findIndex((p) => dist(p, foe) < 1.6)
			Object.assign(foe, clearSpot(room, foe, spots[(here + 1) % spots.length]))
		},
		blow: (uid, force) => push(room, uid, { angle: angleFrom(foe, room.players[uid]), force }, rec),
		sweep(force) {
			const { list, reactions } = waft(
				room.surfaces,
				(s) => ({ angle: angleFrom(foe, s), force }),
				ground(room),
			)
			const plan = weigh(room, '', { surfaces: list, props: room.props, reactions })
			if (reactions.length) publish(room, { by: '', element: 'fire', at: reactions[0] }, now, plan)
			else apply(room, plan)
		},
		muster: () => muster(room),
		heave() {
			const go = room.strike?.rolled
			if (!go) return
			const other = go.foe ? foeById(room, go.foe) : undefined
			if (other) {
				hurtFoe(room, other, propOf(room.props[go.prop]).topple)
				addStatus(other, 'opened')
			}
			rec.rolled = go
			park(room, go.prop, go.to)
		},
		raise(kind) {
			for (const s of shapes) if (s.type === 'disc') raiseProp(room, kind, s)
		},
		restart(power) {
			room.stirring = [...(room.stirring ?? []), power]
		},
	}
}

// ── 風與高度 ───────────────────────────────────────

/** 這裡是第幾層；不在地上是 null */
const ground = (room: BossRoomState) => {
	const def = defOf(room)
	return (at: Vec): number | null => (onFloor(def.floor, at) ? levelAt(def, at) : null)
}
export interface WindPlan extends Shove {
	/** 吹不動他的原因 */
	held: Hold | null
}
/** 他站在 at 時被這陣風吹會怎樣。預覽、AI 與結算都問這裡 */
export function planWind(
	room: BossRoomState,
	uid: string,
	at: Vec,
	gust: Gust | null | undefined = room.gust,
): WindPlan | null {
	if (!gust) return null
	const def = defOf(room)
	const held = holdAt(def, room.props, at, gust)
	if (held) return { at, fell: false, held }
	const force = gust.force * (1 - resistOf(soakedHero(room, room.players[uid]).resists, 'wind'))
	const out = shove(def, solidsOf(room), othersOf(room, uid), at, { ...gust, force })
	return { ...out, held: null }
}
export interface GustPlan extends PourPlan {
	/** 轉過去的敵人，新的 facing */
	turned: Record<string, number>
}
/** 站在這裡朝這個敵人搧一陣風會怎樣。預覽、AI 與結算都問這裡 */
export function planGust(room: BossRoomState, uid: string, foe: FoeState, force: number): GustPlan {
	const p = room.players[uid]
	const level = levelAt(defOf(room), p)
	const angle = angleFrom(p, foe)
	const { list: surfaces, reactions } = waft(
		room.surfaces,
		(s) => (s.level === level && inDraft(p, foe, s, s.r) ? { angle, force } : null),
		ground(room),
	)
	const plan = weigh(room, uid, { surfaces, props: room.props, reactions })
	const { turn, body } = kindOf(room, foe)
	const turned: GustPlan['turned'] = {}
	// 腳被纏住的轉不動
	if (!boundBy(foe)) {
		const resist = resistOf(soakedFoe(room, foe).resists, 'wind')
		const to = averted(facingOf(room, foe), angleFrom(foe, p), resist) / turn
		turned[foe.id] = body ? to : clamp(to, -1, 1)
	}
	return { ...plan, turned }
}
/** 從 was 這麼高的地方落到現在站的地方：一層樓站得穩，再高就摔傷 */
function drop(room: BossRoomState, p: BossPlayerState, was: number, rec: BossDefenseRecord): void {
	const hurt = dropHurt(was, heightAt(defOf(room), p))
	if (!hurt || p.downed) return
	rec.damageTaken += Math.min(p.hp, hurt)
	harm(room, p, hurt)
}
/** 真的把他推走；掉下去就扣血，從最近的繫繩點拉回來 */
function push(room: BossRoomState, uid: string, gust: Gust, rec: BossDefenseRecord): void {
	const p = room.players[uid]
	const plan = planWind(room, uid, p, gust)
	if (!plan || p.downed || (!plan.fell && dist(plan.at, p) < 0.05)) return
	const from = pick(p)
	const { at, fell } = plan
	const to = fell ? haulSpot(defOf(room), solidsOf(room), othersOf(room, uid), at) : at
	rec.blown = { ...rec.blown, [uid]: { from: rec.blown?.[uid]?.from ?? from, to: pick(at), fell } }
	// 被吹走不算自己走動
	p.from = { x: p.from.x + to.x - p.x, z: p.from.z + to.z - p.z }
	Object.assign(p, pick(to))
	p.path = [pick(to)]
	p.steps += 1
	if (!fell) return
	rec.damageTaken += Math.min(p.hp, FALL_DMG)
	harm(room, p, FALL_DMG)
	p.stagger += FALL_TAX
}
/** 全部人一起被吹：下風處的先走，結果才不看座位 */
function blowAll(room: BossRoomState, gust: Gust, rec: BossDefenseRecord): void {
	const s = Math.sin(gust.angle)
	const c = Math.cos(gust.angle)
	const along = (u: string) => room.players[u].x * s + room.players[u].z * c
	const across = (u: string) => room.players[u].x * c - room.players[u].z * s
	for (const u of activeSeats(room).sort((a, b) => along(b) - along(a) || across(a) - across(b)))
		push(room, u, gust, rec)
}
/** 這回合還會發動的陷阱：輪到、而且還沒被人先拉發 */
export const trapsDue = (room: BossRoomState): Trap[] =>
	(defOf(room).traps ?? [])
		.map(trapOf)
		.filter(
			(t) =>
				t.armed(room.turnNo) && !room.loosed?.includes(t.id) && powered(room.still, t.spec.power),
		)
/** 敵人拉過繩子的動力重新轉起來 */
function restart(room: BossRoomState): void {
	if (!room.stirring) return
	wake(room, room.stirring)
	delete room.stirring
}
function wake(room: BossRoomState, ids: readonly string[]): void {
	const left = (room.still ?? []).filter((id) => !ids.includes(id))
	if (left.length) room.still = left
	else delete room.still
}
/** 場上現在能操作的機關；動力停著的，照沒有動力的用法算 */
export const devicesIn = (room: BossRoomState): DeviceSpot[] =>
	devicesOf(defOf(room)).map((spec) => asPowered(room.still, spec))
/** 每個陷阱再過幾回合發動；這回合已經發過的算下一輪。沒有動力的不列 */
export const trapWaits = (room: BossRoomState): Record<string, number> =>
	Object.fromEntries(
		(defOf(room).traps ?? [])
			.map(trapOf)
			.filter((t) => powered(room.still, t.spec.power))
			.map((t) => {
				const spent = t.armed(room.turnNo) && room.loosed?.includes(t.id)
				return [t.id, spent ? 1 + t.wait(room.turnNo + 1) : t.wait(room.turnNo)]
			}),
	)
/** 站在這裡，這個陷阱打不打得到 */
export const caughtBy = (room: BossRoomState, trap: Trap, at: Vec): boolean =>
	trap.strikes({ x: at.x, z: at.z, level: levelAt(defOf(room), at) }, room.props)
/** 站在這裡，這回合的陷阱一共讓他掉多少血 */
export const trapHurtAt = (room: BossRoomState, p: BossPlayerState, at: Vec): number =>
	trapsDue(room)
		.filter((t) => caughtBy(room, t, at))
		.reduce((n, t) => n + Math.round(t.spec.dmg * hurtShareAt(room, p, at)), 0)
/** 打在這個敵人身上掉多少血 */
const trapOnFoe = (room: BossRoomState, trap: Trap, foe: FoeState): number =>
	!foe.y && caughtBy(room, trap, foe) ? Math.round(foe.maxHp * trap.spec.share) : 0
/** 發動：不分敵我。hit：敵人的血怎麼扣，拉鏈子的人要算功勞 */
function looseAll(
	room: BossRoomState,
	traps: readonly Trap[],
	hit: (foe: FoeState, dmg: number) => void = (foe, dmg) => hurtFoe(room, foe, dmg),
): Shot | null {
	if (!traps.length) return null
	const shot: Shot = { traps: traps.map((t) => t.id), hurt: {}, foes: {} }
	for (const trap of traps) {
		for (const u of activeSeats(room)) {
			const p = room.players[u]
			if (!caughtBy(room, trap, p)) continue
			const dmg = Math.round(trap.spec.dmg * hurtShareAt(room, p))
			shot.hurt[u] = (shot.hurt[u] ?? 0) + Math.min(p.hp, dmg)
			harm(room, p, dmg)
		}
		for (const foe of livingFoes(room)) {
			const dmg = trapOnFoe(room, trap, foe)
			if (!dmg) continue
			shot.foes[foe.id] = (shot.foes[foe.id] ?? 0) + Math.min(foe.hp, dmg)
			hit(foe, dmg)
		}
	}
	return shot
}
/** 飛著的敵人掉下來摔多重 */
export const CRASH_DMG = 12
function bringDown(room: BossRoomState, foe: FoeState, dmg: number): void {
	delete foe.y
	Object.assign(foe, clearSpot(room, foe, foe))
	hurtFoe(room, foe, dmg)
}
/** 翅膀結冰或沾油的飛不住 */
function settleWings(room: BossRoomState): void {
	for (const f of livingFoes(room))
		if (f.y && !f.perched && weighedDown(f)) bringDown(room, f, CRASH_DMG)
}

/**
 * 魔王出手之後，還踩在元素裡的都沾上身，再一起結算身上與腳下的火；不分敵我。
 * 先讓會起反應的全部發生，其他人才沾：誰先算都一樣。只看這一刻之前就在地上的，剛燒起來的不算
 */
function burn(room: BossRoomState, rec: BossDefenseRecord, now: number): void {
	const hosts: Host[] = [...activeSeats(room).map((u) => room.players[u]), ...livingFoes(room)]
	const before = room.surfaces
	const remain = () => before.filter((s) => room.surfaces.includes(s))
	/** 這次起過反應或被波及的人不再算火：爆燃已經傷過，或水替他擋掉了 */
	const reacted = new Set<Host>()
	const step = (host: Host, reacts: boolean) => {
		for (const s of underfoot(soakedOf(room, host), remain())) {
			if (host.hp <= 0 || s.kind === 'steam' || !room.surfaces.includes(s)) continue
			const plan = meet(room, host, s, true, '')
			if (!plan || (reacts && !plan.reactions.length)) continue
			if (!plan.reactions.length) {
				apply(room, plan)
				continue
			}
			publish(room, { by: '', element: s.kind, at: host }, now, plan)
			reacted.add(host)
			for (const e of plan.reactions) {
				for (const u in e.hurt) reacted.add(room.players[u])
				for (const id in e.foes) reacted.add(foeById(room, id)!)
			}
		}
	}
	for (const host of hosts) step(host, true)
	for (const host of hosts) if (!reacted.has(host)) step(host, false)
	for (const host of hosts) {
		if (host.hp <= 0 || reacted.has(host)) continue
		const hurt = searOf(soakedOf(room, host), remain())
		if (!hurt) continue
		if (isHero(host)) {
			rec.burned[host.uid] = Math.min(host.hp, hurt)
			harm(room, host, hurt)
		} else {
			rec.burnedFoes[host.id] = Math.min(host.hp, hurt)
			hurtFoe(room, host, hurt)
		}
	}
}
/** 教學不會死，最多剩一口氣 */
function harm(room: BossRoomState, p: BossPlayerState, dmg: number): void {
	p.hp = Math.max(room.lesson ? 1 : 0, roundHp(p.hp - dmg))
	p.downed = p.hp <= 0
	// 沾上的東西跟著倒下消失，增益還在：救起來接著用
	if (p.downed) p.statuses = cleansed(p)
}
export interface PourPlan {
	surfaces: Surface[]
	props: PropState[]
	reactions: Spill['reactions']
	/** 因此身上狀態變了的敵人 */
	statuses: Record<string, StatusState[]>
	/** 因此身上狀態變了的自己人 */
	heroes: Record<string, StatusState[]>
	/** 沾到假人身上時才有 */
	decoys?: DecoyState[]
}
/** 在某處放下元素會變成什麼樣子、炸到誰；只推算不改狀態，前端拿來預覽 */
export function planPour(room: BossRoomState, by: string, element: Element, at: Vec): PourPlan {
	const def = defOf(room)
	const { list, reactions } = pour(room.surfaces, {
		kind: element,
		x: at.x,
		z: at.z,
		r: SURFACE_R,
		level: levelAt(def, at),
		left: SURFACE_TURNS,
		by,
	})
	// 魔王留下的火不會當場引爆油桶，大家還有一回合
	return weigh(room, by, kindle({ surfaces: list, props: room.props, reactions }, !!by))
}
/** 這些反應炸到誰、傷到哪些敵人 */
function weigh(room: BossRoomState, by: string, g: Ground): PourPlan {
	const statuses: PourPlan['statuses'] = {}
	const heroes: PourPlan['heroes'] = {}
	let { props } = g
	for (const e of g.reactions) {
		const { status, grows, coat } = ruleOf(e.type)
		if (grows && !e.level) props = withRaised(room, props, grows, e)
		if (!status && !coat) continue
		const caught = (who: Soaked): StatusState[] => {
			const next = coat ? soak(who, [coat]).statuses : [...who.statuses]
			return status ? afflict({ ...who, statuses: next }, status) : next
		}
		for (const f of livingFoes(room).filter((f) => treads(room, f, e)))
			statuses[f.id] = caught({
				...soakedFoe(room, f),
				statuses: statuses[f.id] ?? f.statuses,
			})
		for (const u of activeSeats(room)) {
			const who = soakedHero(room, room.players[u])
			if (standsIn(who, e)) heroes[u] = caught({ ...who, statuses: heroes[u] ?? who.statuses })
		}
	}
	return {
		statuses,
		heroes,
		surfaces: g.surfaces,
		props,
		reactions: g.reactions.map((e) => {
			const area = { ...e, id: 0, kind: 'fire' as const, left: 0, by, r: e.r + BLAST_REACH }
			const near = activeSeats(room)
				.map((u) => [u, soakedHero(room, room.players[u])] as const)
				.filter(([, p]) => standsIn(p, area))
			const { hero, boss } = ruleOf(e.type)
			return {
				...e,
				hurt: hero
					? Object.fromEntries(near.map(([u, p]) => [u, reactionHurt(p, e.type, e.dose)]))
					: {},
				foes: boss
					? Object.fromEntries(
							livingFoes(room)
								.filter((f) => treads(room, f, area))
								.map((f) => [f.id, reactionHurt(soakedFoe(room, f), e.type, e.dose)]),
						)
					: {},
			}
		}),
	}
}
/** 身上爆開時，離身體邊緣多近會被波及 */
export const BODY_BLAST = SURFACE_R + BLAST_REACH
/** 身上變成這樣、起了這些反應：地面不變，貼著他的人可能被波及 */
function spreadFrom(
	room: BossRoomState,
	host: Host,
	statuses: StatusState[],
	reactions: readonly Flash[],
): PourPlan {
	const def = defOf(room)
	const hero = isHero(host)
	const { x, z, level } = soakedOf(room, host)
	const near = (at: Vec) => (hero ? dist(host, at) : edgeGap(room, host, at)) < BODY_BLAST
	const mates = activeSeats(room).filter((u) => {
		const p = room.players[u]
		return levelAt(def, p) === level && near(p)
	})
	const struck = livingFoes(room).filter(
		(f) => f === host || (!level && soakedFoe(room, f).grounded && near(f)),
	)
	return {
		surfaces: room.surfaces,
		props: room.props,
		statuses: hero ? {} : { [host.id]: statuses },
		heroes: hero ? { [host.uid]: statuses } : {},
		reactions: reactions.map(({ type, dose }) => ({
			type,
			...(dose ? { dose } : {}),
			x,
			z,
			r: SURFACE_R,
			level,
			hurt: ruleOf(type).hero
				? Object.fromEntries(
						mates.map((u) => [u, reactionHurt(soakedHero(room, room.players[u]), type, dose)]),
					)
				: {},
			foes: ruleOf(type).boss
				? Object.fromEntries(
						struck.map((f) => [f.id, reactionHurt(soakedFoe(room, f), type, dose)]),
					)
				: {},
		})),
	}
}
/** 把這幾樣依序潑在他身上會怎樣 */
export function planDouse(
	room: BossRoomState,
	elements: readonly Element[],
	host: Host,
	/** 沾過去幾成 */
	share = 1,
): PourPlan {
	const { statuses: all, reactions } = soak(soakedOf(room, host), elements)
	const statuses = share < 1 ? thin(all, host.statuses, share) : all
	return spreadFrom(room, host, statuses, reactions)
}

/** 新沾上的打折；原本身上的不會因此變短 */
const thin = (next: StatusState[], old: readonly StatusState[], share: number): StatusState[] =>
	next.flatMap((s) => {
		if (old.includes(s) || s.left === null) return [s]
		const had = old.find((o) => o.id === s.id)
		const left = Math.max(had?.left ?? 0, Math.round(s.left * share * 100) / 100)
		return left > 0 ? [{ ...s, left }] : []
	})

/** 他碰到地上這一塊會怎樣；沒事就是 null。by：自己走進去的才算他引發的 */
function meet(
	room: BossRoomState,
	host: Host,
	surface: Surface,
	stay: boolean,
	by: string,
): PourPlan | null {
	const met = contact(soakedOf(room, host), surface, stay)
	if (!met) return null
	return met.ignites
		? planPour(room, by, 'fire', host)
		: spreadFrom(room, host, met.statuses, met.reactions)
}
export interface TreadPlan extends PourPlan {
	/** 最後踩到什麼、在哪裡 */
	element: Element
	at: Vec
}
/** 沿著這條路走會沾到什麼、引發什麼；沒事就是 null。前端拿來預覽 */
export function planTread(
	room: BossRoomState,
	uid: string,
	path: readonly Vec[],
): TreadPlan | null {
	const def = defOf(room)
	const me = room.players[uid]
	let view = room
	let out = null as TreadPlan | null
	const touches = trail(soakedHero(room, me), room.surfaces, path, (p) => levelAt(def, p))
	for (const { surface, stay, x, z } of touches) {
		// 前面的反應可能已經把它燒掉了
		if (surface.kind === 'steam' || !view.surfaces.includes(surface)) continue
		const here = { ...view, players: { ...view.players, [uid]: { ...view.players[uid], x, z } } }
		const step = meet(here, here.players[uid], surface, stay, uid)
		if (!step) continue
		view = applied(here, step)
		out = {
			...step,
			statuses: { ...out?.statuses, ...step.statuses },
			heroes: { ...out?.heroes, ...step.heroes },
			reactions: [...(out?.reactions ?? []), ...step.reactions],
			element: surface.kind,
			at: { x, z },
		}
	}
	return out
}
/** 沿著這條路走到 to，等敵人出完手：自己一共會掉多少血、路上引發了什麼。前端拿來預覽 */
export function foresee(
	room: BossRoomState,
	uid: string,
	to: Vec,
	path: readonly Vec[],
): { hurt: number; tread: TreadPlan | null } {
	const tread = planTread(room, uid, path)
	const after = tread ? applied(room, tread) : room
	const blown = tread?.reactions.reduce((n, e) => n + (e.hurt[uid] ?? 0), 0) ?? 0
	const p = after.players[uid]
	return { hurt: blown + burnAt(after, p, to) + trapHurtAt(after, p, to), tread }
}
/** 打散的假人把帶著的元素放出來：打散它的還貼在旁邊就潑在牠身上，不然落在原地 */
function scatter(room: BossRoomState, now: number): void {
	if (!room.decoys) return
	const { list, broken } = agedDecoys(room.decoys)
	room.decoys = list
	keepDecoys(room, (d) => !!room.players[d.by] && !room.players[d.by].downed)
	for (const { carry: element, struck, ...d } of broken) {
		if (!element) continue
		const foe = foeById(room, struck)
		const at = { x: d.x, z: d.z }
		const splashed = !!foe && foe.hp > 0 && !foe.y && !d.level && edgeGap(room, foe, d) < BODY_BLAST
		publish(
			room,
			splashed ? { by: '', element, at: foe, foe: foe.id } : { by: '', element, at },
			now,
			splashed ? planDouse(room, [element], foe) : planPour(room, '', element, at),
		)
	}
}
/** 丟在假人身上：他帶著，地上不留東西。沒丟中或他沾不住就是 null */
export function planCoat(room: BossRoomState, element: Element, at: Vec): PourPlan | null {
	const level = levelAt(defOf(room), at)
	const on = room.decoys?.find(
		(d) => d.level === level && dist(d, at) < DECOY_GRASP && DECOYS[d.kind].holds(d, element),
	)
	if (!on) return null
	return {
		surfaces: room.surfaces,
		props: room.props,
		reactions: [],
		statuses: {},
		heroes: {},
		decoys: room.decoys!.map((d) => (d === on ? { ...d, carry: element } : d)),
	}
}
/** 照推算換上新的地面與狀態 */
function apply(room: BossRoomState, plan: PourPlan): void {
	if (plan.decoys) room.decoys = plan.decoys
	room.surfaces = plan.surfaces
	room.props = plan.props
	for (const id in plan.statuses) foeById(room, id)!.statuses = plan.statuses[id]
	for (const u in plan.heroes) room.players[u].statuses = plan.heroes[u]
}
/** 照推算換上新的地面與狀態之後的樣子；不改傳入的房間，也不扣血 */
export function applied(room: BossRoomState, plan: PourPlan): BossRoomState {
	const { surfaces, props, statuses, heroes, decoys = room.decoys } = plan
	const players = { ...room.players }
	for (const u in heroes) players[u] = { ...players[u], statuses: heroes[u] }
	return {
		...room,
		surfaces,
		props,
		...(decoys ? { decoys } : {}),
		players,
		foes: room.foes.map((f) => (statuses[f.id] ? { ...f, statuses: statuses[f.id] } : f)),
	}
}
/** 推倒第 i 個東西，會砸到這個敵人多少血 */
function tippedOnto(room: BossRoomState, i: number, foe: FoeState, at: Vec): number {
	const it = room.props[i]
	const { cavein, topple, rolls } = propOf(it)
	if (rolls) return pushCart(room, i, at)?.foe === foe.id ? topple : 0
	return foe.y || (cavein && edgeGap(room, foe, it) >= cavein.foes) ? 0 : topple
}
export interface TopplePlan extends PourPlan {
	/** 砸向誰；頂板塌下來卻沒砸到敵人時沒有 */
	foe?: string
	/** 推的是第幾個 */
	prop: number
	/** 砸在牠身前的哪裡 */
	at: Vec
	/** 潑出來的元素；沒有就只是砸過去 */
	element?: Element
	/** 頂板塌下來砸到的人各掉多少血 */
	crushed?: Record<string, number>
	/** 一起砸到的其他敵人 */
	also?: readonly string[]
	/** 推的是車：沿著軌道跑到哪裡、輾過哪裡 */
	roll?: Roll
}
/** 站在 by 推第 prop 台車會怎樣。推的人自己不擋路 */
function pushCart(room: BossRoomState, prop: number, by: Vec, own?: FoeState): Roll | null {
	const blocks: Block[] = [
		...livingFoes(room).flatMap((f) => {
			const { body } = kindOf(room, f)
			return body && !f.y && f !== own ? [{ x: f.x, z: f.z, r: body, foe: f.id }] : []
		}),
		...room.props
			.filter((c, i) => c.standing && i !== prop)
			.map((c) => ({ x: c.x, z: c.z, r: propOf(c).radius })),
	]
	return rollCart(defOf(room).rails ?? [], room.props[prop], by, blocks)
}
/** 這個敵人手邊推得動的車，近的在前 */
const cartsFor = (room: BossRoomState, foe: FoeState): { prop: number; go: Roll }[] =>
	room.props
		.flatMap((c, prop) => {
			if (!c.standing || !propOf(c).rolls || edgeGap(room, foe, c) > CART_REACH) return []
			const go = pushCart(room, prop, foe, foe)
			return go ? [{ prop, go, d: dist(foe, c) }] : []
		})
		.sort((a, b) => a.d - b.d)
/** 敵人伸手搆得到多遠的車 */
const CART_REACH = 1.7
/** 車停在新的地方；停的位置有人就擠到旁邊 */
function park(room: BossRoomState, prop: number, to: Vec): void {
	room.props = room.props.map((c, i) => (i === prop ? { ...c, ...to } : c))
	for (const uid of room.seatOrder) {
		const p = room.players[uid]
		if (dist(p, to) >= propOf(room.props[prop]).radius + HERO_R) continue
		Object.assign(p, nearestSpot(defOf(room).floor, solidsOf(room), othersOf(room, uid), p))
		p.path = [{ x: p.x, z: p.z }]
		p.steps += 1
	}
}
const usesCart = (move: BossMove): boolean => !!move.effects?.some((e) => e.carts)
/** 照現在的站位重算這個敵人瞄好的那台車；搆不到或推不動了就落空 */
function recart(room: BossRoomState, foe: FoeState): Strike['rolled'] {
	const move = moveOf(room, foe)
	if (!foe.candidates || foe.cart === undefined || !usesCart(move)) return undefined
	const it = cartsFor(room, foe).find((c) => c.prop === foe.cart)
	foe.candidates = it ? move.aim({ ...sceneFor(room, foe), carts: [it.go.lane] }) : [[], []]
	if (!it) return void delete foe.cart
	return { prop: it.prop, to: it.go.to, ...(it.go.foe ? { foe: it.go.foe } : {}) }
}
/** 有人或車換了位置：預告的範圍跟著改 */
const recartAll = (room: BossRoomState): void =>
	livingFoes(room).forEach((f) => void recart(room, f))
/** 推車：沿著軌道衝出去，路上的自己人也會被撞 */
function planRoll(room: BossRoomState, uid: string, prop: number, by: Vec): TopplePlan | null {
	const go = pushCart(room, prop, by)
	if (!go) return null
	const it = room.props[prop]
	const foe = go.foe ? foeById(room, go.foe) : undefined
	const load = foe ? propOf(it).load(!!it.burn) : []
	const under = activeSeats(room).filter(
		(u) => u !== uid && inAny([go.lane], it, room.players[u], u),
	)
	const plan = foe
		? planDouse(room, load, foe)
		: { surfaces: room.surfaces, statuses: {}, heroes: {}, reactions: [], props: room.props }
	return {
		...plan,
		props: plan.props.map((c, i) => (i === prop ? { ...c, ...go.to } : c)),
		foe: foe?.id,
		prop,
		at: go.to,
		element: load.at(-1),
		roll: go,
		...(under.length
			? { crushed: Object.fromEntries(under.map((u) => [u, propOf(it).rolls])) }
			: {}),
	}
}
/** 拆掉撐木：頂板塌在原地 */
function planCavein(room: BossRoomState, prop: number, c: Cavein): TopplePlan {
	const it = room.props[prop]
	const hit = livingFoes(room)
		.filter((f) => tippedOnto(room, prop, f, it) > 0)
		.sort((a, b) => edgeGap(room, a, it) - edgeGap(room, b, it))
	const props = room.props.map((q, i) =>
		i === prop ||
		(q.standing && propOf(q).feet.length > 0 && dist(q, it) < c.near + propOf(q).radius)
			? { ...q, standing: false }
			: q,
	)
	const under = activeSeats(room).filter((u) => dist(room.players[u], it) < c.near)
	return {
		surfaces: room.surfaces,
		props,
		statuses: {},
		heroes: {},
		reactions: [],
		foe: hit[0]?.id,
		also: hit.slice(1).map((f) => f.id),
		prop,
		at: { x: it.x, z: it.z },
		crushed: Object.fromEntries(under.map((u) => [u, c.hurt])),
	}
}
/** 從 from 推倒身旁的東西會怎樣；沒有推得動的就是 null。前端拿來預覽 */
export function planTopple(
	room: BossRoomState,
	uid: string,
	from: Vec = room.players[uid],
	aim?: FoeState,
): TopplePlan | null {
	const prop = propNear(room, from)
	if (prop < 0) return null
	const it = room.props[prop]
	const { cavein, rolls } = propOf(it)
	if (cavein) return planCavein(room, prop, cavein)
	if (rolls) return planRoll(room, uid, prop, from)
	const foe = aim ?? nearestFoe(room, it)
	if (foe.y) return null
	const k = (kindOf(room, foe).foot + 1) / Math.max(0.1, dist(foe, it))
	const at = { x: foe.x + (it.x - foe.x) * k, z: foe.z + (it.z - foe.z) * k }
	const load = propOf(it).load(!!it.burn)
	const { burn: _, ...rest } = it
	const props = room.props.map((c, i) => (i === prop ? { ...rest, standing: false } : c))
	// 砸在身上，桶裡的東西就潑在他身上
	return { ...planDouse(room, load, foe), props, foe: foe.id, prop, at, element: load.at(-1) }
}
function spill(room: BossRoomState, by: string, element: Element, at: Vec, now: number): void {
	publish(room, { by, element, at }, now, planPour(room, by, element, at))
}
/** 把推算好的地面變成現況，並照反應扣血 */
function publish(
	room: BossRoomState,
	{
		by,
		at,
		...what
	}: Pick<Spill, 'by' | 'element' | 'foe' | 'mate' | 'via' | 'prop'> & {
		at: Vec
	},
	now: number,
	plan: PourPlan,
): void {
	const { reactions } = plan
	apply(room, plan)
	// 魔王這一擊同時留下好幾樣：併成一筆，前面的反應才不會漏演
	const same = !by && room.spill?.at === now && !room.spill.by ? room.spill.reactions : []
	room.spill = {
		seq: (room.spill?.seq ?? 0) + 1,
		at: now,
		by,
		...what,
		x: at.x,
		z: at.z,
		level: levelAt(defOf(room), at),
		reactions: [...same, ...reactions],
	}
	for (const e of reactions) {
		// 記下真正扣掉的量：連環爆裡已經倒下的人不再受傷
		for (const u in e.hurt) {
			e.hurt[u] = Math.min(room.players[u].hp, e.hurt[u])
			harm(room, room.players[u], e.hurt[u])
		}
		for (const id in e.foes) {
			const foe = foeById(room, id)!
			if (by && room.players[by]) deal(room, foe, by, e.foes[id])
			else hurtFoe(room, foe, e.foes[id])
		}
	}
}

/** 打到多殘：整數是第幾階段，小數是這階段的血打掉幾成。畫面拿來決定崩到哪裡 */
export function wearOf(room: BossRoomState, foe: FoeState): number {
	const { phases } = kindOf(room, foe)
	const top = phases[foe.stage].below
	const next = phases[foe.stage + 1]
	const low = next && !next.gated ? next.below : 0
	return foe.stage + clamp((top - foe.hp / foe.maxHp) / (top - low), 0, 0.999)
}

function hurtFoe(room: BossRoomState, b: FoeState, dmg: number): void {
	const up = b.hp > 0
	b.hp = Math.max(0, roundHp(b.hp - dmg))
	if (up && b.hp <= 0) dropLamp(room, b)
	if (b.echo) {
		// 一碰就散，過幾回合又從別的地方出來
		if (b.hp <= 0) b.fading = ECHO_REST
		return
	}
	const { phases } = kindOf(room, b)
	for (let next = phases[b.stage + 1]; next && !next.gated; next = phases[b.stage + 1]) {
		if (b.hp > b.maxHp * next.below) break
		b.stage += 1
	}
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

function executeMove(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now: number,
): boolean {
	const to = {
		x: Math.round(Number(input.x) * 100) / 100,
		z: Math.round(Number(input.z) * 100) / 100,
	}
	const plan = planMove(room, uid, to)
	if (!plan) return false
	const p = room.players[uid]
	const tread = planTread(room, uid, plan.path)
	p.ap -= plan.cost
	p.spare = plan.spare
	p.path = plan.path
	p.steps += 1
	p.hops += 1
	p.x = to.x
	p.z = to.z
	if (tread?.reactions.length)
		publish(room, { by: uid, element: tread.element, at: tread.at, via: 'tread' }, now, tread)
	else if (tread) apply(room, tread)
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

/** 指名的敵人；沒指名或已經倒下，就是最近的 */
function aimedAt(room: BossRoomState, input: BossSubmitInput, from: Vec): FoeState {
	const named = foeById(room, input.foe)
	return named && named.hp > 0 ? named : nearestFoe(room, from)
}

/** 守護不會疊：身邊至少要有一個人還沒被護著 */
export const guardHelps = (room: BossRoomState, uid: string): boolean =>
	activeSeats(room).some(
		(u) =>
			!hasStatus(room.players[u], 'guarded') && dist(room.players[u], room.players[uid]) <= AURA,
	)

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
	if (!card || p.ap < COST[card]) return false
	if (card === 'guard' && !guardHelps(room, uid)) return false
	const support = card === 'guard' || card === 'rally'
	const foe = aimedAt(room, input, p)
	const reachable = damageFrom(room, uid, card, p, foe)
	if (!reachable && !support) return false
	const qte = grade(input.qte)
	const damage = Math.round(reachable * BOSS_QTE_MULT[qte])
	const reached = support ? activeSeats(room).filter((u) => dist(room.players[u], p) <= AURA) : []
	const flank = damage > 0 && isFlank(room, p, foe)
	const combo = damage > 0 ? comboWith(room, uid, card, p, foe) : undefined
	p.ap -= COST[card]
	if (qte === 'perfect') p.perfects += 1
	/** 盾擋掉的那幾成，兵器上的東西也沾不過去 */
	const through = throughGuard(room, foe, p)
	const guarding = !!guardOf(room, foe) && !flank
	const shieldBroken = card === 'smash' && damage > 0 && (foe.shieldActive || guarding)
	if (shieldBroken) foe.shieldActive = false
	// 重砸在盾上：這回合剩下的時間他舉不起來，讓隊友接著打
	if (shieldBroken && guarding) addStatus(foe, 'opened', { left: 1 })
	for (const u of reached) {
		const m = room.players[u]
		// 已經被護著的人記得原本是誰給的，畫面才不會中途換樣
		if (card === 'guard') {
			const held = m.statuses.find((s) => s.id === 'guarded')
			addStatus(m, 'guarded', { by: held?.by ?? uid })
		} else {
			m.hp = Math.min(m.maxHp, m.hp + RALLY_HEAL)
			addStatus(m, 'rallied')
		}
	}
	deal(room, foe, uid, damage)
	if (combo?.spends) endStatus(foe, combo.needs)
	if (combo && foe.beats) foe.beats = Math.max(0, foe.beats - combo.unwinds)
	const strikes = STRIKES[card]
	record(room, uid, now, {
		card,
		qte,
		strikes,
		hits: qte === 'miss' ? 1 : strikes,
		damage,
		foe: foe.id,
		flank,
		shieldBroken,
		reached,
		...(combo ? { combo: combo.id } : {}),
	})
	const edge = damage > 0 ? edgeOn(p) : undefined
	if (edge?.edge) {
		if (edge.once) endStatus(p, edge.id)
		if (foe.hp > 0)
			publish(
				room,
				{
					by: uid,
					element: edge.edge,
					at: foe,
					foe: foe.id,
					via: loadoutOf(p).melee ? 'blade' : 'arrow',
				},
				now,
				planDouse(room, [edge.edge], foe, through),
			)
	}
	return true
}
function deal(room: BossRoomState, foe: FoeState, uid: string, damage: number): void {
	foe.threat[uid] = (foe.threat[uid] ?? 0) + damage
	if (damage > 0) foe.touchedBy = uid
	room.players[uid].dealt += damage
	hurtFoe(room, foe, damage)
}

/** 這種元素現在能從哪裡來；同一種有好幾個來源就用排在前面的 */
export const sourceFor = (p: BossPlayerState, element: unknown): ElementSource | undefined =>
	sourcesOf(p).find((s) => s.element === element && s.ready(p))
/** 能不能把這種元素送到那裡，用的是哪個來源 */
export function canCast(
	room: BossRoomState,
	uid: string,
	element: unknown,
	to: Target | null,
): ElementSource | null {
	if (!canAct(room, uid) || !to?.valid()) return null
	const p = room.players[uid]
	const source = sourceFor(p, element)
	return source && to.gap(p) <= source.range ? source : null
}
/** 能不能把箭尖探進身旁的火 */
export function canKindle(room: BossRoomState, uid: string): boolean {
	const p = room.players[uid]
	return canAct(room, uid) && loadoutOf(p).kindles && !p.lit && flameNear(room, p)
}
function executeKindle(room: BossRoomState, uid: string): boolean {
	if (!canKindle(room, uid)) return false
	addStatus(room.players[uid], 'kindled')
	room.players[uid].lit = true
	return true
}
/** 道具用得到的人或敵人；倒下的不算 */
function patientOf(room: BossRoomState, item: Item, id: string): BossPlayerState | FoeState | null {
	if (item.hurls) return livingFoes(room).find((f) => f.id === id) ?? null
	const who = Object.hasOwn(room.players, id) ? room.players[id] : undefined
	return who && !who.downed ? who : null
}
/** 這種道具可能用在哪些人身上 */
export const patientsFor = (room: BossRoomState, item: Item): string[] =>
	item.hurls ? livingFoes(room).map((f) => f.id) : activeSeats(room)
/** 道具用在誰身上；沒說就是自己。搆不到、用完、沒用處都回傳 null */
export function canUse(
	room: BossRoomState,
	uid: string,
	id: unknown,
	target: string = uid,
): Item | null {
	const p = room.players[uid]
	if (typeof id !== 'string' || !Object.hasOwn(ITEMS, id) || !canAct(room, uid)) return null
	const item = ITEMS[id as ItemId]
	const who = patientOf(room, item, target)
	if (!who || !p.items[item.id] || p.ap < item.cost) return null
	const mark = isHero(who) ? undefined : { set: !!phaseOf(room, who).agenda }
	if (!item.helps(who, mark)) return null
	if (!isHero(who)) return edgeGap(room, who, p) <= item.hurls ? item : null
	return who === p || (!item.own && dist(p, who) <= TOUCH) ? item : null
}
/** 在他站的地方留下一個假人 */
function leaveDecoy(room: BossRoomState, who: BossPlayerState, kind: DecoyKind): void {
	const { uid: by, hero, x, z } = who
	const level = levelAt(defOf(room), who)
	room.decoys = placed(room.decoys ?? [], { kind, by, hero, x, z, level })
}
/** 風吹過去：牠轉過身，沿路的東西跟著走 */
function fanned(room: BossRoomState, uid: string, foe: FoeState, force: number, now: number): void {
	const plan = planGust(room, uid, foe, force)
	const [first] = plan.reactions
	if (first) publish(room, { by: uid, element: 'fire', at: first, via: 'gust' }, now, plan)
	else apply(room, plan)
	for (const id in plan.turned) foeById(room, id)!.facing = plan.turned[id]
}
function executeItem(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now: number,
): boolean {
	const item = canUse(room, uid, input.item, input.target)
	if (!item) return false
	const p = room.players[uid]
	const who = patientOf(room, item, input.target ?? uid)!
	p.ap -= item.cost
	const left = p.items[item.id]! - 1
	p.items = { ...p.items, [item.id]: left }
	if (p.bag?.[item.id]) p.bag = { ...p.bag, [item.id]: Math.min(p.bag[item.id]!, left) }
	item.use(
		{
			heal: (n) => (who.hp = Math.min(who.maxHp, roundHp(who.hp + n))),
			give: (status) => addStatus(who, status),
			cure: (element) =>
				(who.statuses = who.statuses.filter((s) => STATUSES[s.id].coat !== element)),
			soothe: () => (who.statuses = soothed(who)),
			mimic: (kind) => isHero(who) && leaveDecoy(room, who, kind),
			gust: (force) => !isHero(who) && fanned(room, uid, who, force, now),
		},
		who,
	)
	record(room, uid, now, {
		card: 'item',
		item: item.id,
		...(isHero(who) ? { target: who.uid, reached: [who.uid] } : { foe: who.id }),
	})
	return true
}
function executeCast(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now: number,
): boolean {
	const to = targetOf(room, input)
	const source = canCast(room, uid, input.element, to)
	if (!to || !source) return false
	const { element, delivery } = source
	const plan = to.plan(uid, element)
	source.pay(room.players[uid])
	const struck = foeById(room, to.foe)
	if (struck) struck.touchedBy = uid
	publish(
		room,
		{ by: uid, element, at: to.at, foe: to.foe, mate: to.mate, via: delivery },
		now,
		plan,
	)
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
	const named = foeById(room, input.foe)
	const plan = planTopple(room, uid, p, named && named.hp > 0 ? named : undefined)
	if (!plan || p.ap < COST.topple) return false
	const { prop } = plan
	p.ap -= COST.topple
	const foe = foeById(room, plan.foe)
	const qte = grade(input.qte)
	const heavy = Math.round(propOf(room.props[prop]).topple * BOSS_QTE_MULT[qte])
	const shieldBroken = !!foe?.shieldActive
	const damage = foe ? heavy : 0
	for (const f of [foe, ...(plan.also ?? []).map((id) => foeById(room, id))]) {
		if (!f) continue
		f.shieldActive = false
		deal(room, f, uid, heavy)
	}
	for (const [u, dmg] of Object.entries(plan.crushed ?? {})) harm(room, room.players[u], dmg)
	const { element, at } = plan
	if (element) publish(room, { by: uid, element, at, foe: plan.foe, via: 'shove', prop }, now, plan)
	else room.props = plan.props
	if (plan.roll) {
		if (foe && foe.hp > 0) addStatus(foe, 'opened')
		park(room, prop, plan.roll.to)
	}
	record(room, uid, now, {
		card: 'topple',
		qte,
		damage,
		...(plan.foe ? { foe: plan.foe } : {}),
		shieldBroken,
		prop,
		...(plan.crushed ? { crushed: plan.crushed } : {}),
		...(plan.roll ? { rolled: plan.roll.to } : {}),
	})
	return true
}

/** 弦吊著的那塊地；斷了或沒有就是 undefined */
const deckHung = (room: BossRoomState, id: string): Rect | undefined => {
	const def = defOf(room)
	const string = intact(def.strings ?? [], room.cut ?? []).find((s) => s.id === id)
	return string && layoutOf(def, room.layout ?? '')?.decks.find((d) => d.id === string.holds)?.at
}
/** 割斷弦：上面的人先算摔下去，再換地面 */
function sever(room: BossRoomState, id: string, hit: (f: FoeState) => void) {
	const deck = deckHung(room, id)
	if (!deck) return
	const foes = livingFoes(room).filter((f) => !f.y && onFloor([deck], f))
	const heroes = activeSeats(room).filter((u) => onFloor([deck], room.players[u]))
	room.cut = [...(room.cut ?? []), id]
	reshape(room, room.layout!)
	for (const f of foes) {
		Object.assign(f, clearSpot(room, f, f))
		addStatus(f, 'opened')
		hit(f)
	}
	for (const u of heroes) {
		harm(room, room.players[u], FALL_DMG)
		room.players[u].stagger += FALL_TAX
	}
}
export const deviceView = (room: BossRoomState): DeviceView => ({
	hung(string) {
		const deck = deckHung(room, string)
		return (
			(deck && {
				foeHp: livingFoes(room)
					.filter((f) => !f.y && onFloor([deck], f))
					.reduce((n, f) => n + f.maxHp, 0),
				heroes: activeSeats(room).filter((u) => onFloor([deck], room.players[u])).length,
			}) ??
			null
		)
	},
	aimed(id) {
		const trap = trapsDue(room).find((t) => t.id === id)
		return (
			(trap && {
				foeHp: livingFoes(room).reduce((n, f) => n + Math.min(f.hp, trapOnFoe(room, trap, f)), 0),
				heroes: activeSeats(room).filter((u) => caughtBy(room, trap, room.players[u])).length,
			}) ??
			null
		)
	},
	driven(power) {
		const traps = trapsDue(room).filter((t) => t.spec.power === power)
		if (!powered(room.still, power)) return null
		const sum = (list: readonly number[]) => list.reduce((n, v) => n + v, 0)
		return {
			foeHp: sum(
				livingFoes(room).map((f) => Math.min(f.hp, sum(traps.map((t) => trapOnFoe(room, t, f))))),
			),
			heroes: activeSeats(room).filter((u) => traps.some((t) => caughtBy(room, t, room.players[u])))
				.length,
		}
	},
	aloft: livingFoes(room).some((f) => !!f.y),
	melee: activeSeats(room).filter((u) => loadoutOf(room.players[u]).melee).length,
})
/** 操作場上的機關。誰能用、打到哪由 Device 決定 */
function executeDevice(
	room: BossRoomState,
	uid: string,
	input: BossSubmitInput,
	now: number,
): boolean {
	const spec = devicesIn(room).find((d) => d.id === input.device)
	if (!spec) return false
	const device = deviceOf(spec)
	const p = room.players[uid]
	const spent = room.spent?.[device.id] ?? 0
	if (!device.canUse(p, spent) || !device.wanted(deviceView(room))) return false
	p.ap -= device.cost
	room.spent = { ...room.spent, [device.id]: spent + 1 }
	let damage = 0
	let shieldBroken = false
	let hitId: string | undefined
	let shot: Shot | undefined
	const post = { x: p.x, z: p.z }
	device.apply(
		{
			loose(id) {
				const due = trapsDue(room).filter((t) => t.id === id)
				room.loosed = [...(room.loosed ?? []), id]
				shot =
					looseAll(room, due, (foe, dmg) => {
						deal(room, foe, uid, dmg)
						damage += dmg
						hitId = foe.id
					}) ?? undefined
			},
			hurt(at, r, dmg, foot) {
				for (const foe of livingFoes(room)) {
					const reach = foot ? r + kindOf(room, foe).foot : r
					if (dist(foe, at) >= reach) continue
					if (foe.shieldActive) {
						foe.shieldActive = false
						shieldBroken = true
					}
					deal(room, foe, uid, dmg)
					damage += dmg
					hitId = foe.id
				}
				for (const u of room.seatOrder) {
					const m = room.players[u]
					if (m.downed || dist(m, at) >= r) continue
					harm(room, m, dmg)
				}
			},
			breakShield() {},
			toggle(id) {
				const runs = !powered(room.still, id)
				if (runs) wake(room, [id])
				else room.still = [...(room.still ?? []), id]
				return runs
			},
			sever(string, share) {
				sever(room, string, (foe) => {
					const dmg = Math.round(foe.maxHp * share)
					deal(room, foe, uid, dmg)
					damage += dmg
					hitId = foe.id
				})
			},
			bringDown(dmg) {
				for (const foe of livingFoes(room)) {
					if (!foe.y) continue
					bringDown(room, foe, 0)
					deal(room, foe, uid, dmg)
					damage += dmg
					hitId = foe.id
				}
			},
			spill(element, at) {
				spill(room, uid, element, at, now)
			},
			leave(kind, at) {
				const slot = room.props.findIndex((c) => c.kind === kind && !c.standing)
				if (slot >= 0) room.props[slot] = { kind, x: at.x, z: at.z, standing: true }
				else room.props.push({ kind, x: at.x, z: at.z, standing: true })
			},
			carry(to) {
				const def = defOf(room)
				Object.assign(p, nearestSpot(def.floor, solidsOf(room), othersOf(room, uid), to))
				p.path = [{ x: p.x, z: p.z }]
				p.steps += 1
			},
		},
		post,
		spent,
	)
	record(room, uid, now, {
		card: 'device',
		device: device.id,
		damage,
		foe: hitId,
		shieldBroken,
		...(shot ? { shot } : {}),
	})
	return true
}

export interface DevicePlan {
	cost: number
	/** 誰會少多少血 */
	foes: Record<string, number>
	hurt: Record<string, number>
}
/** 現在用這個機關會怎樣；用不了是 null。在一份拷貝上真的用一次，預覽與結果不會是兩套算法 */
export function planDevice(room: BossRoomState, uid: string, id: string): DevicePlan | null {
	const then = structuredClone(room)
	if (!room.players[uid] || !executeDevice(then, uid, { kind: 'device', device: id }, 0))
		return null
	const lost = (was: { hp: number }, now?: { hp: number }) => was.hp - (now?.hp ?? 0)
	const drops = <T extends { hp: number }>(
		was: [string, T][],
		now: (id: string) => T | undefined,
	) =>
		Object.fromEntries(was.map(([k, v]) => [k, lost(v, now(k))] as const).filter(([, n]) => n > 0))
	return {
		cost: room.players[uid].ap - then.players[uid].ap,
		foes: drops(
			room.foes.map((f) => [f.id, f]),
			(k) => foeById(then, k),
		),
		hurt: drops(Object.entries(room.players), (k) => then.players[k]),
	}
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
	mate.hp = Math.round(
		mate.maxHp *
			(RESCUE_RATIOS[Math.min(mate.rescued, RESCUE_RATIOS.length - 1)] + loadoutOf(p).mercy),
	)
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
	if (input.strike !== undefined && input.strike !== room.strike?.seq) return false
	const lastHit = pend.hits[pend.hits.length - 1]
	// 連擊還沒打完就回報：照單收下，但一律算全中（拒收會讓前端卡到逾時）
	const tooEarly = now - room.phaseStartedAt < lastHit - 250
	const modes = lessonOf(room)?.modes
	const inputs = (tooEarly ? [] : cleanInputs(input.inputs, lastHit)).filter(
		(x) => !modes || modes.includes(x.mode),
	)
	const bonus = slackWith(p)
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

/** 記下這位真人此刻在做什麼 */
function setPace(room: BossRoomState, uid: string, as: unknown, now: number): boolean {
	if (!room.players[uid] || room.players[uid].bot || !isPace(as)) return false
	if (room.paces[uid]?.as === as) return true
	// 換頁一定會先斷線再連上，那不算離開
	if (as === 'away' && room.paces[uid]?.as === 'load') return true
	settle(room, now)
	room.paces[uid] = { as, since: now }
	return true
}

/** 統一入口：move、attack、cast、kindle、topple、rescue、end、defend */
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
	if (input.kind === 'pace') return reply(setPace(room, uid, input.pace, now))
	// 換幕的時候大家都只能看
	if (now < (room.curtain ?? 0)) return reply(false)
	if (!canAct(room, uid)) return reply(false)
	const ok =
		input.kind === 'end' ||
		(input.kind === 'move' && executeMove(room, uid, input, now)) ||
		(input.kind === 'attack' && executeAttack(room, uid, input, now)) ||
		(input.kind === 'cast' && executeCast(room, uid, input, now)) ||
		(input.kind === 'kindle' && executeKindle(room, uid)) ||
		(input.kind === 'item' && executeItem(room, uid, input, now)) ||
		(input.kind === 'topple' && executeTopple(room, uid, input, now)) ||
		(input.kind === 'rescue' && executeRescue(room, uid, input, now)) ||
		(input.kind === 'device' && executeDevice(room, uid, input, now))
	if (!ok) return reply(false)
	settleWings(room)
	recartAll(room)
	// 點數用完也由玩家自己結束；上課與 AI 隊友沒有別的事可做，直接收
	const spent = room.players[uid].ap <= 0 && (!!room.lesson || room.players[uid].bot)
	if ((input.kind === 'end' || spent) && !room.actedUids.includes(uid)) room.actedUids.push(uid)
	syncPartyHp(room)
	if (room.lesson) {
		const step = (kind = input.kind ?? '') =>
			gradeLesson(
				room,
				lessonFacts(room, { kind, qte: grade(input.qte), rescued: kind === 'rescue' }),
			)
		let ok = step()
		if (ok === null) {
			if (!room.actedUids.includes(uid)) {
				if (lessonOf(room)?.live) pointLesson(room, uid)
				return reply(true)
			}
			// 這一課魔王會出手，就等他揮完再評
			if (scriptOf(room)) return reply(advanceIfReady(room, now) || true)
			ok = step('end')
		}
		if (!checkEnd(room, now)) startPlayerTurn(room, now, ok !== null)
	} else if (!checkEnd(room, now)) advanceIfReady(room, now)
	return reply(true)
}

/** 房間時鐘：蓄力、揮空結算與逾時保護（從容時，只有一位真人就不限制思考時間） */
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
		if (pressed(room)) return losePatience(room, now)
		const left = graceOf(room, now)
		if (left === null || left > 0) return false
		room.actedUids = activeSeats(room)
		return advanceIfReady(room, now)
	}
	if (waited >= DEFENSE_TIMEOUT_MS)
		for (const uid of Object.keys(room.pendingHits)) executeDefense(room, uid, {}, now)
	return advanceIfReady(room, now)
}
