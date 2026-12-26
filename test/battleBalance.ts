// 平衡模擬：固定習慣對上看局勢。手動看全表：pnpm exec tsx test/battleBalance.ts
import { angleFrom, dist, inAny, type Vec } from '../src/rules/arena.js'
import {
	activeSeats,
	canCast,
	type BossRoomState,
	type BossSubmitInput,
	COST,
	damageFrom,
	defOf,
	joinBossRoom,
	newBossRoom,
	planMove,
	setBossBots,
	startBossMatch,
	submitBossBeat,
	WHIFF_MS,
	bossTick,
	zoneAt,
	leadFoe,
	levelAt,
	livingFoes,
} from '../src/rules/battle.js'
import type { Owned } from '../src/rules/gear.js'
import { heroOf, sourcesOf } from '../src/rules/heroes.js'
import { CAST_COST } from '../src/rules/sources.js'
import { Body } from '../src/rules/targets.js'
import {
	botAction,
	botDefense,
	fallFor,
	readBoard,
	rescueTarget,
	spots,
} from '../src/rules/battleBot.js'

function rng(seed: number) {
	let a = seed | 0
	return () => {
		a = (a + 0x6d2b79f5) | 0
		let t = Math.imul(a ^ (a >>> 15), 1 | a)
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}
type Policy = (room: BossRoomState, uid: string, skill: number) => BossSubmitInput

/** 在原地打最重的一招，打完就結束 */
function strike(room: BossRoomState, uid: string): BossSubmitInput {
	const p = room.players[uid]
	for (const card of [leadFoe(room).shieldActive ? 'smash' : 'power', 'steady'] as const)
		if (p.ap >= COST[card] && damageFrom(room, uid, card) > 0) return { kind: 'attack', card }
	return { kind: 'end' }
}
/** 先走到最符合條件的地方（要留得起點數出招），再打 */
function goThen(
	room: BossRoomState,
	uid: string,
	want: (at: Vec) => number,
	keep = COST.steady,
): BossSubmitInput {
	const p = room.players[uid]
	const now = want(p)
	const list = spots(room)
		.map((at) => ({ at, v: want(at) }))
		.filter((s) => s.v > now + 0.35)
		.sort((a, b) => b.v - a.v)
	for (const s of list) {
		const plan = planMove(room, uid, s.at)
		if (plan && p.ap - plan.cost >= keep) return { kind: 'move', ...s.at }
	}
	return strike(room, uid)
}
const canHit = (room: BossRoomState, uid: string, at: Vec) =>
	damageFrom(room, uid, 'steady', at) > 0 ? 0 : -100

export const POLICIES: Record<string, Policy> = {
	neverMove: strike,
	alwaysFar: (room, uid) =>
		goThen(room, uid, (at) => dist(leadFoe(room), at) + canHit(room, uid, at)),
	/** 一直待在搆得到人的最高處 */
	alwaysHigh: (room, uid) =>
		goThen(room, uid, (at) => levelAt(defOf(room), at) * 4 + canHit(room, uid, at) / 50),
	alwaysFront: (room, uid) => goThen(room, uid, (at) => -dist(at, { x: 0, z: -1.6 })),
	alwaysFlank: (room, uid) => {
		const foe = leadFoe(room)
		const side =
			leadFoe(room).facing > 0
				? -1
				: leadFoe(room).facing < 0
					? 1
					: room.players[uid].x < 0
						? -1
						: 1
		return goThen(room, uid, (at) => side * angleFrom(foe, at) * 3 - dist(foe, at) * 0.2)
	},
	/** 永遠走到兩個範圍都打不到的最近處再出招 */
	alwaysDodge: (room, uid) => {
		const p = room.players[uid]
		// 這回合不出手的敵人沒有預告
		const safe = (at: Vec) =>
			!livingFoes(room).some((f) => inAny(f.candidates?.flat() ?? [], f, at, uid))
		if (safe(p)) return strike(room, uid)
		return goThen(
			room,
			uid,
			(at) => (safe(at) ? 50 : 0) - dist(at, p) * 0.3 + canHit(room, uid, at),
		)
	},
	/** 不管局勢，每回合都拿手邊的元素往魔王身上丟，再打 */
	alwaysCast: (room, uid) => {
		const p = room.players[uid]
		const foe = leadFoe(room)
		const own = sourcesOf(p).filter((s) => s.ready(p))
		const element = own[room.turnNo % own.length]?.element
		if (canCast(room, uid, element, new Body(room, foe)) && p.ap >= CAST_COST + COST.steady)
			return { kind: 'cast', element, foe: foe.id }
		return strike(room, uid)
	},
	/** 走位照躲，但每回合都不看反應就丟 */
	dodgeCast: (room, uid, skill) => {
		const first = POLICIES.alwaysCast(room, uid, skill)
		return first.kind === 'cast' ? first : POLICIES.alwaysDodge(room, uid, skill)
	},
	/** 看局勢（AI 隊友用的也是這一份） */
	mixed: (room, uid, skill) => readBoard(room, uid, { parry: skill, fear: 2.2 }),
}

export function simulate(
	policy: Policy,
	skill: number,
	opt: {
		players?: number
		n?: number
		bots?: number
		heroes?: number[]
		bossId?: string
		/** 每個人照英雄 id 穿什麼 */
		gear?: Record<string, Owned[]>
		/** 每一步之後呼叫 */
		watch?: (room: BossRoomState) => void
		/** 防守只用哪一種按鍵 */
		defend?: 'parry' | 'dodge'
	} = {},
) {
	const { players = 1, n = 150, bots = 0, heroes = [0, 1, 2, 3], bossId } = opt
	let wins = 0
	let turns = 0
	let steps = 0
	const seen: Record<string, number> = {}
	let total = 0
	for (let g = 0; g < n; g++) {
		const rnd = rng(g * 7919 + 13)
		const room = newBossRoom(bossId)
		for (let i = 0; i < players; i++) joinBossRoom(room, { uid: `p${i}`, name: `p${i}` })
		for (let i = 0; i < players; i++)
			room.players[`p${i}`].hero = heroes[(i + (players === 1 ? g : 0)) % heroes.length]
		setBossBots(room, 'p0', bots)
		for (const p of Object.values(room.players)) {
			const worn = opt.gear?.[heroOf(p).id]
			if (worn) p.gear = worn
		}
		const random = globalThis.crypto.getRandomValues
		globalThis.crypto.getRandomValues = ((a: Uint32Array) => (
			(a[0] = 1 + g * 104729),
			a
		)) as typeof random
		startBossMatch(room, { uid: 'p0', name: 'p0' }, 0)
		globalThis.crypto.getRandomValues = random
		let now = 0
		for (let guard = 0; guard < 4000 && room.status === 'playing' && room.turnNo < 60; guard++) {
			now += 100
			opt.watch?.(room)
			if (room.phase === 'player_turn') {
				const uid = activeSeats(room).find((u) => !room.actedUids.includes(u))!
				const p = room.players[uid]
				const down = rescueTarget(room)
				const input = p.bot
					? botAction(room, uid)
					: down && dist(p, room.players[down]) < 1.9 && p.ap >= 2
						? { kind: 'rescue', target: down }
						: policy(room, uid, skill)
				const r = rnd()
				const qte = r < skill * 0.6 ? 'perfect' : r < 0.9 ? 'good' : 'miss'
				if (input.kind === 'move') steps++
				if (!submitBossBeat(room, uid, { qte, ...input }, now).accepted)
					submitBossBeat(room, uid, { kind: 'end' }, now)
				continue
			}
			for (const u of activeSeats(room)) {
				const p = room.players[u]
				const z = zoneAt(defOf(room), p)?.id ?? grid(p)
				seen[z] = (seen[z] ?? 0) + 1
				total++
			}
			now = room.phaseStartedAt + 4000 + WHIFF_MS
			for (const uid of Object.keys(room.pendingHits)) {
				if (room.players[uid].bot) submitBossBeat(room, uid, botDefense(room, uid), now)
				else {
					const inputs = room.pendingHits[uid].hits.flatMap((at) =>
						rnd() < skill ? [{ at, mode: opt.defend ?? ('parry' as const) }] : [],
					)
					// 越不熟練越容易被假動作騙；完全不防守的人也不會被騙
					const feintAt = room.strike?.feintAt
					const fooled = feintAt && skill > 0 && rnd() < (1 - skill) * 0.6
					const sent = fooled ? fallFor(inputs, feintAt) : inputs
					submitBossBeat(room, uid, { kind: 'defend', inputs: sent }, now)
				}
				if (room.status !== 'playing') break
			}
			bossTick(room, now)
		}
		opt.watch?.(room)
		if (room.winner === 'village') wins++
		turns += room.turnNo
	}
	const zones = Object.fromEntries(
		Object.entries(seen)
			.map(([k, v]) => [k, v / total] as const)
			.sort((a, b) => b[1] - a[1]),
	)
	return { win: wins / n, turns: turns / n, moves: steps / turns, zones }
}
/** 橋面依深淺與左右分格，看有沒有人老待在同一塊 */
const grid = (p: Vec) =>
	p.z < 0.6
		? 'front'
		: p.z > 5
			? 'back'
			: p.x < -1.1
				? 'bridgeL'
				: p.x > 1.1
					? 'bridgeR'
					: 'bridgeM'

if (process.argv[1]?.endsWith('battleBalance.ts')) {
	const players = Number(process.argv[2] ?? 1)
	for (const skill of [0.4, 0.6, 0.85]) {
		for (const [k, p] of Object.entries(POLICIES)) {
			const r = simulate(p, skill, { players, n: 80 })
			const z = Object.entries(r.zones)
				.slice(0, 4)
				.map(([a, b]) => `${a} ${(b * 100).toFixed(0)}`)
			console.log(
				`${players}p parry ${skill} ${k.padEnd(12)} win ${(r.win * 100).toFixed(0).padStart(3)}% turns ${r.turns.toFixed(1).padStart(4)} moves/turn ${r.moves.toFixed(1)}  ${z.join(', ')}`,
			)
		}
	}
}
