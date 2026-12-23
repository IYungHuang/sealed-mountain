import { describe, expect, it } from 'vitest'
import { canStand, dist, findPath, inAny, onFloor, type Vec } from '../src/rules/arena.js'
import {
	activeSeats,
	BOSSES,
	type BossRoomState,
	bossTick,
	damageFrom,
	defOf,
	joinBossRoom,
	leaveBossRoom,
	MAX_AP,
	moveAtTurn,
	newBossRoom,
	oddsOfFirst,
	planMove,
	PLAYER_TIMEOUT_MS,
	publicBossView,
	setBossBots,
	startBossMatch,
	submitBossBeat,
	TURN_AP,
	WHIFF_MS,
} from '../src/rules/battle.js'
import { readBoard, spots, tickBossRoom } from '../src/rules/battleBot.js'
import type { BossDef } from '../src/rules/bossdata.js'
import { HERLAN } from '../src/rules/bosses/herlan.js'

// 一隻完全不同的假魔王：圓心在場中、沒有石柱與特殊區域、只有兩招
const DUMMY: BossDef = {
	id: 'dummy',
	name: '假人',
	hp: [60, 120, 180, 240],
	at: { x: 10, z: 10 },
	floor: [{ x0: 4, x1: 16, z0: 11.5, z1: 18 }],
	zones: [],
	start: [
		{ x: 9, z: 13 },
		{ x: 11, z: 13 },
		{ x: 8, z: 15 },
		{ x: 12, z: 15 },
	],
	props: { kind: 'pillar', spots: [], count: 0 },
	turn: 0.4,
	near: 4,
	foot: 1.5,
	reach: 7,
	moves: [
		{
			id: 'poke',
			name: '戳',
			hitOffsetsMs: [800],
			dmg: 10,
			aim: () => [[{ type: 'ring', from: 0, to: 4 }], [{ type: 'ring', from: 4, to: 9 }]],
		},
		{
			id: 'line',
			name: '線',
			hitOffsetsMs: [800, 1600],
			dmg: 10,
			aim: () => [[{ type: 'beam', angle: 0, half: 1 }], [{ type: 'beam', angle: 0.5, half: 1 }]],
		},
	],
}
BOSSES.dummy = DUMMY

function room(n = 1, bossId = 'herlan'): BossRoomState {
	const r = newBossRoom(bossId)
	for (let i = 0; i < n; i++) joinBossRoom(r, { uid: `p${i}`, name: `p${i}` })
	startBossMatch(r, { uid: 'p0', name: 'p0' }, 0)
	return r
}
const put = (r: BossRoomState, uid: string, at: Vec) =>
	Object.assign(r.players[uid], at, { from: { ...at } })
const end = (r: BossRoomState, uid = 'p0', now = 1000) =>
	submitBossBeat(r, uid, { kind: 'end' }, now)

describe('走位', () => {
	const { floor } = HERLAN
	it('全程踩在地上，不會橫越懸空', () => {
		const pillars = HERLAN.props.spots.map((s) => ({
			kind: 'pillar' as const,
			...s,
			standing: true,
		}))
		const from = { x: -4.5, z: -1.5 }
		const goals = [...spots(room())].filter((p) => canStand(floor, pillars, [], p))
		for (const to of goals) {
			const path = findPath(floor, pillars, from, to)
			expect(path, JSON.stringify(to)).not.toBeNull()
			let at = from
			for (const p of path!) {
				for (let k = 0; k <= 1; k += 0.05)
					expect(onFloor(floor, { x: at.x + (p.x - at.x) * k, z: at.z + (p.z - at.z) * k })).toBe(
						true,
					)
				at = p
			}
		}
	})
	it('高台只能從梯子上下', () => {
		const up = findPath(floor, [], { x: -2, z: 5.6 }, { x: -4, z: 5.7 })!
		expect(up).toContainEqual({ x: -3.3, z: 7 })
		const down = findPath(floor, [], { x: -4, z: 5.7 }, { x: -2, z: 5.6 })!
		expect(down).toContainEqual({ x: -3.3, z: 7 })
	})
	it('不能停在梯子上，擋不到別人', () => {
		expect(canStand(floor, [], [], { x: -3.3, z: 7 })).toBe(false)
		expect(canStand(floor, [], [], { x: -2.6, z: 7 })).toBe(true)
		expect(canStand(floor, [], [], { x: -4, z: 7 })).toBe(true)
	})
	it('爬上高台多花一點，下來不用', () => {
		const r = room()
		r.props = []
		put(r, 'p0', { x: -2.6, z: 7 })
		expect(planMove(r, 'p0', { x: -4, z: 7 })!.cost).toBe(2)
		put(r, 'p0', { x: -4, z: 7 })
		expect(planMove(r, 'p0', { x: -2.6, z: 7 })!.cost).toBe(1)
	})
	it('走剩的距離留到下一步，分段走不吃虧', () => {
		const r = room()
		r.props = []
		put(r, 'p0', { x: 0, z: 2 })
		submitBossBeat(r, 'p0', { kind: 'move', x: 0, z: 3.2 }, 1)
		submitBossBeat(r, 'p0', { kind: 'move', x: 0, z: 4.4 }, 2)
		expect(r.players.p0.ap).toBe(TURN_AP - 1)
	})
	it('不能疊在隊友身上、走出場外或帶入壞座標', () => {
		const r = room(2)
		const mate = r.players.p1
		for (const at of [mate, { x: 50, z: 0 }, { x: NaN, z: 1 }, { x: undefined, z: 1 }])
			expect(submitBossBeat(r, 'p0', { kind: 'move', x: at.x, z: at.z }, 1).accepted).toBe(false)
		expect(r.players.p0.ap).toBe(TURN_AP)
	})
})

describe('行動點', () => {
	it('一回合只能出招一次，之後仍可走', () => {
		const r = room()
		r.props = []
		put(r, 'p0', { x: 0, z: 1 })
		expect(submitBossBeat(r, 'p0', { kind: 'attack', card: 'steady' }, 1).accepted).toBe(true)
		expect(submitBossBeat(r, 'p0', { kind: 'attack', card: 'steady' }, 2).accepted).toBe(false)
		expect(submitBossBeat(r, 'p0', { kind: 'move', x: 0, z: 2 }, 3).accepted).toBe(true)
	})
	it('沒用完的最多帶兩點', () => {
		const r = room(1, 'dummy')
		r.boss.move = 'poke'
		r.candidates = [[{ type: 'ring', from: 0, to: 4 }], [{ type: 'ring', from: 0, to: 4 }]]
		put(r, 'p0', { x: 15, z: 17.5 })
		end(r)
		bossTick(r, 1000 + 5000)
		expect(r.turnNo).toBe(2)
		expect(r.players.p0.ap).toBe(MAX_AP)
	})
	it('點數用完自動結束回合', () => {
		const r = room()
		r.props = []
		put(r, 'p0', { x: 0, z: 1 })
		submitBossBeat(r, 'p0', { kind: 'attack', card: 'power' }, 1)
		submitBossBeat(r, 'p0', { kind: 'move', x: 0, z: 2 }, 2)
		expect(r.phase).toBe('boss_turn')
	})
})

describe('傷害看位置', () => {
	it('側翼、近身與距離', () => {
		const r = room()
		const at = (x: number, z: number, hero = 0) => {
			r.players.p0.hero = hero
			put(r, 'p0', { x, z })
			return damageFrom(r, 'p0', 'steady')
		}
		const front = at(0, -1.5)
		expect(at(3.9, -1.5)).toBeCloseTo(front * 1.25)
		expect(at(0, 1.5)).toBeCloseTo(front * 0.8)
		expect(at(0, 5)).toBe(0)
		const far = at(0, 7, 1)
		expect(at(0, -1.5, 1)).toBeCloseTo(far * 0.8)
		expect(at(-4.5, 7, 1)).toBeGreaterThan(far * 1.19)
	})
	it('站著不走傷害遞減，走開就恢復', () => {
		const r = room()
		put(r, 'p0', { x: 0, z: 0 })
		r.players.p0.stay = 2
		const stale = damageFrom(r, 'p0', 'steady')
		expect(damageFrom(r, 'p0', 'steady', { x: 1.6, z: 0 })).toBeGreaterThan(stale)
	})
})

describe('魔王回合', () => {
	it('全員都在範圍外也會推進，且等他揮完', () => {
		const r = room(2, 'dummy')
		r.boss.move = 'poke'
		r.candidates = [[{ type: 'ring', from: 0, to: 4 }], [{ type: 'ring', from: 0, to: 4 }]]
		put(r, 'p0', { x: 15, z: 17.5 })
		put(r, 'p1', { x: 13.5, z: 17.5 })
		end(r, 'p0')
		end(r, 'p1')
		expect(r.phase).toBe('boss_turn')
		expect(Object.keys(r.pendingHits)).toEqual([])
		const last = r.strike!.hits.at(-1)!
		expect(bossTick(r, 1000 + last)).toBe(false)
		expect(bossTick(r, 1000 + last + WHIFF_MS)).toBe(true)
		expect(r.phase).toBe('player_turn')
		expect(r.partyHp).toBe(r.partyMaxHp)
	})
	it('範圍內全擋觸發反擊', () => {
		const r = room(1, 'dummy')
		r.boss.move = 'poke'
		r.candidates = [[{ type: 'ring', from: 0, to: 40 }], [{ type: 'ring', from: 0, to: 40 }]]
		end(r)
		const { hits } = r.pendingHits.p0
		const hp = r.boss.hp
		const inputs = hits.map((at) => ({ at, mode: 'parry' }))
		submitBossBeat(r, 'p0', { kind: 'defend', inputs }, 1000 + 5000)
		expect(r.lastDefense!.counterTriggered).toBe(true)
		expect(r.boss.hp).toBeLessThan(hp)
		expect(r.players.p0.hp).toBe(100)
	})
	it('實際範圍與種子在我方回合不外洩', () => {
		const view = publicBossView(room())
		expect(view.strike).toBeNull()
		expect(view.candidates).toHaveLength(2)
		expect('seed' in view).toBe(false)
	})
	it('候選機率不超過七成', () => {
		const r = room(4)
		for (const u of r.seatOrder) r.players[u].stay = 9
		expect(oddsOfFirst(r)).toBeLessThanOrEqual(0.7)
		expect(oddsOfFirst(r)).toBeGreaterThanOrEqual(0.3)
	})
	it('同一招不會連出', () => {
		for (let seed = 1; seed < 60; seed++)
			for (let t = 1; t < 40; t++)
				expect(moveAtTurn(HERLAN, seed, t).id).not.toBe(moveAtTurn(HERLAN, seed, t + 1).id)
	})
	it('每招都有躲得掉的地方：點名以外，場上總有兩個範圍都打不到的點', () => {
		const r = room(4)
		for (const m of HERLAN.moves.filter((m) => m.id !== 'drag'))
			for (const facing of [-1, 0, 1] as const) {
				const c = m.aim({
					boss: HERLAN.at,
					facing,
					heroes: r.seatOrder.map((uid) => ({
						uid,
						x: r.players[uid].x,
						z: r.players[uid].z,
						stay: 0,
					})),
					rnd: () => 0.3,
				})
				expect(spots(r).some((p) => !inAny(c.flat(), HERLAN.at, p))).toBe(true)
			}
	})
})

describe('隊伍', () => {
	it('救人要走到身旁，救起的人這回合不動', () => {
		const r = room(2)
		r.props = []
		put(r, 'p0', { x: 0, z: 2 })
		put(r, 'p1', { x: 0, z: 8 })
		Object.assign(r.players.p1, { downed: true, hp: 0 })
		const rescue = () => submitBossBeat(r, 'p0', { kind: 'rescue', target: 'p1' }, 1).accepted
		expect(rescue()).toBe(false)
		put(r, 'p0', { x: 0, z: 6.5 })
		expect(rescue()).toBe(true)
		expect(r.players.p1.hp).toBe(30)
		expect(r.actedUids).toContain('p1')
	})
	it('只剩離場者沒結束時，離場會推進', () => {
		const r = room(2)
		end(r, 'p0')
		leaveBossRoom(r, 'p1', 2000)
		expect(r.phase).toBe('boss_turn')
	})
	it('多人逾時結束回合，不會代替出招', () => {
		const r = room(2)
		const hp = r.boss.hp
		bossTick(r, PLAYER_TIMEOUT_MS)
		expect(r.phase).toBe('boss_turn')
		expect(r.boss.hp).toBe(hp)
	})
	it('單人帶三位 AI 打得完，AI 不出非法的一步', () => {
		for (const id of ['herlan', 'dummy']) {
			const r = newBossRoom(id)
			joinBossRoom(r, { uid: 'p0', name: 'p0' })
			setBossBots(r, 'p0', 3)
			startBossMatch(r, { uid: 'p0', name: 'p0' }, 0)
			let now = 0
			while (r.status === 'playing' && now < 3_600_000) {
				now += 200
				tickBossRoom(r, now)
				if (
					r.phase === 'player_turn' &&
					activeSeats(r).includes('p0') &&
					!r.actedUids.includes('p0')
				) {
					const act = readBoard(r, 'p0')
					expect(submitBossBeat(r, 'p0', act, now).accepted, JSON.stringify(act)).toBe(true)
				}
				for (const u of r.seatOrder) expect(onFloor(defOf(r).floor, r.players[u])).toBe(true)
				const at = r.seatOrder.map((u) => r.players[u])
				at.forEach((a, i) =>
					at.slice(i + 1).forEach((b) => expect(dist(a, b)).toBeGreaterThan(0.89)),
				)
			}
			expect(r.status).toBe('finished')
		}
	})
})
