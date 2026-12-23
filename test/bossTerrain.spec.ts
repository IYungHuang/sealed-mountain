import { describe, expect, it } from 'vitest'
import {
	activeSeats,
	BOSS_COUNTER_DMG,
	BOSS_FALL_DMG,
	BOSS_MAX_COMBO_MS,
	BOSS_MIN_GAP_MS,
	BOSS_PARTY_MAX_HP,
	BOSS_PATTERNS,
	BOSS_RUNE_MULT,
	BOSS_TOPPLE_DMG,
	type BossLane,
	type BossRoomState,
	type BossTerrainId,
	bossTick,
	canMoveTo,
	joinBossRoom,
	judgeDefense,
	leaveBossRoom,
	newBossRoom,
	publicBossView,
	startBossMatch,
	submitBossBeat,
	tempoHits,
} from '../src/rules/tugboss.js'

const P1 = { uid: 'u1', name: '甲' }
const P2 = { uid: 'u2', name: '乙' }
const P3 = { uid: 'u3', name: '丙' }

function fight(players = [P1], layout: BossTerrainId[] = ['pillar', 'bridge', 'rune']) {
	const room = newBossRoom()
	for (const p of players) joinBossRoom(room, p)
	startBossMatch(room, players[0], 1000)
	room.terrain = layout.map((id) => ({ id, state: 'intact' as const, hits: 0 }))
	room.boss.hp = room.boss.maxHp = 1000
	return room
}
const aim = (room: BossRoomState, lane: BossLane) => (room.candidates = [lane])
const act = (room: BossRoomState, uid = 'u1', extra: object = {}) =>
	submitBossBeat(room, uid, { kind: 'attack', card: 'steady', qte: 'good', ...extra }, 2000)
function defend(room: BossRoomState, uid = 'u1', mode: 'parry' | 'dodge' | 'none' = 'none') {
	const hits = room.pendingHits[uid].hits
	const inputs = mode === 'none' ? [] : hits.map((at) => ({ at, mode }))
	return submitBossBeat(room, uid, { kind: 'defend', inputs }, room.phaseStartedAt + 5000)
}

describe('boss terrain gambit', () => {
	it('only a basic attack can move, one open lane at a time', () => {
		const room = fight()
		expect(room.players.u1.lane).toBe(1)
		aim(room, 1)
		act(room, 'u1', { move: 0 })
		expect(room.players.u1.lane).toBe(0)
		expect(room.lastAction).toMatchObject({ fromLane: 1, lane: 0 })
		defend(room)
		aim(room, 1)
		act(room, 'u1', { move: 2 })
		expect(room.players.u1.lane).toBe(0)
		defend(room)
		room.players.u1.focus = 6
		act(room, 'u1', { card: 'power', move: 1 })
		expect(room.players.u1.lane).toBe(0)
		for (const bad of [NaN, -1, 3, 0.5, undefined]) expect(canMoveTo(room, 0, bad)).toBe(false)
	})

	it('left and right connect directly once the middle has collapsed', () => {
		const room = fight()
		expect(canMoveTo(room, 0, 2)).toBe(false)
		room.terrain[1].state = 'collapsed'
		expect(canMoveTo(room, 0, 2)).toBe(true)
		expect(canMoveTo(room, 0, 1)).toBe(false)
	})

	it('physical attacks cost 2 focus and fall back to a basic attack when short', () => {
		const room = fight()
		room.players.u1.focus = 3
		act(room, 'u1', { card: 'power' })
		expect(room.players.u1.focus).toBe(1)
		defend(room)
		act(room, 'u1', { card: 'power' })
		expect(room.lastAction!.roll.card).toBe('steady')
	})

	it('always telegraphs two open lanes and strikes one of them', () => {
		for (let i = 0; i < 60; i++) {
			const room = fight()
			for (let t = 0; t < 4 && room.status === 'playing'; t++) {
				room.players.u1.hp = 100
				const seen = [...room.candidates]
				if (room.stuckTurns === 0) {
					expect(seen).toHaveLength(2)
					for (const l of seen) expect(room.terrain[l].state).not.toBe('collapsed')
				}
				act(room)
				if (room.phase !== 'boss_turn') continue
				expect(seen).toContain(room.strikeLane)
				defend(room)
			}
		}
	})

	it('camping a lane raises its strike chance to at most 70%', () => {
		let hit = 0
		const n = 3000
		for (let i = 0; i < n; i++) {
			const room = fight()
			room.seed = i * 7919 + 1
			room.players.u1.stay = 9
			room.candidates = [0, 1]
			act(room)
			if (room.strikeLane === 1) hit++
		}
		expect(hit / n).toBeGreaterThan(0.66)
		expect(hit / n).toBeLessThan(0.74)
	})

	it('off-lane players take one weak aftershock without a counter', () => {
		const room = fight()
		aim(room, 0)
		act(room)
		expect(room.pendingHits.u1).toMatchObject({ aftershock: true, covered: false })
		expect(room.pendingHits.u1.hits).toHaveLength(1)
		const hp = room.boss.hp
		defend(room, 'u1', 'parry')
		expect(room.lastDefense!.counterTriggered).toBe(false)
		expect(room.boss.hp).toBe(hp)
		expect(room.players.u1.hp).toBe(BOSS_PARTY_MAX_HP)
	})

	it('pillar absorbs the first hit, shatters, and denies the counter', () => {
		const room = fight()
		room.players.u1.lane = 0
		aim(room, 0)
		act(room)
		expect(room.pendingHits.u1.covered).toBe(true)
		expect(room.pendingHits.u1.hits).toEqual(room.bossPattern!.hitOffsetsMs.slice(1))
		defend(room, 'u1', 'parry')
		expect(room.lastDefense!.counterTriggered).toBe(false)
		expect(room.terrain[0].state).toBe('spent')
		aim(room, 0)
		act(room)
		expect(room.pendingHits.u1.covered).toBe(false)
		defend(room, 'u1', 'parry')
		expect(room.lastDefense!.counterTriggered).toBe(true)
		expect(room.lastDefense!.counterDamage).toBe(BOSS_COUNTER_DMG)
	})

	it('toppling needs an intact pillar and 2 focus, then removes the cover', () => {
		const room = fight()
		const topple = () => submitBossBeat(room, 'u1', { kind: 'topple', qte: 'good' }, 2000)
		expect(topple().accepted).toBe(false)
		room.players.u1.lane = 0
		room.players.u1.focus = 1
		expect(topple().accepted).toBe(false)
		room.players.u1.focus = 2
		room.boss.shieldActive = true
		expect(topple().accepted).toBe(true)
		expect(room.lastAction).toMatchObject({ damage: BOSS_TOPPLE_DMG, shieldBroken: true })
		expect(room.terrain[0].state).toBe('spent')
		expect(room.players.u1.focus).toBe(0)
	})

	it.each([
		['with the player baited on it', 1 as BossLane],
		['with nobody on it', 0 as BossLane],
	])('slam collapses the bridge %s and the boss loses its next action', (_n, lane) => {
		const room = fight()
		room.players.u1.lane = lane
		room.boss.nextIntent = 'slam'
		aim(room, 1)
		act(room)
		defend(room, 'u1', 'parry')
		expect(room.terrain[1].state).toBe('collapsed')
		expect(room.lastDefense!.collapsed).toBe(true)
		expect(room.players.u1.lane).not.toBe(1)
		expect(room.players.u1.hp).toBe(BOSS_PARTY_MAX_HP - (lane === 1 ? BOSS_FALL_DMG : 0))
		expect(room.candidates).toEqual([])
		const turn = room.turnNo
		act(room)
		expect(room.phase).toBe('player_turn')
		expect(room.turnNo).toBe(turn + 1)
		expect(room.candidates).toEqual([0, 2])
		act(room)
		expect(room.phase).toBe('boss_turn')
	})

	it('lighter swings leave the bridge standing', () => {
		const room = fight()
		aim(room, 1)
		act(room)
		defend(room)
		expect(room.terrain[1].state).toBe('intact')
	})

	it('rune boosts physical attacks and dies after two strikes', () => {
		const run = (lane: BossLane) => {
			const room = fight()
			room.seed = 5
			room.players.u1.lane = lane
			room.players.u1.focus = 6
			act(room, 'u1', { card: 'power', focus: 4 })
			return room.lastAction!.damage
		}
		expect(run(2) / run(0)).toBeCloseTo(BOSS_RUNE_MULT, 1)
		const room = fight()
		for (let i = 0; i < 2; i++) {
			expect(room.terrain[2].state).toBe('intact')
			aim(room, 2)
			act(room)
			defend(room)
		}
		expect(room.terrain[2].state).toBe('spent')
	})

	it('downed members never block the turn, can be rescued, and a wipe ends the fight', () => {
		const room = fight([P1, P2])
		room.players.u1.lane = 1
		room.players.u2.lane = 2
		room.terrain[1].state = 'spent'
		room.players.u1.hp = 1
		aim(room, 1)
		act(room, 'u1')
		act(room, 'u2')
		defend(room, 'u1')
		defend(room, 'u2', 'parry')
		expect(room.players.u1.downed).toBe(true)
		expect(activeSeats(room)).toEqual(['u2'])
		expect(act(room, 'u1').accepted).toBe(false)
		expect(submitBossBeat(room, 'u2', { kind: 'rescue', target: 'u2' }).accepted).toBe(false)
		expect(submitBossBeat(room, 'u2', { kind: 'rescue', target: 'u1' }, 9000).accepted).toBe(true)
		expect(room.players.u1).toMatchObject({ downed: false, hp: 30 })
		expect(room.phase).toBe('boss_turn')
		room.players.u1.hp = room.players.u2.hp = 1
		for (const u of ['u1', 'u2'])
			room.pendingHits[u] = { hits: [900], dmg: 20, covered: false, aftershock: false }
		defend(room, 'u1')
		defend(room, 'u2')
		expect(room).toMatchObject({ status: 'finished', winner: 'boss', partyHp: 0 })
	})

	it('losing the last standing member ends it; losing the last undecided one advances it', () => {
		const a = fight([P1, P2])
		a.players.u1.hp = 0
		a.players.u1.downed = true
		leaveBossRoom(a, 'u2', 3000)
		expect(a).toMatchObject({ status: 'finished', winner: 'boss' })

		const b = fight([P1, P2, P3])
		b.players.u3.downed = true
		act(b, 'u1')
		expect(b.phase).toBe('player_turn')
		leaveBossRoom(b, 'u2', 3000)
		expect(b.phase).toBe('boss_turn')
	})

	it('timeouts act and defend only for standing members', () => {
		const room = fight([P1, P2])
		room.players.u2.downed = true
		expect(bossTick(room, 1000 + 25_000)).toBe(true)
		expect(room.phase).toBe('boss_turn')
		expect(bossTick(room, 1000 + 25_000 + 10_000)).toBe(true)
		expect(room.phase).toBe('player_turn')
	})

	it('public view hides the seed, and the seed is not derived from the clock', () => {
		const a = newBossRoom()
		const b = newBossRoom()
		for (const r of [a, b]) {
			joinBossRoom(r, P1)
			startBossMatch(r, P1, 123456)
		}
		expect(a.seed).not.toBe(b.seed)
		expect(JSON.stringify(publicBossView(a))).not.toContain('seed')
		expect(publicBossView(a).terrain).toEqual(a.terrain)
	})

	it('keeps combos readable in every tempo', () => {
		for (const pat of Object.values(BOSS_PATTERNS)) {
			for (const tempo of ['quick', 'even', 'late'] as const) {
				const h = tempoHits(pat.hitOffsetsMs, tempo)
				expect(h).toHaveLength(pat.hitOffsetsMs.length)
				expect(h.at(-1)).toBeLessThanOrEqual(BOSS_MAX_COMBO_MS)
				for (let i = 1; i < h.length; i++)
					expect(h[i] - h[i - 1]).toBeGreaterThanOrEqual(BOSS_MIN_GAP_MS)
			}
		}
	})
})

describe('defence judgement', () => {
	const one = (at: number, mode: 'parry' | 'dodge', bonus = 0) =>
		judgeDefense([1000], [{ at, mode }], bonus).results[0]

	it('honours the parry, dodge and guard windows', () => {
		expect(one(855, 'parry')).toBe('parry')
		expect(one(854, 'parry')).toBe('hit')
		expect(one(1145, 'parry')).toBe('parry')
		expect(one(755, 'dodge')).toBe('dodge')
		expect(one(754, 'dodge')).toBe('hit')
		expect(one(810, 'parry', 45)).toBe('parry')
		expect(one(1190, 'parry', 45)).toBe('parry')
	})

	it('mashing does not parry a combo', () => {
		const mash = Array.from({ length: 30 }, (_, i) => ({ at: i * 90, mode: 'parry' as const }))
		for (const hits of [
			[950, 1850],
			[750, 1130, 1510],
			[850, 1550, 2670],
		]) {
			const r = judgeDefense(hits, mash).results
			expect(r.filter((x) => x === 'parry').length).toBeLessThan(hits.length)
		}
	})

	it('quick combos can still be fully parried', () => {
		const hits = [750, 1130, 1510]
		const r = judgeDefense(
			hits,
			hits.map((at) => ({ at: at + 60, mode: 'parry' as const })),
		)
		expect(r.results).toEqual(['parry', 'parry', 'parry'])
	})

	it.each([
		['early report', (h: number[]) => h.map((at) => ({ at, mode: 'parry' })), 100],
		['legacy counters', () => undefined, 5000],
		['not a number', () => [{ at: NaN, mode: 'parry' }], 5000],
		['out of order', (h: number[]) => [...h].reverse().map((at) => ({ at, mode: 'parry' })), 5000],
		['unknown mode', (h: number[]) => h.map((at) => ({ at, mode: 'god' })), 5000],
		['null entries', () => [null], 5000],
		['too many', () => Array.from({ length: 500 }, (_, i) => ({ at: i, mode: 'parry' })), 5000],
	])('%s counts as all hits instead of stalling', (_n, make, delay) => {
		const room = fight([P1], ['rune', 'rune', 'rune'])
		aim(room, 1)
		act(room)
		const hits = room.pendingHits.u1.hits
		const forged = { kind: 'defend', inputs: make(hits), parries: 9, fullParry: true }
		expect(submitBossBeat(room, 'u1', forged, room.phaseStartedAt + delay).accepted).toBe(true)
		expect(room.lastDefense!.totalParries).toBe(0)
		expect(room.lastDefense!.totalHitsTaken).toBe(hits.length)
	})
})
