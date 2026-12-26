// AI 隊友：看局勢選位、出手節奏。席位的增減在 battle.ts。
import { CHILL } from './echoes.js'
import { dist, gatesOf, landOf, moveCost, onFloor, type Rect, type Vec, walled } from './arena.js'
import {
	activeSeats,
	type BossActId,
	botSeats,
	burnAt,
	canCast,
	canKindle,
	canUse,
	flameNear,
	climbCost,
	bossTick,
	type BossPlayerState,
	type BossRoomState,
	type BossSubmitInput,
	COST,
	foeById,
	reelOf,
	counterFrom,
	type FoeState,
	hitsAt,
	hurtShareAt,
	kindOf,
	discerns,
	livingFoes,
	meritOf,
	swingingFoe,
	PARRY_AP,
	REACH_SCALE,
	comboWith,
	damageFrom,
	type DefenseInput,
	defOf,
	MAX_AP,
	moveOf,
	oddsOfFirst,
	patientsFor,
	powerOf,
	treads,
	propNear,
	planMove,
	planDouse,
	planGust,
	planTopple,
	planTread,
	planWind,
	devicesIn,
	deviceView,
	applied,
	strideOf,
	threatened,
	trapHurtAt,
	type PourPlan,
	rollBossSlot,
	submitBossBeat,
	TOUCH,
	TURN_AP,
	zoneAt,
} from './battle.js'
import { coatsOf, hasCoat } from './body.js'
import { Carrier, deviceOf } from './devices.js'
import { GROUND } from './ground.js'
import { type Nature, natureOf } from './natures.js'
import { holds } from './outline.js'
import { propOf } from './props.js'
import { glideWith, hasStatus, heftOf, soiled, type StatusId, type StatusState } from './status.js'
import { type Item, itemsOf } from './items.js'
import { heroOf, sourcesOf } from './heroes.js'
import { loadoutOf } from './loadout.js'
import { CAST_COST } from './sources.js'
import { Body, Comrade, Floor, type Target } from './targets.js'
import { type Element, type Surface } from './surfaces.js'
import { FALL_DMG, FALL_TAX } from './wind.js'

/** 每一段攻擊的格擋與閃避機率；調整後要跑 battleBalance 的混合隊伍 */
export interface BotSkill {
	parry: number
	dodge: number
	perfect: number
	/** 被假動作騙到的機率 */
	fooled: number
}
/** 和一般玩家差不多，真人才是主角；調高會變成 AI 帶真人贏 */
export const BOT_SKILL: BotSkill = { parry: 0.3, dodge: 0.1, perfect: 0.2, fooled: 0.35 }

/** 出手節奏（毫秒） */
export const BOT_FIRST_MS = 2000
/** 走動之間 */
export const BOT_STEP_MS = 900
/** 真人還在想：隊友輪流出手，不占鏡頭 */
export const BOT_GAP_MS = 1100
/** 真人都結束了：等上一段出招演完，鏡頭才不會在隊友間亂切 */
export const BOT_SHOW_MS = 2100
/** 最後一擊之後多久回報防守 */
export const BOT_DEFEND_MS = 180

/** 場上每隔多遠取一個落腳點來評估 */
const STEP = 0.8
/** from：只取他走得過去的那座平台 */
export function spots(room: BossRoomState, from?: Vec): Vec[] {
	const { floor } = defOf(room)
	const out: Vec[] = []
	const land = from ? landOf(floor, from) : floor
	for (const r of land)
		for (let x = r.x0 + 0.4; x <= r.x1 - 0.2; x += STEP)
			for (let z = r.z0 + 0.3; z <= r.z1 - 0.2; z += STEP) {
				if (r.edge && !holds(r, { x, z })) continue
				// 疊在上面的那一塊自己會列
				if (land.some((q) => q !== r && walled(q) && (q.y ?? 0) > (r.y ?? 0) && r0(q, { x, z })))
					continue
				out.push({ x, z })
			}
	return out
}

export interface Taste {
	/** 每段擋得住的把握，決定敢不敢留在範圍內搏反擊 */
	parry: number
	/** 多怕受傷：1 是一點血換一點傷害 */
	fear: number
	/** 不澆熄自己人的火，除非能救人一命 */
	keepFire?: boolean
	/** 想站哪裡的個性；模擬真人時不給 */
	nature?: Nature
}

/** 站在 at 等魔王出手，預期划不划算（反擊的期望值減掉受傷） */
function hold(room: BossRoomState, uid: string, at: Vec, t: Taste): number {
	const foes = livingFoes(room)
	if (!foes.some((f) => f.candidates)) return 0
	const p = room.players[uid]
	const def = defOf(room)
	const { melee } = loadoutOf(p)
	// 眼光放遠一回合：遠程先占高處，近戰別退到搆不著的地方
	let sum = !melee && (zoneAt(def, at)?.ranged ?? 1) > 1 ? 9 : 0
	if (melee && foes.every((f) => dist(f, at) > kindOf(room, f).reach)) sum -= 9
	const scared = (dmg: number) => dmg * t.fear * (p.hp <= dmg ? 4 : p.hp < p.maxHp * 0.45 ? 1.5 : 1)
	const burn = burnAt(room, p, at)
	if (burn) sum -= scared(burn)
	const bolts = trapHurtAt(room, p, at)
	if (bolts) sum -= scared(bolts)
	const wind = room.gust && planWind(room, uid, at)
	if (wind?.fell) sum -= scared(FALL_DMG) + FALL_TAX * 5
	for (const foe of foes) sum = brace(room, foe, uid, at, t, sum)
	return sum
}
/** 等這一個敵人出手的期望值，加在 sum 上 */
function brace(
	room: BossRoomState,
	foe: FoeState,
	uid: string,
	at: Vec,
	t: Taste,
	sum: number,
): number {
	const p = room.players[uid]
	const move = moveOf(room, foe)
	// 分得出真假的分身不必躲；分不出就都有可能是真的
	const sure = discerns(room, foe)
	if (sure && foe.echo) return sum
	const pack = room.foes.filter((f) => f.hp > 0 && !discerns(room, f)).length
	// 猜錯了也不是沒事：分身掃過身上還是會痛一下
	const odds = 1 / Math.max(1, pack)
	const real = sure ? 1 : odds + (1 - odds) * CHILL
	const pa = oddsOfFirst(room, foe)
	foe.candidates?.forEach((shapes, i) => {
		const { count: n, inside, cover } = hitsAt(room, foe, shapes, at, uid)
		// 掩護只能用一次，用掉也算一點代價
		const spent = cover && !('steam' in cover) ? 2 : 0
		const dmg =
			move.dmg * (inside ? 1 : REACH_SCALE) * hurtShareAt(room, p, at) * powerOf(room, foe)
		const loss = n * (1 - t.parry) * dmg
		// 快倒的人把倒地算得很重
		const fear = t.fear * (p.hp <= n * dmg ? 2.5 : p.hp < p.maxHp * 0.45 ? 1.5 : 1)
		const counter =
			inside && !cover
				? t.parry ** n * counterFrom(room, foe, uid, at) * (foe.shieldActive ? 1.4 : 1)
				: 0
		// 擋下任何一段就多一點行動
		const gain = counter + (1 - (1 - t.parry) ** n) * PARRY_AP * 4
		sum += (i === 0 ? pa : 1 - pa) * (gain - loss * fear - spent) * real
	})
	return sum
}

interface Blow {
	card: BossActId
	value: number
	/** 打誰；補血之類的沒有對象 */
	foe?: string
}
/** 從 at 用 ap 點能打出的最好一招 */
function bestStrike(room: BossRoomState, uid: string, at: Vec, ap: number): Blow | null {
	const p = room.players[uid]
	let best: Blow | null = null
	const offer = (card: BossActId, value: number, foe?: string) => {
		if (COST[card] <= ap && value > 0 && (!best || value > best.value)) best = { card, value, foe }
	}
	const foes = livingFoes(room)
	// 分不出真假時不能照編號挑（本尊永遠排第一），改挑最近的；值得打的程度也照機率打折
	const blurred = foes.filter((f) => !discerns(room, f))
	const guess = [...blurred].sort((a, b) => dist(a, at) - dist(b, at))
	for (const foe of [...foes.filter((f) => !blurred.includes(f) && !f.echo), ...guess]) {
		const sure = !blurred.includes(foe)
		const lost = foe.shieldActive ? 12 : 0
		const k = (sure ? 1 : 1 / blurred.length) * meritOf(room, foe)
		offer('steady', k * damageFrom(room, uid, 'steady', at, foe), foe.id)
		offer('power', k * damageFrom(room, uid, 'power', at, foe), foe.id)
		offer('smash', k * damageFrom(room, uid, 'smash', at, foe) + lost, foe.id)
	}
	const hurt = activeSeats(room)
		.map((u) => room.players[u])
		.filter((m) => dist(m, at) <= 4 || m === p)
	offer(
		'rally',
		hurt.reduce(
			(n, m) => n + Math.min(15, m.maxHp - m.hp) * 0.9 + (hasStatus(m, 'rallied') ? 0 : 9),
			0,
		),
	)
	return best
}

/** 自己人點的火，連同它燒出去的：留著燒。魔王留下的野火才可以滅 */
const ourFire = (s: Surface): boolean => s.kind === 'fire' && !!s.by

/** 換成 next 的地面，有沒有替一個「再挨一下就倒」的人擋掉攻擊 */
function saves(room: BossRoomState, next: BossRoomState): boolean {
	return livingFoes(room).some((foe) => {
		const dmg = moveOf(room, foe).dmg * powerOf(room, foe)
		return activeSeats(room).some((u) => {
			const p = room.players[u]
			return (foe.candidates ?? []).some((c) => {
				const now = hitsAt(room, foe, c, p, u)
				const one = dmg * (now.inside ? 1 : REACH_SCALE) * hurtShareAt(room, p)
				return now.count > 0 && one >= p.hp && hitsAt(next, foe, c, p, u).count < now.count
			})
		})
	})
}

/** 自己人身上沾著這些，之後會吃多少虧。這回合的火已經算在 hold 裡 */
const BURDEN: Partial<Record<StatusId, number>> = {
	frozen: 9,
	chilled: 3,
	oiled: 3,
	wet: 1,
	snared: 4,
	rattled: 3,
	daunted: 3,
}
/** 每回合都會咬人的，一回合多少 */
const GNAW: Partial<Record<StatusId, (s: StatusState) => number>> = {
	burning: () => 5,
	poisoned: (s) => 3 * (s.stack ?? 1),
}
const burden = (p: BossPlayerState): number =>
	p.statuses.reduce((n, s) => {
		const bite = GNAW[s.id]?.(s)
		return n + (bite ? bite * Math.max(0, (s.left ?? 1) - 1) : (BURDEN[s.id] ?? 0) * heftOf(s))
	}, 0)

/** 用掉一個不會補的瓶子算多少代價：夠好的時機才丟 */
const THRIFT = 6

/** 場地變成 plan 之後划不划算：傷到誰、之後會燒到誰、替誰遮住都換成分數 */
function valuer(room: BossRoomState, taste: Taste): (plan: PourPlan) => number {
	const seats = activeSeats(room)
	/** 之後的局勢：每個人站在原地等的分數，加上敵人身上的狀態 */
	const worth = (r: BossRoomState) => {
		// 油與水要有人能接下去才值得；冰只是讓他慢一點
		const next = (e: Element) =>
			seats.some((u) => {
				const p = r.players[u]
				return (
					sourcesOf(p).some((s) => s.element === e && s.left({ ...p, casts: 0 }) > 0) ||
					(e === 'fire' && loadoutOf(p).kindles)
				)
			})
		return livingFoes(r).reduce(
			(sum, foe) => {
				const under = r.surfaces.filter((s) => treads(r, foe, s))
				const coats = coatsOf(foe.statuses)
				const dose = Math.max(0, ...[...coats, ...under].map((s) => s.dose ?? 0))
				const has = (kind: string) => [...coats, ...under].some((s) => s.kind === kind)
				// 沾在身上的跟著他走，地上的他走開就沒了
				const burns = [
					...coats.map((s) => Math.min(s.left, 3) * GROUND[s.kind].worn('boss', s)),
					...under.map((s) => GROUND[s.kind].boss(s)),
				]
				return (
					sum +
					Math.max(0, ...burns) +
					(has('oil') && next('fire') ? 12 : 0) +
					(dose && next('fire') ? 5 * dose : 0) +
					(has('water') && next('ice') ? 5 : 0) +
					(has('ice') ? 3 : 0) +
					(has('wood') ? (next('fire') ? 9 : 5) : 0) +
					(hasStatus(foe, 'frozen') ? 9 * Math.min(2, seats.length) : 0)
				)
			},
			seats.reduce((n, u) => n + hold(r, u, r.players[u], taste) - burden(r.players[u]), 0),
		)
	}
	const now = worth(room)
	return (plan) => {
		let value = worth(applied(room, plan)) - now
		for (const e of plan.reactions) {
			for (const id in e.foes) value += e.foes[id]
			for (const u in e.hurt)
				value -= e.hurt[u] * taste.fear * (room.players[u].hp <= e.hurt[u] ? 6 : 1.2)
		}
		return value
	}
}

/** 站在 at 推倒身旁的東西值多少；同一個東西只算一次 */
function toppler(room: BossRoomState, uid: string, taste: Taste): (at: Vec) => number {
	const value = valuer(room, taste)
	const seen = new Map<number, number>()
	return (at) => {
		const i = propNear(room, at)
		if (i < 0) return 0
		// 車往哪裡衝要看人站在哪一邊，不能只記一次
		let v = propOf(room.props[i]).rolls ? undefined : seen.get(i)
		if (v === undefined) {
			const plan = planTopple(room, uid, at)
			const hits = plan ? (plan.foe ? 1 : 0) + (plan.also?.length ?? 0) : 0
			v = plan ? propOf(room.props[i]).topple * hits + value(plan) : 0
			for (const [u, dmg] of Object.entries(plan?.crushed ?? {}))
				v -= dmg * taste.fear * (room.players[u].hp <= dmg ? 6 : 1.2)
			seen.set(i, v)
		}
		return v
	}
}

const STRIKES_BY = ['steady', 'power', 'smash'] as const
/** 照 plan 碰過這個敵人之後，還沒行動的隊友接得上連續技，最多多打多少 */
function relayed(room: BossRoomState, uid: string, id: string, plan: PourPlan): number {
	const next = applied(room, plan)
	const foe = { ...foeById(next, id)!, touchedBy: uid }
	return Math.max(
		0,
		...activeSeats(room)
			.filter((u) => u !== uid && !room.actedUids.includes(u))
			.flatMap((u) =>
				STRIKES_BY.map((card) => {
					const mate = next.players[u]
					const combo = mate.ap >= COST[card] && comboWith(next, u, card, mate, foe)
					return combo ? damageFrom(next, u, card, mate, foe) * (1 - 1 / combo.boost) : 0
				}),
			),
	)
}
/** 用一次元素划不划算：對著每個敵人的身體，或丟在有東西可接的地上 */
function bestCast(
	room: BossRoomState,
	uid: string,
	taste: Taste,
): { value: number; act: BossSubmitInput } | null {
	const p = room.players[uid]
	const own = sourcesOf(p).filter((s) => s.ready(p))
	if (!own.length) return null
	const at: Vec[] = [
		...livingFoes(room).filter((f) => kindOf(room, f).body),
		...room.surfaces.map(({ x, z }) => ({ x, z })),
		...room.props.filter((c) => c.standing).map(({ x, z }) => ({ x, z })),
		{ x: p.x, z: p.z },
	]
	const targets: Target[] = [
		...livingFoes(room).map((f) => new Body(room, f)),
		// 身上沾了東西的自己人才值得考慮
		...activeSeats(room)
			.map((u) => room.players[u])
			.filter(soiled)
			.map((m) => new Comrade(room, m)),
		...at.map(({ x, z }) => new Floor(room, { x, z })),
	]
	const value = valuer(room, taste)
	let best: { value: number; act: BossSubmitInput } | null = null
	for (const { element, scarce } of own)
		for (const to of targets) {
			if (!canCast(room, uid, element, to)) continue
			const plan = to.plan(uid, element)
			const { surfaces, props } = plan
			if (taste.keepFire && element === 'water') {
				// 身上的火澆熄了也換不到掩護，一律留著
				const lit = to.foe && foeById(room, to.foe)
				if (lit && hasCoat(lit.statuses, 'fire')) continue
				const lost = room.surfaces.some((s) => ourFire(s) && !surfaces.some((o) => o.id === s.id))
				if (lost && !saves(room, { ...room, surfaces, props })) continue
			}
			const relay = to.foe ? relayed(room, uid, to.foe, plan) : 0
			const v = value(plan) + relay - (scarce ? THRIFT : 0)
			if (!best || v > best.value)
				best = {
					value: v,
					act: {
						kind: 'cast',
						element,
						...(to.foe ? { foe: to.foe } : to.mate ? { target: to.mate } : to.at),
					},
				}
		}
	return best
}

/** 他站的地方被幾個預告範圍蓋住；已經留了假人就不必再留 */
const beset = (room: BossRoomState, uid: string): number =>
	room.decoys?.some((d) => d.by === uid)
		? 0
		: livingFoes(room)
				.filter((f) => !f.echo)
				.flatMap((f) =>
					(f.candidates ?? []).filter((c) => threatened(f, c, room.players[uid], uid)),
				).length

/** 牠兩個預告範圍裡的人差幾個 */
const tiltOf = (room: BossRoomState, foe: FoeState): number => {
	const [a, b] = (foe.candidates ?? [[], []]).map(
		(c) => activeSeats(room).filter((u) => threatened(foe, c, room.players[u], u)).length,
	)
	return Math.abs(a - b)
}
/** 朝牠搧一陣風值多少：地上的東西吹過去，加上還沒行動的人從側背多打的 */
function draftOf(
	room: BossRoomState,
	uid: string,
	foe: FoeState,
	{ force, cost }: Item,
	taste: Taste,
): number {
	const plan = planGust(room, uid, foe, force)
	const turned = { ...foe, facing: plan.turned[foe.id] ?? foe.facing }
	const opened = activeSeats(room)
		.filter((u) => !room.actedUids.includes(u))
		.reduce((n, u) => {
			const p = room.players[u]
			if (p.ap - (u === uid ? cost : 0) < COST.steady) return n
			return n + damageFrom(room, u, 'steady', p, turned) - damageFrom(room, u, 'steady', p, foe)
		}, 0)
	return valuer(room, taste)(plan) + opened
}

/** 包裡最值得現在用的一樣，用在自己或搆得到的隊友身上 */
function bestItem(
	room: BossRoomState,
	uid: string,
	taste: Taste,
): { value: number; cost: number; act: BossSubmitInput } | null {
	const soaks = new Set(
		livingFoes(room).flatMap((f) =>
			kindOf(room, f).moves.flatMap((m) => m.effects?.flatMap((e) => e.soaks ?? []) ?? []),
		),
	)
	let best: { value: number; cost: number; act: BossSubmitInput } | null = null
	for (const item of itemsOf(room.players[uid]))
		for (const target of patientsFor(room, item)) {
			if (!canUse(room, uid, item.id, target)) continue
			const who = room.players[target]
			const foe = who ? undefined : foeById(room, target)
			// 分不出真假的，撒了多半浪費
			if (foe && !discerns(room, foe)) continue
			const allies = activeSeats(room).length
			const about = foe
				? { tilt: tiltOf(room, foe), draft: item.force ? draftOf(room, uid, foe, item, taste) : 0 }
				: { beset: beset(room, target) }
			const value = item.worth(who ?? foe!, { soaks, allies, ...about }) - THRIFT
			if (value > (best?.value ?? 0))
				best = { value, cost: item.cost, act: { kind: 'item', item: item.id, target } }
		}
	return best
}

/** 站在 at 用哪個機關最值得 */
function bestDevice(
	room: BossRoomState,
	at: Vec,
	ap: number,
): { value: number; cost: number; act: BossSubmitInput } | null {
	const view = deviceView(room)
	let best: { value: number; cost: number; act: BossSubmitInput } | null = null
	for (const spec of devicesIn(room)) {
		const it = deviceOf(spec)
		const value = it.worth(view)
		if (value <= (best?.value ?? 0) || !it.wanted(view)) continue
		if (!it.canUse({ ...at, ap }, room.spent?.[it.id] ?? 0)) continue
		best = { value, cost: it.cost, act: { kind: 'device', device: it.id } }
	}
	return best
}

/** 帶火的箭射在他身上，比普通一箭多值多少 */
function burnArrow(room: BossRoomState, uid: string, taste: Taste): number {
	if (!loadoutOf(room.players[uid]).kindles) return 0
	const value = valuer(room, taste)
	return Math.max(0, ...livingFoes(room).map((f) => value(planDouse(room, ['fire'], f))))
}

/** 有人倒地先救人，真人優先 */
export function rescueTarget(room: BossRoomState): string | undefined {
	const down = room.seatOrder.filter((u) => room.players[u].downed)
	return down.find((u) => !room.players[u].bot) ?? down[0]
}

/** 一回合最多走幾步。冰上滑行不花點數，不設上限會在兩點之間來回走個沒完 */
export const MAX_HOPS = 4

const r0 = (r: Rect, p: Vec): boolean => onFloor([r], p)
/** 估計要走多遠：只踩在其中一頭底下的每一塊高台，都得從它的梯口過 */
function byLadders(floor: readonly Rect[], a: Vec, b: Vec): number {
	const mine = floor.filter((r) => walled(r) && !r.shut && r0(r, a) && !r0(r, b))
	const yours = floor.filter((r) => walled(r) && !r.shut && r0(r, b) && !r0(r, a))
	// 從高往低下來，再從低往高上去
	const chain = [
		...mine.sort((p, q) => (q.y ?? 0) - (p.y ?? 0)),
		...yours.sort((p, q) => (p.y ?? 0) - (q.y ?? 0)),
	]
	let at = a
	let sum = 0
	for (const r of chain) {
		const next = gatesOf(r).reduce((p, q) =>
			dist(at, q) + dist(q, b) < dist(at, p) + dist(p, b) ? q : p,
		)
		sum += dist(at, next)
		at = next
	}
	return sum + dist(at, b)
}

/** 往目標走近，直到搆得到 */
function approach(room: BossRoomState, uid: string, to: Vec, keep: number): BossSubmitInput | null {
	let best: { at: Vec; d: number; cost: number } | null = null
	for (const at of spots(room, room.players[uid])) {
		const d = Math.max(TOUCH - 0.2, dist(at, to))
		if (d >= dist(room.players[uid], to) - 0.3 || (best && d > best.d)) continue
		const plan = planMove(room, uid, at)
		if (!plan || plan.cost > room.players[uid].ap - keep) continue
		if (!best || d < best.d || plan.cost < best.cost) best = { at, d, cost: plan.cost }
	}
	return best && { kind: 'move', ...best.at }
}

/** 看局勢的下一步。每做一步就重新評估，所以隊友先動了也跟得上 */
export function readBoard(
	room: BossRoomState,
	uid: string,
	taste: Taste = { parry: 0.5, fear: 1 },
): BossSubmitInput {
	const p = room.players[uid]
	const down = rescueTarget(room)
	const canWalk = p.hops < MAX_HOPS
	if (down && p.ap >= COST.rescue) {
		if (dist(p, room.players[down]) <= TOUCH) return { kind: 'rescue', target: down }
		const near = canWalk && approach(room, uid, room.players[down], COST.rescue)
		if (near) return near
	}
	// 估算點數：不繞石柱，但上下高台要算梯子與攀爬
	const def = defOf(room)
	const rough = (a: Vec, b: Vec, spare: number) => {
		const za = zoneAt(def, a)
		const zb = zoneAt(def, b)
		const len = za === zb ? dist(a, b) : byLadders(def.floor, a, b)
		// 靴油只省這回合的第一步
		const free = a === p && !p.hops ? glideWith(p) : 0
		return Math.max(0, moveCost(len, spare, strideOf(p)) - free) + climbCost(p, za, zb)
	}
	// 留下的點數最多帶 2 點到下回合，超過就浪費了
	const keep = (ap: number) => Math.min(ap, MAX_AP - TURN_AP) * 5
	const all = [{ x: p.x, z: p.z }, ...(canWalk ? spots(room, p) : [])]
	const holds = all.map(
		(at) => hold(room, uid, at, taste) + (taste.nature?.lean(room, uid, at) ?? 0),
	)
	// 出招後還能走到哪裡等
	const after = (from: Vec, ap: number, spare: number) => {
		let best = -Infinity
		for (let i = 0; i < all.length; i++) {
			const left = ap - rough(from, all[i], spare)
			if (left >= 0) best = Math.max(best, holds[i] + keep(left))
		}
		return best
	}
	let top: { score: number; act: BossSubmitInput } = {
		score: holds[0] + keep(p.ap) + 0.01,
		act: { kind: 'end' },
	}
	const consider = (score: number, act: BossSubmitInput) => {
		if (score > top.score + 0.01) top = { score, act }
	}
	const push = toppler(room, uid, taste)
	const ember = p.lit ? 0 : burnArrow(room, uid, taste)
	// 沾火不花點，還有一箭可射就先沾
	if (ember > 0 && p.ap >= COST.steady && canKindle(room, uid)) return { kind: 'kindle' }
	if (p.ap >= COST.topple && propNear(room, p) >= 0)
		consider(push(p) + after(p, p.ap - COST.topple, p.spare), {
			kind: 'topple',
		})
	const pourAt = bestCast(room, uid, taste)
	if (pourAt && pourAt.value > 0)
		consider(pourAt.value + after(p, p.ap - CAST_COST, p.spare), pourAt.act)
	const pack = bestItem(room, uid, taste)
	if (pack) consider(pack.value + after(p, p.ap - pack.cost, p.spare), pack.act)
	for (const spec of devicesIn(room)) {
		const it = deviceOf(spec)
		const spent = room.spent?.[it.id] ?? 0
		const to = it instanceof Carrier && it.canUse(p, spent) && it.ride(p, spent)
		if (to) consider(after(to, p.ap - it.cost, p.spare), { kind: 'device', device: it.id })
	}
	const gear = bestDevice(room, p, p.ap)
	if (gear) consider(gear.value + after(p, p.ap - gear.cost, p.spare), gear.act)
	const s = bestStrike(room, uid, p, p.ap)
	if (s)
		consider(s.value + after(p, p.ap - COST[s.card], p.spare), {
			kind: 'attack',
			card: s.card,
			foe: s.foe,
		})

	// 先換位再出招，或純粹換位等魔王
	const ranked = all
		.slice(1)
		.map((at, i) => {
			const ap = p.ap - rough(p, at, p.spare)
			if (ap < 0) return null
			const s = bestStrike(room, uid, at, ap)
			const wait = holds[i + 1] + keep(ap)
			const lit = s && ember && flameNear(room, at) ? ember : 0
			const strike = s ? s.value + lit + after(at, ap - COST[s.card], 0) : -Infinity
			const shove =
				ap >= COST.topple && propNear(room, at) >= 0
					? push(at) + after(at, ap - COST.topple, 0)
					: -Infinity
			const tool = bestDevice(room, at, ap)
			const pull = tool ? tool.value + after(at, ap - tool.cost, 0) : -Infinity
			return { at, score: Math.max(wait, strike, shove, pull) }
		})
		.filter((r) => r !== null && r.score > top.score)
		.sort((a, b) => b!.score - a!.score)
	/** 踩到東西時才需要，平常不算 */
	let worthOf: ReturnType<typeof valuer> | undefined
	for (const r of ranked.slice(0, 12)) {
		const plan = planMove(room, uid, r!.at)
		if (!plan || plan.cost > rough(p, r!.at, p.spare)) continue
		// 估算時只看落腳處，路上會踩到什麼在這裡才算
		const tread = planTread(room, uid, plan.path)
		const score = r!.score + (tread ? (worthOf ??= valuer(room, taste))(tread) : 0)
		if (score <= top.score + 0.01) continue
		consider(score, { kind: 'move', ...r!.at })
		break
	}
	return top.act
}

/** 可重現的亂數，席位編號與伺服器其他用途錯開 */
const botRoll = (room: BossRoomState, uid: string, slot: number): number =>
	rollBossSlot(room.seed, room.turnNo, 60 + room.seatOrder.indexOf(uid), slot)

/** 這位隊友每一段擋得住的機率 */
const parryOf = (room: BossRoomState, uid: string): number =>
	BOT_SKILL.parry + natureOf(heroOf(room.players[uid])).nerve

export function botAction(room: BossRoomState, uid: string): BossSubmitInput {
	const r = botRoll(room, uid, 0)
	const qte = r < BOT_SKILL.perfect ? 'perfect' : r < 0.9 ? 'good' : 'miss'
	const nature = natureOf(heroOf(room.players[uid]))
	const taste = { parry: parryOf(room, uid), fear: nature.fear, keepFire: true, nature }
	return { ...readBoard(room, uid, taste), qte }
}

/** 上了假動作的當：先空揮一下，下一刀改用閃的 */
export function fallFor(inputs: readonly DefenseInput[], feintAt: number): DefenseInput[] {
	const next = inputs.findIndex((x) => x.at > feintAt)
	const cut = next < 0 ? inputs.length : next
	return [
		...inputs.slice(0, cut),
		{ at: feintAt, mode: 'parry' },
		...inputs.slice(cut).map((x, i) => (i ? x : { ...x, mode: 'dodge' as const })),
	]
}

export function botDefense(room: BossRoomState, uid: string): BossSubmitInput {
	const inputs: DefenseInput[] = []
	const pend = room.pendingHits[uid]
	const parry = parryOf(room, uid)
	// 每個敵人的每一段各擲一次；第一個維持原本的號碼
	const base = (swingingFoe(room)?.slot ?? 0) * 20
	pend?.hits.forEach((at, i) => {
		const r = botRoll(room, uid, base + 1 + i)
		if (r < parry) inputs.push({ at, mode: 'parry' })
		else if (r < parry + BOT_SKILL.dodge)
			inputs.push({ at, mode: pend.heavy[i] ? 'parry' : 'dodge' })
	})
	const feintAt = room.strike?.feintAt
	const fooled = feintAt && pend && botRoll(room, uid, base + 9) < BOT_SKILL.fooled
	return { kind: 'defend', inputs: fooled ? fallFor(inputs, feintAt) : inputs }
}

/** 到時間就讓一位 AI 做一件事 */
export function stepBossBots(room: BossRoomState, now = Date.now()): boolean {
	if (room.status !== 'playing' || now < (room.curtain ?? 0)) return false
	const bot = (u: string) => room.players[u]?.bot
	if (room.phase === 'boss_turn') {
		const uid = Object.keys(room.pendingHits).find((u) => bot(u) && !room.defendedUids.includes(u))
		if (!uid) return false
		// 連擊打完才能回報，太早會被當成全中
		const last = room.pendingHits[uid].hits.at(-1) ?? 0
		if (now < room.phaseStartedAt + last + BOT_DEFEND_MS) return false
		return submitBossBeat(room, uid, botDefense(room, uid), now).accepted
	}
	const waiting = activeSeats(room).filter((u) => !room.actedUids.includes(u))
	const act = room.lastAction && room.lastAction.at >= room.phaseStartedAt ? room.lastAction : null
	const hit = room.lastDefense
	const reeling =
		hit?.counterTriggered && hit.at === room.phaseStartedAt ? foeById(room, hit.foe) : undefined
	const opened = room.phaseStartedAt + (reeling ? reelOf(room, reeling) : BOT_FIRST_MS)
	// 真人還在想就各走各的，不排隊；都走完了才一個一個來，鏡頭要跟著看
	const alone = waiting.every(bot)
	const ready = (u: string) =>
		opened + natureOf(heroOf(room.players[u])).pause <= now && (room.botAt?.[u] ?? 0) <= now
	const uid = alone
		? waiting.filter(bot).slice(0, 1).find(ready)
		: waiting.find((u) => bot(u) && ready(u))
	if (!uid) return false
	// 剛出完招、剛放完元素，都要留時間演完
	const shown = Math.max(
		act ? act.at + (alone ? BOT_SHOW_MS : BOT_GAP_MS) : 0,
		room.spill?.by ? room.spill.at + BOT_GAP_MS : 0,
	)
	if (now < shown) return false
	room.botAt = { ...room.botAt, [uid]: now + BOT_STEP_MS }
	if (submitBossBeat(room, uid, botAction(room, uid), now).accepted) return true
	// 只有一位真人時沒有逾時，被拒就一定要結束，否則回合會卡死
	return submitBossBeat(room, uid, { kind: 'end' }, now).accepted
}

/** 房間時鐘：AI 行動＋逾時保護 */
export function tickBossRoom(room: BossRoomState, now = Date.now()): boolean {
	const bots = botSeats(room).length > 0 && stepBossBots(room, now)
	return bossTick(room, now) || bots
}
