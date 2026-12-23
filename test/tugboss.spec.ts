import { describe, expect, it } from 'vitest'
import {
	BOSS_COUNTER_DMG,
	BOSS_DEFENSE_TIMEOUT_MS,
	BOSS_HP,
	BOSS_PARTY_MAX_HP,
	BOSS_SLAM_PERIOD,
	bossTick,
	chooseBossHero,
	computeNextBossIntent,
	formatBossShare,
	joinBossRoom,
	leaveBossRoom,
	newBossRoom,
	resetBossToLobby,
	startBossMatch,
	submitBossBeat,
} from '../src/rules/tugboss.js'

const P1 = { uid: 'u1', name: '遠征甲' }
const P2 = { uid: 'u2', name: '遠征乙' }

/** 對準每一段按格擋／閃避 */
function defend(
	room: ReturnType<typeof newBossRoom>,
	uid: string,
	mode: 'parry' | 'dodge' | 'none',
) {
	const hits = room.pendingHits[uid].hits
	const inputs = mode === 'none' ? [] : hits.map((at) => ({ at, mode }))
	return submitBossBeat(room, uid, { kind: 'defend', inputs }, room.phaseStartedAt + 5000)
}
/** 讓霸王必定打 u1 所在的站位，且地形不干擾 */
function plainArena(room: ReturnType<typeof newBossRoom>) {
	for (const t of room.terrain) t.state = 'spent'
	room.candidates = [room.players[P1.uid].lane]
}

describe('tugboss (Expedition 33 Reactive Turn-Based)', () => {
	it('rotates boss intents: strike -> slam -> shield -> rage', () => {
		const boss = {
			hp: BOSS_HP,
			maxHp: BOSS_HP,
			nextIntent: 'strike' as const,
			shieldActive: false,
			raged: false,
			attackCount: 0,
			lastSlamAttack: 0,
		}
		expect(computeNextBossIntent(boss, 1)).toBe('strike')
		expect(computeNextBossIntent(boss, BOSS_SLAM_PERIOD)).toBe('slam')
		boss.lastSlamAttack = BOSS_SLAM_PERIOD
		expect(computeNextBossIntent(boss, BOSS_SLAM_PERIOD + 1)).toBe('shield')
		boss.hp = BOSS_HP * 0.2
		expect(computeNextBossIntent(boss, 5)).toBe('rage')
	})

	it('lets players pick any hero, even the same one, and keeps it through start, reset and rematch', () => {
		const room = newBossRoom()
		joinBossRoom(room, P1)
		joinBossRoom(room, P2)
		const heroes = () => room.seatOrder.map((u) => room.players[u].hero)
		expect(heroes()).toEqual([0, 1])
		expect(chooseBossHero(room, P1.uid, 2)).toBe(true)
		expect(chooseBossHero(room, P2.uid, 2)).toBe(true)
		for (const bad of [-1, 4, 1.5, '2', null]) {
			expect(chooseBossHero(room, P1.uid, bad)).toBe(false)
		}
		expect(chooseBossHero(room, 'stranger', 1)).toBe(false)
		startBossMatch(room, P1)
		expect(heroes()).toEqual([2, 2])
		expect(chooseBossHero(room, P1.uid, 0)).toBe(false)
		resetBossToLobby(room)
		expect(heroes()).toEqual([2, 2])
		startBossMatch(room, P1)
		expect(heroes()).toEqual([2, 2])
	})

	it('transitions player_turn -> boss_turn -> player_turn and scales QTE damage', () => {
		const rPerf = newBossRoom()
		joinBossRoom(rPerf, P1)
		startBossMatch(rPerf, P1, 1000)
		expect(rPerf.phase).toBe('player_turn')
		const a1 = submitBossBeat(
			rPerf,
			P1.uid,
			{ kind: 'attack', card: 'steady', focus: 2, qte: 'perfect' },
			1100,
		)
		expect(a1.accepted).toBe(true)
		expect(rPerf.phase).toBe('boss_turn')
		expect(rPerf.bossPattern).not.toBeNull()

		const rMiss = newBossRoom()
		joinBossRoom(rMiss, P1)
		startBossMatch(rMiss, P1, 1000)
		submitBossBeat(rMiss, P1.uid, { kind: 'attack', card: 'steady', focus: 2, qte: 'miss' }, 1100)
		expect(rPerf.lastAction!.damage).toBeGreaterThan(rMiss.lastAction!.damage)
		expect(rPerf.players[P1.uid].focus).toBeGreaterThan(rMiss.players[P1.uid].focus)
	})

	it('full-parry triggers Counterattack bonus damage, breaks shield, and grants AP', () => {
		const room = newBossRoom()
		joinBossRoom(room, P1)
		startBossMatch(room, P1, 1000)
		room.boss.shieldActive = true
		plainArena(room)
		submitBossBeat(room, P1.uid, { kind: 'attack', card: 'steady', focus: 0, qte: 'good' }, 1100)
		expect(room.phase).toBe('boss_turn')

		const hpBefore = room.boss.hp
		const d = defend(room, P1.uid, 'parry')
		expect(d.resolved).toBe(true)
		expect(room.lastDefense?.counterTriggered).toBe(true)
		expect(room.lastDefense?.counterDamage).toBe(BOSS_COUNTER_DMG)
		expect(room.boss.shieldActive).toBe(false)
		expect(room.boss.hp).toBe(hpBefore - BOSS_COUNTER_DMG)
		expect(room.partyHp).toBe(BOSS_PARTY_MAX_HP)
		expect(room.phase).toBe('player_turn')
		expect(room.turnNo).toBe(2)
	})

	it('guard halves unblocked damage and rally heals + buffs', () => {
		const room = newBossRoom()
		joinBossRoom(room, P1)
		startBossMatch(room, P1, 1000)
		plainArena(room)
		submitBossBeat(room, P1.uid, { kind: 'attack', card: 'guard', focus: 2, qte: 'good' }, 1100)
		expect(room.partyGuardTurns).toBe(1)

		const hitCount = room.bossPattern!.hitOffsetsMs.length
		const dmgPerHit = room.bossPattern!.dmgPerHit
		defend(room, P1.uid, 'none')
		const guardedDmg = room.lastDefense!.damageTaken
		expect(guardedDmg).toBe(Math.round(hitCount * dmgPerHit * 0.5 * 0.85))

		// 下回合戰吼回血 + 增傷
		room.players[P1.uid].hp = 50
		room.players[P1.uid].focus = 4
		submitBossBeat(room, P1.uid, { kind: 'attack', card: 'rally', focus: 3, qte: 'good' }, 3000)
		expect(room.lastAction?.rallied).toBe(true)
		expect(room.partyHp).toBe(65)
		expect(room.partyBuffTurns).toBe(2)
	})

	it('handles defense timeout, win, loss, and solo leave continuation', () => {
		const room = newBossRoom()
		joinBossRoom(room, P1)
		joinBossRoom(room, P2)
		startBossMatch(room, P1, 1000)
		room.boss.hp = 1
		submitBossBeat(room, P1.uid, { kind: 'attack', card: 'steady', focus: 3, qte: 'perfect' }, 1100)
		expect(room.status).toBe('finished')
		expect(room.winner).toBe('village')
		expect(formatBossShare(room)).toContain('討伐成功')

		resetBossToLobby(room)
		startBossMatch(room, P1, 3000)
		leaveBossRoom(room, P2.uid)
		expect(room.status).toBe('playing')
		room.players[P1.uid].hp = 1
		plainArena(room)
		submitBossBeat(room, P1.uid, { kind: 'attack', card: 'steady', focus: 0, qte: 'good' }, 3100)
		expect(bossTick(room, 3100 + BOSS_DEFENSE_TIMEOUT_MS)).toBe(true)
		expect(room.status).toBe('finished')
		expect(room.winner).toBe('boss')
		expect(formatBossShare(room)).toContain('討伐失敗')
	})

	it('teammate leaving after everyone else acted advances the turn instead of deadlocking', () => {
		const room = newBossRoom()
		joinBossRoom(room, P1)
		joinBossRoom(room, P2)
		startBossMatch(room, P1, 1000)
		submitBossBeat(room, P1.uid, { kind: 'attack', card: 'steady', focus: 0, qte: 'good' }, 1100)
		expect(room.phase).toBe('player_turn')
		leaveBossRoom(room, P2.uid, 1200)
		expect(room.phase).toBe('boss_turn')
		expect(room.phaseStartedAt).toBe(1200)

		const r2 = newBossRoom()
		joinBossRoom(r2, P1)
		joinBossRoom(r2, P2)
		startBossMatch(r2, P1, 1000)
		for (const p of [P1, P2])
			submitBossBeat(r2, p.uid, { kind: 'attack', card: 'steady', qte: 'good' }, 1100)
		defend(r2, P1.uid, 'dodge')
		expect(r2.phase).toBe('boss_turn')
		leaveBossRoom(r2, P2.uid, 1300)
		expect(r2.phase).toBe('player_turn')
		expect(r2.turnNo).toBe(2)
	})

	it('newcomers cannot enter a running fight, but can join once it ends', () => {
		const room = newBossRoom()
		joinBossRoom(room, P1)
		startBossMatch(room, P1, 1000)
		expect(joinBossRoom(room, P2)).toBe(false)
		expect(room.seatOrder).toEqual([P1.uid])
		expect(joinBossRoom(room, P1)).toBe(true)
		room.status = 'finished'
		expect(joinBossRoom(room, P2)).toBe(true)
	})
})
