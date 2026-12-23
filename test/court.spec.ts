// 赫蘭與石衛：站在地上的敵人會擋路、會躍過來、會轉身；畫面用的對戰座標來回換算要一致
import { describe, expect, it } from 'vitest'
import { Duel } from '../client/game/duel.js'
import { Relief } from '../client/game/relief.js'
import { dist } from '../src/rules/arena.js'
import {
	type BossRoomState,
	bossTick,
	foeById,
	joinBossRoom,
	leapOf,
	newBossRoom,
	planMove,
	startBossMatch,
	submitBossBeat,
} from '../src/rules/battle.js'
import { GUARD } from '../src/rules/bosses/court.js'

function open(): BossRoomState {
	const room = newBossRoom('court')
	joinBossRoom(room, { uid: 'a', name: 'a' })
	room.players.a.hero = 0
	startBossMatch(room, { uid: 'a', name: 'a' }, 0)
	return room
}
/** 打到指定的敵人出手為止 */
function until(room: BossRoomState, ok: (room: BossRoomState) => boolean): number {
	let now = 1000
	for (let i = 0; i < 4000 && !ok(room); i++) {
		now += 100
		room.players.a.hp = room.players.a.maxHp
		if (room.phase === 'player_turn') submitBossBeat(room, 'a', { kind: 'end' }, now)
		else bossTick(room, now)
	}
	expect(ok(room)).toBe(true)
	return now
}
const pouncing = (r: BossRoomState) => r.strike?.id === 'pounce' && r.phase === 'boss_turn'

describe('石衛', () => {
	it('擋住路：不能走進牠身體裡', () => {
		const room = open()
		const g = foeById(room, 'left')!
		room.players.a.ap = 9
		expect(planMove(room, 'a', { x: g.x, z: g.z })).toBeNull()
	})

	it('躍砸落在畫面說的那一點，不壓在人身上，也不越過他', () => {
		const room = open()
		let now = until(room, pouncing)
		const foe = foeById(room, room.strike!.foe)!
		const from = { x: foe.x, z: foe.z }
		const to = leapOf(room)!
		const me = { ...room.players.a }
		const seq = room.strike!.seq
		for (let i = 0; i < 200 && room.strike?.seq === seq; i++) bossTick(room, (now += 100))
		expect(dist(foe, to)).toBeLessThan(1e-9)
		expect(dist(foe, me)).toBeGreaterThan(GUARD.body!)
		expect(dist(foe, from)).toBeLessThan(dist(me, from) + 0.5)
	})

	it('留在原地的招式沒有落點', () => {
		const room = open()
		until(room, (r) => r.strike?.id === 'swat')
		expect(leapOf(room)).toBeNull()
	})

	it('倒下不算贏；赫蘭倒下才算', () => {
		const room = open()
		for (const id of ['left', 'right']) foeById(room, id)!.hp = 0
		until(room, (r) => r.turnNo > 2)
		expect(room.status).toBe('playing')
		foeById(room, 'king')!.hp = 1
		Object.assign(room.players.a, { x: 0, z: -1.5, ap: 9 })
		until(room, (r) => r.phase === 'player_turn')
		submitBossBeat(
			room,
			'a',
			{ kind: 'attack', card: 'steady', qte: 'perfect', foe: 'king' },
			900000,
		)
		expect(room.winner).toBe('village')
	})
})

describe('對戰座標', () => {
	const sight = { crowd: () => 0, clear: (p: { y: number }) => p.y }

	it('來回換算回到同一點，對手永遠在正前方', () => {
		for (const [home, foe] of [
			[
				{ x: -2, z: 5 },
				{ x: 1.6, z: 0 },
			],
			[
				{ x: 2.4, z: 1 },
				{ x: -1, z: 3 },
			],
			[
				{ x: 0, z: -1 },
				{ x: 0, z: 4 },
			],
		]) {
			const f = new Duel(home, foe, 1.55, sight)
			const h = f.into({ ...home, y: 0 })
			expect(h.x).toBeCloseTo(0)
			expect(h.z).toBeGreaterThan(f.into({ ...foe, y: 0 }).z)
			const p = { x: 1.3, y: 2, z: -0.4 }
			const back = f.into(f.out(p))
			for (const k of ['x', 'y', 'z'] as const) expect(back[k]).toBeCloseTo(p[k])
		}
	})

	it('一側太擠就換到另一側拍', () => {
		const home = { x: 0, z: 4 },
			foe = { x: 0, z: 0 }
		const side = (crowd: (x: number) => number) =>
			new Duel(home, foe, 1.55, { ...sight, crowd }).side
		expect(side(() => 0)).toBe(1)
		expect(side((x) => (x > 0 ? 2 : 0))).toBe(-1)
		expect(side((x) => (x < 0 ? 2 : 0))).toBe(1)
	})

	it('矮牆擋在中間時，鏡頭抬到看得過去', () => {
		const map = new Relief(-5, 5, -5, 5),
			wall = [
				[1, -1],
				[1, 1],
				[1.2, 1],
			].map(([x, z]) => ({ x, y: 1.4, z }))
		map.triangle(wall[0], wall[1], wall[2])
		const cam = { x: 3, y: 0.8, z: 0 }
		expect(map.clear(cam, [{ x: -1, y: 1.2, z: 0 }])).toBeGreaterThan(1.4)
		expect(map.clear(cam, [{ x: 4, y: 1.2, z: 0 }])).toBe(0.8)
	})
})
