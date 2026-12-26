import { describe, expect, it } from 'vitest'
import { canStand, dist, findPath, onFloor, type Vec } from '../src/rules/arena.js'
import {
	AURA,
	COST,
	RALLY_HEAL,
	activeSeats,
	ENCOUNTERS,
	type BossRoomState,
	bossTick,
	damageFrom,
	defOf,
	joinBossRoom,
	judgeDefense,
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
	leadFoe,
} from '../src/rules/battle.js'
import { readBoard, spots, tickBossRoom } from '../src/rules/battleBot.js'
import type { Encounter, FoeDef } from '../src/rules/bossdata.js'
import { GATE_FIGHT, HERLAN } from '../src/rules/bosses/herlan.js'

// 一隻完全不同的假魔王：圓心在場中、沒有石柱與特殊區域、只有兩招
const DUMMY: FoeDef = {
	id: 'dummy',
	name: '假人',
	hp: [60, 120, 180, 240],
	power: [0.85, 1, 1, 1],
	turn: 0.4,
	near: 4,
	foot: 1.5,
	reach: 7,
	phases: [{ below: 1, moves: ['poke', 'line'], reach: 0, quick: 0.34 }],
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
ENCOUNTERS.dummy = {
	id: 'dummy',
	name: '假人',
	floor: [{ x0: 4, x1: 16, z0: 11.5, z1: 18 }],
	zones: [],
	start: [
		{ x: 9, z: 13 },
		{ x: 11, z: 13 },
		{ x: 8, z: 15 },
		{ x: 12, z: 15 },
	],
	props: [],
	foes: [{ id: 'dummy', foe: DUMMY, at: { x: 10, z: 10 } }],
} satisfies Encounter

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
	const { floor } = GATE_FIGHT
	it('全程踩在地上，不會橫越懸空', () => {
		const pillars = GATE_FIGHT.props[0].spots.map((s) => ({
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
	const act = (r: BossRoomState, input: object) => submitBossBeat(r, 'p0', input, 1).accepted
	it('有點數就能再出招，中間也能走；不夠就不行', () => {
		const r = room()
		r.props = []
		put(r, 'p0', { x: 0, z: 1 })
		r.players.p0.ap = MAX_AP
		expect(act(r, { kind: 'attack', card: 'steady' })).toBe(true)
		expect(act(r, { kind: 'move', x: 0, z: 2 })).toBe(true)
		expect(act(r, { kind: 'attack', card: 'steady' })).toBe(true)
		expect(r.players.p0.ap).toBe(MAX_AP - 2 * COST.steady - 1)
		expect(act(r, { kind: 'attack', card: 'steady' })).toBe(false)
	})
	it('同樣的點數，重擊比普攻划算，但剩下的不夠再出一招', () => {
		const r = room()
		const each = (card: 'steady' | 'power') => damageFrom(r, 'p0', card) / COST[card]
		put(r, 'p0', { x: 0, z: -1 })
		expect(each('power')).toBeGreaterThan(each('steady'))
		expect(TURN_AP - COST.power).toBeLessThan(COST.steady)
		expect(TURN_AP / COST.steady).toBe(2)
	})
	it('守護不會疊：都護著了就不能再花點', () => {
		const r = room()
		r.players.p0.ap = MAX_AP
		expect(act(r, { kind: 'attack', card: 'guard' })).toBe(true)
		expect(act(r, { kind: 'attack', card: 'guard' })).toBe(false)
	})
	it('守護記得是誰給的：還護著時別人再喊不換人，範圍外的人沒有', () => {
		const r = room(3)
		put(r, 'p0', { x: 0, z: 4 })
		put(r, 'p1', { x: 1.5, z: 4 })
		put(r, 'p2', { x: 1.5, z: 4 + AURA + 1 })
		const giver = (u: string) => r.players[u].statuses.find((s) => s.id === 'guarded')?.by
		for (const u of ['p0', 'p1', 'p2']) r.players[u].ap = MAX_AP
		expect(act(r, { kind: 'attack', card: 'guard' })).toBe(true)
		expect([giver('p0'), giver('p1'), giver('p2')]).toEqual(['p0', 'p0', undefined])
		// p2 走近後由 p1 再喊一次：原本的兩個人不變，新的記 p1
		put(r, 'p2', { x: 2.5, z: 4 })
		expect(submitBossBeat(r, 'p1', { kind: 'attack', card: 'guard' } as never, 1).accepted).toBe(
			true,
		)
		expect([giver('p0'), giver('p1'), giver('p2')]).toEqual(['p0', 'p0', 'p1'])
	})
	it('戰吼補血要 3 點：一回合的點數只夠喊一次，攢滿才能喊兩次', () => {
		const r = room()
		expect(Math.floor(TURN_AP / COST.rally)).toBe(1)
		r.players.p0.ap = MAX_AP
		r.players.p0.hp = 10
		expect(act(r, { kind: 'attack', card: 'rally' })).toBe(true)
		expect(act(r, { kind: 'attack', card: 'rally' })).toBe(true)
		expect(r.players.p0.hp).toBe(10 + 2 * RALLY_HEAL)
	})
	it('沒用完的最多帶兩點', () => {
		const r = room(1, 'dummy')
		leadFoe(r).move = 'poke'
		leadFoe(r).candidates = [[{ type: 'ring', from: 0, to: 4 }], [{ type: 'ring', from: 0, to: 4 }]]
		put(r, 'p0', { x: 15, z: 17.5 })
		end(r)
		bossTick(r, 1000 + 5000)
		expect(r.turnNo).toBe(2)
		expect(r.players.p0.ap).toBe(MAX_AP)
	})
	it('點數用完還是由玩家自己結束回合', () => {
		const r = room()
		r.props = []
		put(r, 'p0', { x: 0, z: 1 })
		submitBossBeat(r, 'p0', { kind: 'attack', card: 'power' }, 1)
		submitBossBeat(r, 'p0', { kind: 'move', x: 0, z: 2 }, 2)
		expect(r.players.p0.ap).toBe(0)
		expect(r.phase).toBe('player_turn')
		end(r)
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
		expect(at(0, 1.5)).toBeCloseTo(front * 0.7)
		expect(at(0, 5)).toBe(0)
		const far = at(0, 7, 1)
		expect(at(0, -1.5, 1)).toBeCloseTo(far * 0.6)
		expect(at(-4.5, 7, 1)).toBeGreaterThan(far * 1.19)
	})
	it('站著不走傷害遞減，走開就恢復', () => {
		const r = room()
		put(r, 'p0', { x: 0, z: -1.2 })
		r.players.p0.stay = 2
		const stale = damageFrom(r, 'p0', 'steady')
		expect(damageFrom(r, 'p0', 'steady', { x: 1.6, z: -1.2 })).toBeGreaterThan(stale)
	})
})

describe('魔王回合', () => {
	it('全員都在範圍外也會推進，且等他揮完', () => {
		const r = room(2, 'dummy')
		leadFoe(r).move = 'poke'
		leadFoe(r).candidates = [[{ type: 'ring', from: 0, to: 4 }], [{ type: 'ring', from: 0, to: 4 }]]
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
		leadFoe(r).move = 'poke'
		leadFoe(r).candidates = [
			[{ type: 'ring', from: 0, to: 40 }],
			[{ type: 'ring', from: 0, to: 40 }],
		]
		end(r)
		const { hits } = r.pendingHits.p0
		const hp = leadFoe(r).hp
		const inputs = hits.map((at) => ({ at, mode: 'parry' }))
		submitBossBeat(r, 'p0', { kind: 'defend', inputs }, 1000 + 5000)
		expect(r.lastDefense!.counterTriggered).toBe(true)
		expect(leadFoe(r).hp).toBeLessThan(hp)
		expect(r.players.p0.hp).toBe(r.players.p0.maxHp)
	})
	it('實際範圍與種子在我方回合不外洩', () => {
		const view = publicBossView(room())
		expect(view.strike).toBeNull()
		expect(view.foes[0].candidates).toHaveLength(2)
		expect('seed' in view).toBe(false)
	})
	it('候選機率不超過七成', () => {
		const r = room(4)
		for (const u of r.seatOrder) r.players[u].stay = 9
		expect(oddsOfFirst(r, leadFoe(r))).toBeLessThanOrEqual(0.7)
		expect(oddsOfFirst(r, leadFoe(r))).toBeGreaterThanOrEqual(0.3)
	})
	it('同一招不會連出', () => {
		for (let seed = 1; seed < 60; seed++)
			for (let t = 1; t < 40; t++)
				expect(moveAtTurn(HERLAN, seed, t).id).not.toBe(moveAtTurn(HERLAN, seed, t + 1).id)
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
		expect(r.players.p1.hp).toBe(Math.round(r.players.p1.maxHp * 0.3))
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
		const hp = leadFoe(r).hp
		bossTick(r, PLAYER_TIMEOUT_MS)
		expect(r.phase).toBe('boss_turn')
		expect(leadFoe(r).hp).toBe(hp)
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

describe('餘波、重擊與階段', () => {
	const disc = (x: number, z: number, r = 0.1) => ({ type: 'disc' as const, x, z, r })
	/** 指定招式與落點，直接進魔王回合 */
	const strike = (r: BossRoomState, move: string, shapes = [disc(0, -1)]) => {
		leadFoe(r).move = move
		leadFoe(r).candidates = [shapes, shapes]
		for (const u of r.seatOrder) end(r, u)
	}
	it('站在範圍外仍要擋最後一段，傷害較輕，不踉蹌也不能反擊', () => {
		const r = room()
		put(r, 'p0', { x: 0, z: 7 })
		strike(r, 'slam')
		const pend = r.pendingHits.p0
		expect(pend).toMatchObject({ outside: true, covered: false })
		expect(pend.hits).toEqual(r.strike!.hits.slice(-1))
		bossTick(r, 60_000)
		expect(r.players.p0.hp).toBeLessThan(r.players.p0.maxHp)
		expect(r.lastDefense!.counterTriggered).toBe(false)
		expect(r.players.p0.ap).toBe(2 + TURN_AP)
	})
	it('躲在石柱後連餘波都擋得掉，石柱碎掉', () => {
		const s = room()
		s.props = [{ kind: 'pillar', x: 0, z: 4, standing: true }]
		put(s, 'p0', { x: 0, z: 5.2 })
		leadFoe(s).move = 'sweep'
		const ring = [{ type: 'ring' as const, from: 0, to: 5.8 }]
		leadFoe(s).candidates = [ring, ring]
		end(s)
		expect(s.pendingHits).toEqual({})
		bossTick(s, 60_000)
		expect(s.players.p0.hp).toBe(s.players.p0.maxHp)
		expect(s.props[0].standing).toBe(false)
	})
	it('重擊閃不掉，只能格擋', () => {
		for (const [mode, results] of [
			['dodge', ['dodge', 'hit']],
			['parry', ['parry', 'parry']],
		] as const)
			expect(
				judgeDefense(
					[1000, 2000],
					[1000, 2000].map((at) => ({ at, mode })),
					0,
					Infinity,
					[false, true],
				).results,
			).toEqual(results)
	})
	describe('假動作', () => {
		const at = (...list: Array<[number, 'parry' | 'dodge']>) =>
			list.map(([t, mode]) => ({ at: t, mode }))
		const judge = (hits: number[], inputs: ReturnType<typeof at>, heavy: boolean[] = []) =>
			judgeDefense(hits, inputs, 0, Infinity, heavy, 1670).results
		it('被騙出手，下一刀格擋不了，但還閃得掉', () => {
			const [a, b] = [1050, 2410]
			expect(judge([a, b], at([a, 'parry'], [1700, 'parry'], [b, 'parry']))).toEqual([
				'parry',
				'hit',
			])
			expect(judge([a, b], at([a, 'parry'], [1700, 'parry'], [b, 'dodge']))).toEqual([
				'parry',
				'dodge',
			])
			expect(judge([a, b], at([a, 'parry'], [b, 'parry']))).toEqual(['parry', 'parry'])
		})
		it('下一刀是重擊時沒有退路', () => {
			for (const mode of ['parry', 'dodge'] as const)
				expect(judge([1050, 2410], at([1700, 'parry'], [2410, mode]), [false, true])[1]).toBe('hit')
		})
		it('只被最後一段打到的人也會被騙', () => {
			expect(judge([2410], at([1700, 'parry'], [2410, 'parry']))).toEqual(['hit'])
		})
		it('前一刀按得太晚不算被騙；亂按一定擋不到真刀', () => {
			expect(judge([1050, 2410], at([1210, 'dodge'], [2410, 'parry']))[1]).toBe('parry')
			for (let from = 0; from < 300; from += 20) {
				const mash = Array.from({ length: 10 }, (_, i) => [from + i * 300, 'parry'] as const)
				expect(judge([1050, 2410], at(...mash.map((m) => [...m] as [number, 'parry'])))[1]).toBe(
					'hit',
				)
			}
		})
	})
	it('擋下任何一段，下回合多一點', () => {
		const r = room()
		put(r, 'p0', { x: 0, z: 7 })
		strike(r, 'slam')
		const [at] = r.pendingHits.p0.hits
		submitBossBeat(r, 'p0', { kind: 'defend', inputs: [{ at, mode: 'parry' }] }, 1000 + at + 300)
		bossTick(r, 60_000)
		expect(r.players.p0.ap).toBe(MAX_AP)
	})
	it('石雨在落點立起落石，不壓人、不堵路，數量有上限', () => {
		const r = room()
		for (let n = 0; n < 5; n++) {
			put(r, 'p0', { x: 0, z: 4 })
			r.players.p0.hp = 100
			strike(r, 'rain', [disc(0, 4, 2)])
			bossTick(r, 60_000 * (n + 1))
			const rocks = r.props.filter((c) => c.kind === 'boulder' && c.standing)
			expect(rocks.length).toBeGreaterThan(0)
			expect(rocks.length).toBeLessThanOrEqual(
				GATE_FIGHT.props.find((q) => q.kind === 'boulder')!.count,
			)
			for (const c of rocks) expect(dist(c, r.players.p0)).toBeGreaterThan(1)
			expect(findPath(GATE_FIGHT.floor, r.props, r.players.p0, GATE_FIGHT.start[3])).toBeTruthy()
		}
	})
	it('落石不壓在倒地的隊友身上，救起來之後走得動', () => {
		const r = room(2)
		r.props = r.props.map((c) => ({ ...c, standing: false }))
		put(r, 'p0', { x: 0, z: 5 })
		put(r, 'p1', { x: 0, z: 3 })
		Object.assign(r.players.p1, { hp: 0, downed: true })
		strike(r, 'rain', [disc(0, 3, 1)])
		bossTick(r, 60_000)
		const rock = r.props.find((c) => c.kind === 'boulder' && c.standing)!
		expect(dist(rock, r.players.p1)).toBeGreaterThanOrEqual(1.2)
		put(r, 'p0', { x: 0, z: 4.5 })
		expect(submitBossBeat(r, 'p0', { kind: 'rescue', target: 'p1' }, 61_000).accepted).toBe(true)
		expect(findPath(GATE_FIGHT.floor, r.props, r.players.p1, { x: 0, z: -1 })).toBeTruthy()
	})
	it('血量跨過門檻就換階段，新招才會出現', () => {
		const ids = (stage: number) =>
			new Set(Array.from({ length: 20 }, (_, i) => moveAtTurn(HERLAN, 7, i + 1, stage).id))
		expect(ids(0)).toEqual(new Set(HERLAN.phases[0].moves))
		expect(ids(1)).toContain('drag')
		const r = room()
		leadFoe(r).hp = Math.ceil(leadFoe(r).maxHp * 0.65) + 1
		put(r, 'p0', { x: 0, z: -1 })
		submitBossBeat(r, 'p0', { kind: 'attack', card: 'steady', qte: 'perfect' }, 1000)
		expect(leadFoe(r).stage).toBe(1)
		expect(leadFoe(r).raged).toBe(false)
	})
	it('別的魔王沒寫餘波與階段，範圍外就沒事', () => {
		const r = room(1, 'dummy')
		strike(r, 'poke', [disc(5, 17)])
		expect(r.pendingHits).toEqual({})
	})
})

it('同一個人越救越虛弱，換人倒地重新算', () => {
	const r = room(3)
	const save = (uid: string) => {
		put(r, 'p0', { x: 0, z: 4 })
		put(r, uid, { x: 0, z: 3 })
		Object.assign(r.players[uid], { hp: 0, downed: true })
		r.players.p0.ap = MAX_AP
		expect(submitBossBeat(r, 'p0', { kind: 'rescue', target: uid }, 1000).accepted).toBe(true)
		put(r, uid, { x: 2, z: 7 })
		return r.players[uid].hp
	}
	expect([save('p1'), save('p1'), save('p1'), save('p1')]).toEqual([25, 16, 8, 8])
	expect(save('p2')).toBe(26)
})
