import './plain.js'
import { beforeEach, describe, expect, it } from 'vitest'
import {
	bossTick,
	type BossRoomState,
	burnAt,
	foresee,
	joinBossRoom,
	kindOf,
	leadFoe,
	MAX_AP,
	newBossRoom,
	planMove,
	planTread,
	startBossMatch,
	submitBossBeat,
	TURN_AP,
	WHIFF_MS,
} from '../src/rules/battle.js'
import { BLAST_HERO } from '../src/rules/reactions.js'
import type { StatusId, StatusState } from '../src/rules/status.js'
import type { Surface } from '../src/rules/surfaces.js'

const [KNIGHT, MAGE, , PALADIN] = [0, 1, 2, 3]
const T0 = 1e6
let clock = T0

/** 站在橋上，招式一律打不到人，只看元素 */
function match(heroes: number[]): BossRoomState {
	const r = newBossRoom()
	heroes.forEach((_, i) => joinBossRoom(r, { uid: `p${i}`, name: `p${i}` }))
	heroes.forEach((h, i) => (r.players[`p${i}`].hero = h))
	startBossMatch(r, { uid: 'p0', name: 'p0' }, T0)
	clock = T0
	heroes.forEach((_, i) => put(r, `p${i}`, 1.6 * i - 0.8, 6))
	r.props = r.props.map((c) => ({ ...c, standing: false }))
	leadFoe(r).candidates = [[], []]
	return r
}
const put = (r: BossRoomState, uid: string, x: number, z: number) =>
	Object.assign(r.players[uid], { x, z, from: { x, z } })
const wear = (r: BossRoomState, uid: string, ...ids: StatusId[]) =>
	(r.players[uid].statuses = ids.map((id): StatusState => ({ id, left: 2 })))
const lay = (
	kind: Surface['kind'],
	x: number,
	z: number,
	more: Partial<Surface> = {},
): Surface => ({
	id: 900 + Math.round(z * 10),
	kind,
	x,
	z,
	r: 1,
	high: false,
	left: 5,
	by: '',
	...more,
})
const ids = (r: BossRoomState, uid = 'p0') => r.players[uid].statuses.map((s) => s.id)
const walk = (r: BossRoomState, x: number, z: number, uid = 'p0') =>
	submitBossBeat(r, uid, { kind: 'move', x, z }, ++clock).accepted
/** 全員結束，等魔王揮空，回到我方回合 */
function round(r: BossRoomState) {
	leadFoe(r).candidates = [[], []]
	for (const u of r.seatOrder)
		if (!r.players[u].downed && !r.actedUids.includes(u))
			submitBossBeat(r, u, { kind: 'end' }, ++clock)
	clock += (r.strike?.hits.at(-1) ?? 0) + WHIFF_MS + 1
	bossTick(r, clock)
	expect(r.phase).toBe('player_turn')
}

let r: BossRoomState
beforeEach(() => (r = match([KNIGHT, MAGE])))

describe('走路會沾到', () => {
	it.each([
		['fire', 'burning'],
		['water', 'wet'],
		['oil', 'oiled'],
	] as const)('走過 %s：身上變成 %s，只撐過這回合', (kind, id) => {
		r.surfaces = [lay(kind, -0.8, 4)]
		expect(walk(r, -0.8, 2.4)).toBe(true)
		expect(r.players.p0.statuses).toEqual([{ id, left: 1 }])
		round(r)
		expect(ids(r)).toEqual([])
	})
	it('停在裡面會沾得比較久', () => {
		r.surfaces = [lay('oil', -0.8, 4)]
		walk(r, -0.8, 4)
		round(r)
		expect(ids(r)).toEqual(['oiled'])
	})
	it('已經沾著的不會因為再踩過一次而變短', () => {
		wear(r, 'p0', 'wet')
		r.surfaces = [lay('water', -0.8, 4)]
		walk(r, -0.8, 2.4)
		expect(r.players.p0.statuses).toEqual([{ id: 'wet', left: 2 }])
	})
	it('本來就在火裡的人離開，不會被點著', () => {
		r.surfaces = [lay('fire', -0.8, 6)]
		walk(r, -0.8, 3.5)
		expect(ids(r)).toEqual([])
	})
	it('預覽和真的走過去一樣', () => {
		wear(r, 'p0', 'oiled')
		r.surfaces = [lay('water', -0.8, 5), lay('fire', -0.8, 3)]
		const to = { x: -0.8, z: 2.8 }
		const plan = planTread(r, 'p0', planMove(r, 'p0', to)!.path)!
		const { hp } = r.players.p0
		walk(r, to.x, to.z)
		expect(r.players.p0.statuses).toEqual(plan.heroes.p0)
		const hurt = plan.reactions.reduce((n, e) => n + (e.hurt.p0 ?? 0), 0)
		expect(hp - r.players.p0.hp).toBe(hurt)
	})
	it('走在冰上不沾身；濕的人停在冰上才凍住', () => {
		r.surfaces = [lay('ice', -0.8, 4)]
		walk(r, -0.8, 4)
		expect(ids(r)).toEqual([])
		wear(r, 'p1', 'wet')
		put(r, 'p1', -0.8, 1.5)
		put(r, 'p0', 0.8, 6)
		walk(r, -0.8, 4, 'p1')
		expect(ids(r, 'p1')).toEqual(['frozen'])
	})
})

describe('身上的東西會互相反應', () => {
	it('一身油踩進火裡：爆燃，貼著他的隊友也受傷', () => {
		wear(r, 'p0', 'oiled')
		put(r, 'p1', 0.7, 4.4)
		r.surfaces = [lay('fire', -0.8, 4)]
		const before = [r.players.p0.hp, r.players.p1.hp]
		walk(r, -0.8, 3.6)
		expect(r.spill).toMatchObject({ by: 'p0', via: 'tread' })
		expect(r.players.p0.hp).toBeLessThan(before[0])
		expect(r.players.p1.hp).toBeLessThan(before[1])
		expect(r.players.p0.statuses).toEqual([{ id: 'burning', left: 3, fed: true }])
	})
	it('帶著火踩進油裡：整片油燒起來', () => {
		wear(r, 'p0', 'burning')
		r.surfaces = [lay('oil', -0.8, 4)]
		walk(r, -0.8, 3.6)
		expect(r.surfaces.map((s) => s.kind)).toEqual(['fire'])
		expect(r.players.p0.hp).toBeLessThan(r.players.p0.maxHp)
	})
	it('踩進水裡就滅火', () => {
		wear(r, 'p0', 'burning')
		r.surfaces = [lay('water', -0.8, 4)]
		walk(r, -0.8, 2.4)
		expect(ids(r)).not.toContain('burning')
	})
	it('濕的人站在火裡，水替他擋掉一次；下一次就燒到了', () => {
		wear(r, 'p0', 'wet')
		r.surfaces = [lay('fire', -0.8, 6)]
		round(r)
		expect(r.players.p0.hp).toBe(r.players.p0.maxHp)
		expect(ids(r)).toEqual([])
		round(r)
		expect(r.players.p0.hp).toBeLessThan(r.players.p0.maxHp)
	})
})

describe('敵人出手之後', () => {
	it('身上的火會燒，比站在火裡輕；走開還會再燒一次', () => {
		r.surfaces = [lay('fire', -0.8, 6)]
		const stand = burnAt(r, r.players.p0, r.players.p0)
		round(r)
		const first = r.players.p0.maxHp - r.players.p0.hp
		expect(first).toBe(stand)
		put(r, 'p0', 0, 1.5)
		r.surfaces = []
		round(r)
		const second = r.players.p0.maxHp - r.players.p0.hp - first
		expect(second).toBeGreaterThan(0)
		expect(second).toBeLessThan(first)
		round(r)
		expect(r.players.p0.maxHp - r.players.p0.hp).toBe(first + second)
	})
	it('疊了好幾塊火也只算一次，水不會先滅一塊又被另一塊點著', () => {
		wear(r, 'p0', 'wet')
		r.surfaces = [lay('fire', -0.8, 6), lay('fire', -0.6, 6.2, { fed: true })]
		round(r)
		expect(r.players.p0.hp).toBe(r.players.p0.maxHp)
	})
	it.each([
		['先算著火的人', 'p0', 'p1'],
		['先算旁邊的人', 'p1', 'p0'],
	])('有人點著腳下的油：站在同一灘油裡的人只被炸一次（%s）', (_, lit, clean) => {
		wear(r, lit, 'burning')
		r.surfaces = [lay('oil', 0, 6, { r: 2 })]
		const { hp } = r.players[clean]
		round(r)
		expect(hp - r.players[clean].hp).toBe(BLAST_HERO)
		expect(ids(r, clean)).toEqual([])
	})
	it.each([
		['burning', 'oil'],
		['oiled', 'fire'],
		['wet', 'fire'],
		[null, 'fire'],
	] as const)('身上 %s 停進 %s：游標旁的數字就是這回合真的會掉的血', (on, kind) => {
		if (on) wear(r, 'p0', on)
		put(r, 'p1', 0, -1)
		r.surfaces = [lay(kind, -0.8, 3.5)]
		const to = { x: -0.8, z: 3.4 }
		const { hp } = r.players.p0
		const told = foresee(r, 'p0', to, planMove(r, 'p0', to)!.path).hurt
		walk(r, to.x, to.z)
		round(r)
		expect(hp - r.players.p0.hp).toBe(told)
	})
	it('倒下的人身上什麼都不留', () => {
		wear(r, 'p0', 'burning')
		r.players.p0.hp = 1
		round(r)
		expect(r.players.p0.downed).toBe(true)
		expect(ids(r)).toEqual([])
	})
})

describe('凍住與變慢', () => {
	it('凍住：下回合少 2 點，仍可以格擋，之後一回合凍不住', () => {
		wear(r, 'p0', 'frozen')
		r.players.p0.statuses = [{ id: 'frozen', left: null }]
		r.players.p0.ap = 0
		r.players.p1.ap = 0
		round(r)
		expect(r.players.p0.ap).toBe(TURN_AP - 2)
		expect(r.players.p1.ap).toBe(TURN_AP)
		expect(ids(r)).toEqual(['thawed'])
		// 這時再潑水再踩冰也凍不住
		r.players.p0.statuses.push({ id: 'wet', left: 2 })
		r.surfaces = [lay('ice', -0.8, 6)]
		round(r)
		expect(ids(r)).not.toContain('frozen')
		expect(r.players.p0.ap).toBeGreaterThanOrEqual(TURN_AP - 1)
	})
	it('沾冰：同一段路花比較多點', () => {
		const cost = () => planMove(r, 'p0', { x: -0.8, z: 1.4 })!.cost
		const free = cost()
		wear(r, 'p0', 'chilled')
		expect(cost()).toBeGreaterThan(free)
	})
})

describe('丟在自己人身上', () => {
	it('聖騎士拿水袋替著火的隊友滅火', () => {
		r = match([PALADIN, KNIGHT])
		wear(r, 'p1', 'burning')
		const { accepted } = submitBossBeat(
			r,
			'p0',
			{ kind: 'cast', element: 'water', target: 'p1' },
			++clock,
		)
		expect(accepted).toBe(true)
		expect(ids(r, 'p1')).toEqual([])
		expect(r.players.p0.ap).toBe(MAX_AP - 1 - (MAX_AP - TURN_AP))
		expect(r.spill).toMatchObject({ by: 'p0', mate: 'p1', via: 'throw' })
	})
	it('也能丟在自己身上', () => {
		r = match([PALADIN])
		wear(r, 'p0', 'burning')
		submitBossBeat(r, 'p0', { kind: 'cast', element: 'water', target: 'p0' }, ++clock)
		expect(ids(r)).toEqual([])
	})
	it('不存在的人不收，也不會改丟到地上', () => {
		for (const target of ['nobody', 'constructor', '__proto__'])
			expect(
				submitBossBeat(r, 'p0', { kind: 'cast', element: 'oil', target }, ++clock).accepted,
			).toBe(false)
	})
})

describe('敵我一樣', () => {
	it('場外的巨人踩不到地，不會沾上', () => {
		const { x, z } = leadFoe(r)
		r.surfaces = [lay('water', x, z, { r: 3 })]
		round(r)
		expect(leadFoe(r).statuses).toEqual([])
	})
	it.each(['water', 'oil', 'fire'] as const)('站在 %s 裡的敵人和主角沾到同一種', (kind) => {
		r = newBossRoom('court')
		joinBossRoom(r, { uid: 'p0', name: 'p0' })
		startBossMatch(r, { uid: 'p0', name: 'p0' }, T0)
		const me = r.players.p0
		r.surfaces = [me, ...r.foes].map((h, i) => ({ ...lay(kind, h.x, h.z, { r: 2 }), id: i + 1 }))
		for (const f of r.foes) f.candidates = [[], []]
		submitBossBeat(r, 'p0', { kind: 'end' }, ++clock)
		for (let i = 0; i < 6 && r.phase === 'boss_turn'; i++) {
			for (const f of r.foes) f.candidates = [[], []]
			clock += 10_000
			bossTick(r, clock)
		}
		expect(r.phase).toBe('player_turn')
		const mine = ids(r)
		expect(mine).toHaveLength(1)
		for (const f of r.foes)
			expect(f.statuses.map((s) => s.id)).toEqual(kindOf(r, f).body ? mine : [])
	})
})
