import { describe, expect, it } from 'vitest'
import {
	type BossRoomState,
	botSeats,
	chooseBossHero,
	joinBossRoom,
	leaveBossRoom,
	newBossRoom,
	resetBossToLobby,
	setBossBots,
	startBossMatch,
	submitBossBeat,
} from '../src/rules/tugboss.js'
import {
	BOT_FIRST_MS,
	BOT_GAP_MS,
	BOT_SHOW_MS,
	botAction,
	botDefense,
	stepBossBots,
	tickBossRoom,
} from '../src/rules/tugbossBot.js'
import { POLICIES, simulate } from './bossBalance.js'

const P = (n: number) => ({ uid: `u${n}`, name: `玩家${n}` })
function lobby(bots: number, humans = 1): BossRoomState {
	const room = newBossRoom()
	for (let i = 1; i <= humans; i++) joinBossRoom(room, P(i))
	setBossBots(room, 'u1', bots)
	return room
}
function playing(bots: number, humans = 1): BossRoomState {
	const room = lobby(bots, humans)
	startBossMatch(room, P(1), 0)
	return room
}

describe('AI teammates: seats', () => {
	it('sets a total of up to three and always leaves room for the humans', () => {
		const room = lobby(3)
		expect(botSeats(room)).toHaveLength(3)
		expect(new Set(room.seatOrder.map((u) => room.players[u].hero)).size).toBe(4)
		expect(setBossBots(room, 'u1', 3)).toBe(true)
		expect(botSeats(room)).toHaveLength(3)
		for (const bad of [4, -1, 1.5, '2', null]) expect(setBossBots(room, 'u1', bad)).toBe(false)
		expect(setBossBots(lobby(0, 2), 'u1', 3)).toBe(false)
		expect(setBossBots(room, 'stranger', 1)).toBe(false)
		expect(setBossBots(room, 'u1', 1)).toBe(true)
		expect(botSeats(room)).toHaveLength(1)
	})

	it('gives up a seat when a human joins a full lobby', () => {
		const room = lobby(3)
		for (let i = 2; i <= 4; i++) {
			expect(joinBossRoom(room, P(i))).toBe(true)
			expect(room.seatOrder).toHaveLength(4)
			expect(botSeats(room)).toHaveLength(4 - i)
		}
		expect(joinBossRoom(room, P(5))).toBe(false)
	})

	it('swaps heroes when a human picks the one an AI is using', () => {
		const room = lobby(3)
		const holder = botSeats(room).find((u) => room.players[u].hero === 2)!
		expect(chooseBossHero(room, 'u1', 2)).toBe(true)
		expect(room.players.u1.hero).toBe(2)
		expect(room.players[holder]).toMatchObject({ hero: 0, name: 'AI 騎士' })
	})

	it('stays through start, reset and rematch, but is locked during a match', () => {
		const room = playing(2)
		expect(botSeats(room)).toHaveLength(2)
		expect(setBossBots(room, 'u1', 0)).toBe(false)
		resetBossToLobby(room)
		expect(botSeats(room)).toHaveLength(2)
		startBossMatch(room, P(1), 0)
		expect(botSeats(room)).toHaveLength(2)
	})

	it('never plays on without a human, and never becomes host', () => {
		const room = playing(2, 2)
		leaveBossRoom(room, 'u1', 0)
		expect(room.hostUid).toBe('u2')
		expect(botSeats(room)).toHaveLength(2)
		leaveBossRoom(room, 'u2', 0)
		expect(room).toMatchObject({ seatOrder: [], players: {}, hostUid: null, status: 'lobby' })
	})
})

describe('AI teammates: turns', () => {
	it('acts one at a time, slower once every human is done', () => {
		const room = playing(3)
		expect(stepBossBots(room, BOT_FIRST_MS - 1)).toBe(false)
		expect(stepBossBots(room, BOT_FIRST_MS)).toBe(true)
		expect(room.actedUids).toHaveLength(1)
		expect(stepBossBots(room, BOT_FIRST_MS + BOT_GAP_MS - 1)).toBe(false)
		expect(stepBossBots(room, BOT_FIRST_MS + BOT_GAP_MS)).toBe(true)
		const now = BOT_FIRST_MS + BOT_GAP_MS + 100
		submitBossBeat(room, 'u1', { kind: 'attack', card: 'steady', qte: 'good' }, now)
		expect(stepBossBots(room, now + BOT_SHOW_MS - 1)).toBe(false)
		expect(stepBossBots(room, now + BOT_SHOW_MS)).toBe(true)
		expect(room.phase).toBe('boss_turn')
	})

	it('waits for a lone human as long as they like', () => {
		const room = playing(3)
		for (let now = 0; now < 120_000; now += 200) tickBossRoom(room, now)
		expect(room.phase).toBe('player_turn')
		expect(room.actedUids).not.toContain('u1')
		expect(room.actedUids).toHaveLength(3)
	})

	it('reports its defence only after its own combo, so the parries count', () => {
		const room = playing(3)
		room.phase = 'player_turn'
		for (let now = 0; room.phase === 'player_turn'; now += 200) {
			if (now === 0) submitBossBeat(room, 'u1', { kind: 'attack', card: 'steady' }, now)
			tickBossRoom(room, now)
		}
		const wanted = Object.fromEntries(
			botSeats(room).map((u) => [
				u,
				(botDefense(room, u).inputs as { mode: string }[]).filter((x) => x.mode === 'parry').length,
			]),
		)
		const start = room.phaseStartedAt
		for (let now = start; now < start + 6000; now += 200) tickBossRoom(room, now)
		for (const u of botSeats(room)) expect(room.pendingDefenses[u].parries).toBe(wanted[u])
	})

	it('rescues humans first, and leaves the pillar a human is hiding behind', () => {
		const room = playing(3)
		const [b1, b2] = botSeats(room)
		room.players[b2].downed = true
		room.players.u1.downed = true
		expect(botAction(room, b1)).toMatchObject({ kind: 'rescue', target: 'u1' })
		room.players[b2].downed = false
		room.players.u1.downed = false
		const lane = room.players[b1].lane
		room.terrain[lane] = { id: 'pillar', state: 'intact', hits: 0 }
		room.candidates = []
		expect(botAction(room, b1).kind).not.toBe('topple')
		room.players.u1.lane = lane === 0 ? 1 : 0
		expect(botAction(room, b1).kind).toBe('topple')
	})

	it('always finishes a full match on the real clock', () => {
		for (let g = 0; g < 20; g++) {
			const room = playing(3)
			room.seed = 1 + g * 7919
			let now = 0
			for (; now < 1_800_000 && room.status === 'playing'; now += 200) {
				const me = room.players.u1
				if (room.phase === 'player_turn' && !me.downed && !room.actedUids.includes('u1'))
					submitBossBeat(room, 'u1', { kind: 'attack', card: 'steady', qte: 'good' }, now)
				tickBossRoom(room, now)
			}
			expect(room.status, 'seed ' + g).toBe('finished')
		}
	})
})

describe('AI teammates: balance', () => {
	it.each([1, 2, 3])('%i AI helps beginners without carrying someone who never defends', (bots) => {
		const mixed = POLICIES.mixed
		const solo = simulate(mixed, 0.4).win
		expect(simulate(mixed, 0.4, 1, 400, bots).win).toBeGreaterThan(solo)
		expect(simulate(mixed, 0, 1, 400, bots).win).toBeLessThan(0.65)
		expect(simulate(mixed, 0.7, 1, 400, bots).win).toBeGreaterThan(0.8)
	})
})
