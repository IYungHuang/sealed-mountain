// 平衡模擬：比較固定打法與看局勢的混合打法。
// 測試用它把關；手動看全表：pnpm exec tsx test/bossBalance.ts
import {
	activeSeats,
	BOSS_LANES,
	type BossLane,
	type BossRoomState,
	type BossSubmitInput,
	canMoveTo,
	joinBossRoom,
	newBossRoom,
	startBossMatch,
	setBossBots,
	submitBossBeat,
} from '../src/rules/tugboss.js'
import {
	botAction,
	botDefense,
	readBoard,
	reachableLanes,
	rescueTarget,
	strongAttack,
} from '../src/rules/tugbossBot.js'

/** 可重現的亂數 */
function rng(seed: number) {
	let a = seed | 0
	return () => {
		a = (a + 0x6d2b79f5) | 0
		let t = Math.imul(a ^ (a >>> 15), 1 | a)
		t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
		return ((t ^ (t >>> 14)) >>> 0) / 4294967296
	}
}
type Policy = (room: BossRoomState, uid: string) => BossSubmitInput
const LANES = BOSS_LANES
const strong = strongAttack
const reach = reachableLanes
const terrainAt = (room: BossRoomState, l: BossLane) =>
	room.terrain[l].state === 'intact' ? room.terrain[l].id : null

export const POLICIES: Record<string, Policy> = {
	basicOnly: () => ({ card: 'steady' }),
	heavyOnly: strong,
	alwaysSafe: (room, uid) => {
		const safe = reach(room, uid).find((l) => !room.candidates.includes(l))
		if (safe === undefined) return { card: 'steady' }
		return safe === room.players[uid].lane ? strong(room, uid) : { card: 'steady', move: safe }
	},
	alwaysMiddle: (room, uid) => {
		const p = room.players[uid]
		if (p.lane === 1) {
			const safe = reach(room, uid).find((l) => !room.candidates.includes(l))
			return safe === undefined || safe === 1 ? strong(room, uid) : { card: 'steady', move: safe }
		}
		return { card: 'steady', move: 1 }
	},
	campPillar: (room, uid) => {
		const p = room.players[uid]
		const l = LANES.find((x) => terrainAt(room, x) === 'pillar')
		if (l === undefined || l === p.lane) return strong(room, uid)
		return { card: 'steady', move: canMoveTo(room, p.lane, l) ? l : 1 }
	},
	/** 看局勢（AI 隊友用的也是這一份） */
	mixed: readBoard,
}

export function simulate(policy: Policy, skill: number, players = 1, n = 400, bots = 0) {
	let wins = 0
	let turns = 0
	for (let g = 0; g < n; g++) {
		const rnd = rng(g * 7919 + 13)
		const room = newBossRoom()
		const uids = Array.from({ length: players }, (_, i) => `p${i}`)
		for (const uid of uids) joinBossRoom(room, { uid, name: uid })
		setBossBots(room, 'p0', bots)
		startBossMatch(room, { uid: 'p0', name: 'p0' }, 0)
		room.seed = 1 + g * 104729
		let now = 0
		for (let guard = 0; guard < 400 && room.status === 'playing'; guard++) {
			now += 10_000
			for (const uid of activeSeats(room)) {
				if (room.players[uid].bot) {
					const input = room.phase === 'player_turn' ? botAction(room, uid) : botDefense(room, uid)
					submitBossBeat(room, uid, input, now)
				} else if (room.phase === 'player_turn') {
					const down = rescueTarget(room)
					const input: BossSubmitInput = down ? { kind: 'rescue', target: down } : policy(room, uid)
					const qte = rnd() < skill * 0.6 ? 'perfect' : rnd() < 0.85 ? 'good' : 'miss'
					submitBossBeat(room, uid, { kind: 'attack', ...input, qte }, now)
				} else {
					const hits = room.pendingHits[uid]?.hits ?? []
					const inputs = hits.flatMap((at) =>
						rnd() < skill ? [{ at, mode: 'parry' as const }] : [],
					)
					submitBossBeat(room, uid, { kind: 'defend', inputs }, now)
				}
				if (room.status !== 'playing') break
			}
		}
		if (room.winner === 'village') wins++
		turns += room.turnNo
	}
	return { win: wins / n, turns: turns / n }
}

if (process.argv[1]?.endsWith('bossBalance.ts')) {
	for (const skill of [0, 0.4, 0.7]) {
		const row = [0, 1, 2, 3].map((bots) => {
			const r = simulate(POLICIES.mixed, skill, 1, 400, bots)
			return `+${bots}AI ${(r.win * 100).toFixed(0)}%/${r.turns.toFixed(1)}t`
		})
		console.log(`human parry ${skill}: ${row.join('  ')}`)
	}
	for (const players of [1, 2, 4]) {
		for (const skill of [0.4, 0.7, 0.9]) {
			const row = Object.entries(POLICIES).map(([k, p]) => {
				const r = simulate(p, skill, players)
				return `${k} ${(r.win * 100).toFixed(0)}%/${r.turns.toFixed(1)}t`
			})
			console.log(`${players}p parry ${skill}: ${row.join('  ')}`)
		}
	}
}
