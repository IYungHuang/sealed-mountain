// 木：纏住、回血、怕火、喝水長大；以及要靠它才接得起來的隊友連續技
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
	type BossRoomState,
	damageFrom,
	ENCOUNTERS,
	joinBossRoom,
	newBossRoom,
	planPour,
	startBossMatch,
	submitBossBeat,
	WHIFF_MS,
	bossTick,
} from '../src/rules/battle.js'
import { douse } from '../src/rules/body.js'
import { WALLED_UP } from '../src/rules/bosses/timekeeper.js'
import { COMBOS } from '../src/rules/combos.js'
import { ageGround, OIL_FIRE_TURNS } from '../src/rules/ground.js'
import { pour } from '../src/rules/reactions.js'
import { addStatus, hasStatus } from '../src/rules/status.js'
import type { Element, Surface } from '../src/rules/surfaces.js'

beforeAll(() => {
	ENCOUNTERS[WALLED_UP.id] = WALLED_UP
})
afterAll(() => {
	delete ENCOUNTERS[WALLED_UP.id]
})
const T0 = 1_000_000
function open(...uids: string[]): BossRoomState {
	const room = newBossRoom(WALLED_UP.id)
	for (const uid of uids) joinBossRoom(room, { uid, name: uid })
	uids.forEach((u, i) => (room.players[u].hero = i ? 2 : 0))
	startBossMatch(room, { uid: uids[0], name: uids[0] }, T0)
	return room
}
const drop = (list: Surface[], kind: Element, x = 0, z = 0) =>
	pour(list, { kind, x, z, r: 1.5, high: false, left: 2, by: 'a' })
function pass(room: BossRoomState, now: number): void {
	for (const u of room.seatOrder) submitBossBeat(room, u, { kind: 'end' }, now)
	for (let i = 0; i < 6 && room.phase === 'boss_turn'; i++) {
		const at = room.phaseStartedAt + room.strike!.hits.at(-1)! + WHIFF_MS + 50
		for (const u of room.seatOrder)
			submitBossBeat(room, u, { kind: 'defend', inputs: [], strike: room.strike?.seq }, at)
		// 沒打到人的那一擊沒有人回報，等時間到
		bossTick(room, at)
	}
}

describe('木遇到別的元素', () => {
	it('野火：先木後火、先火後木都燒成一樣的大火，不爆炸', () => {
		for (const [a, b] of [
			['wood', 'fire'],
			['fire', 'wood'],
		] as const) {
			const { list, reactions } = drop(drop([], a).list, b)
			expect(reactions.map((r) => r.type)).toEqual(['wildfire'])
			const big = list.filter((s) => s.fed)
			expect(big).toHaveLength(1)
			expect(big[0]).toMatchObject({ kind: 'fire', left: OIL_FIRE_TURNS })
			expect(list.some((s) => s.kind === 'wood')).toBe(false)
		}
		const room = open('p1')
		room.surfaces = drop([], 'wood', 0, 5).list
		Object.assign(room.players.p1, { x: 0, z: 5 })
		for (const e of planPour(room, 'p1', 'fire', { x: 0, z: 5 }).reactions)
			expect(e.hurt.p1 ?? 0).toBe(0)
	})

	it('相連的根鬚一起燒；油火也會燒過去', () => {
		const two = drop(drop([], 'wood').list, 'wood', 2.2).list
		expect(drop(two, 'fire').reactions).toHaveLength(2)
		const near = drop(drop(drop([], 'oil').list, 'fire').list, 'wood', 3.1).list
		expect(near.some((s) => s.kind === 'wood')).toBe(true)
		expect(ageGround(near)).toMatchObject({ lit: 1 })
	})

	it('茂生：水被喝掉，根鬚更大更久；再種一次也不會縮回去', () => {
		for (const [a, b] of [
			['wood', 'water'],
			['water', 'wood'],
		] as const) {
			const { list, reactions } = drop(drop([], a).list, b)
			expect(reactions.map((r) => r.type)).toEqual(['bloom'])
			expect(list).toHaveLength(1)
			expect(list[0]).toMatchObject({ kind: 'wood', left: 3 })
			expect(list[0].r).toBeCloseTo(2.1)
			expect(drop(list, 'wood').list[0].r).toBeCloseTo(2.1)
		}
	})

	it('茂生的地方竄出藤蔓：擋刀、怕火；預覽就看得到，場地沒準備就不長', () => {
		const room = open('p1')
		const at = { x: 0, z: 3 }
		room.surfaces = drop([], 'wood', at.x, at.z).list
		const plan = planPour(room, 'p1', 'water', at)
		expect(plan.props.filter((c) => c.kind === 'vine' && c.standing)).toHaveLength(1)
		expect(room.props.some((c) => c.kind === 'vine' && c.standing)).toBe(false)
		room.surfaces = plan.surfaces
		room.props = plan.props
		const burnt = planPour(room, 'p1', 'fire', at)
		expect(burnt.props.find((c) => c.kind === 'vine')!.burn).toBeGreaterThan(0)
		const plain = newBossRoom()
		joinBossRoom(plain, { uid: 'p1', name: 'p1' })
		startBossMatch(plain, { uid: 'p1', name: 'p1' }, T0)
		plain.surfaces = drop([], 'wood', 0, 4).list
		expect(planPour(plain, 'p1', 'water', { x: 0, z: 4 }).props).toEqual(plain.props)
	})

	it('沾在身上照同一套：纏住的人碰火燒得更旺，淋水纏得更久', () => {
		const snared = douse([], ['wood']).statuses
		expect(snared).toMatchObject([{ id: 'snared', left: 2 }])
		expect(douse(snared, ['fire']).statuses).toMatchObject([{ id: 'burning', fed: true }])
		expect(douse(snared, ['water']).statuses).toMatchObject([{ id: 'snared', left: 3 }])
	})
})

describe('纏住與回血', () => {
	it('被纏住的敵人轉不了身，鬆開之後才轉', () => {
		const room = open('p1')
		const [foe] = room.foes
		Object.assign(room.players.p1, { x: 3.5, z: -3, hp: 5000, maxHp: 5000 })
		foe.facing = 0
		addStatus(foe, 'snared')
		pass(room, T0 + 60_000)
		expect(foe.facing).toBe(0)
		foe.statuses = []
		pass(room, T0 + 120_000)
		expect(foe.facing).not.toBe(0)
	})

	it('苔敷每回合回一點，三回合用完；倒下的人回不了', () => {
		const room = open('p1', 'p2')
		const { p1, p2 } = room.players
		Object.assign(p1, { hp: 1000, maxHp: 5000 })
		expect(submitBossBeat(room, 'p1', { kind: 'item', item: 'moss' }, T0 + 50).accepted).toBe(true)
		Object.assign(p2, { hp: 0, downed: true, statuses: [{ id: 'mending', left: 3 }] })
		const got: number[] = []
		for (let k = 1; k <= 4; k++) {
			for (const f of room.foes) f.candidates = [[], []]
			const { hp } = p1
			pass(room, T0 + k * 60_000)
			got.push(p1.hp - hp)
		}
		expect(got).toEqual([14, 14, 14, 0])
		expect(p2.hp).toBe(0)
	})

	it('種子只有這一場發，別的關卡沒有', () => {
		expect(open('p1').players.p1.flasks.wood).toBe(1)
		const plain = newBossRoom()
		joinBossRoom(plain, { uid: 'p1', name: 'p1' })
		startBossMatch(plain, { uid: 'p1', name: 'p1' }, T0)
		expect(plain.players.p1.flasks.wood).toBeUndefined()
	})
})

describe('隊友連續技', () => {
	/** p1 騎士貼在牠身旁，p2 弓手先丟種子 */
	function ready(): BossRoomState {
		const room = open('p1', 'p2')
		const [foe] = room.foes
		Object.assign(room.players.p1, { x: foe.x, z: foe.z + 1.8, ap: 6 })
		Object.assign(room.players.p2, { x: 3, z: 2, ap: 6 })
		return room
	}
	const hit = (room: BossRoomState, uid: string, card: string) =>
		submitBossBeat(room, uid, { kind: 'attack', card, foe: 'timekeeper', qte: 'good' }, T0 + 50)

	it('拔根：隊友纏住牠，換人重擊；預覽和結算一致，用掉纏住，牠也慢下來', () => {
		const room = ready()
		const [foe] = room.foes
		foe.beats = 5
		const plain = damageFrom(room, 'p1', 'power', undefined, foe)
		const cast = { kind: 'cast', element: 'wood', foe: 'timekeeper' } as const
		expect(submitBossBeat(room, 'p2', cast, T0 + 20).accepted).toBe(true)
		expect(hasStatus(foe, 'snared')).toBe(true)
		const told = damageFrom(room, 'p1', 'power', undefined, foe)
		expect(told).toBeCloseTo(plain * 1.5)
		const { hp } = foe
		expect(hit(room, 'p1', 'power').accepted).toBe(true)
		expect(hp - foe.hp).toBe(Math.round(told))
		expect(room.lastAction).toMatchObject({ combo: 'uproot' })
		expect(hasStatus(foe, 'snared')).toBe(false)
		expect(foe.beats).toBe(2)
	})

	it('自己纏自己打不算，隔了一回合也不算', () => {
		const room = ready()
		const [foe] = room.foes
		const plain = damageFrom(room, 'p1', 'power', undefined, foe)
		submitBossBeat(room, 'p1', { kind: 'cast', element: 'wood', foe: 'timekeeper' }, T0 + 20)
		expect(hasStatus(foe, 'snared')).toBe(true)
		expect(damageFrom(room, 'p1', 'power', undefined, foe)).toBe(plain)
		foe.touchedBy = 'p2'
		pass(room, T0 + 60_000)
		expect(foe.touchedBy).toBeUndefined()
	})

	it('夾擊：要在側面連斬才成立，纏住還留著', () => {
		const room = ready()
		const [foe] = room.foes
		foe.facing = 0
		Object.assign(room.players.p1, { x: foe.x + 1.8, z: foe.z })
		addStatus(foe, 'snared')
		foe.touchedBy = 'p2'
		expect(hit(room, 'p1', 'steady').accepted).toBe(true)
		expect(room.lastAction).toMatchObject({ combo: 'pincer', flank: true })
		expect(hasStatus(foe, 'snared')).toBe(true)
	})

	it('每一種都要靠狀態才成立，別的關卡不會無端變強', () => {
		for (const c of COMBOS)
			for (const card of ['steady', 'power', 'smash'])
				expect(c.fits({ card, has: () => false, flank: true, relay: true })).toBe(false)
	})
})
