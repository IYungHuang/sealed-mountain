// 計時者與砌石像：公布的行程、砌牆、拆撐木、三幕
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { parseBeat } from '../server/rooms.js'
import { fromAbove, inAny } from '../src/rules/arena.js'
import { settleArena } from '../src/rules/battle.js'
import {
	announce,
	type BossRoomState,
	coverAt,
	damageFrom,
	ENCOUNTERS,
	facingOf,
	isFlank,
	joinBossRoom,
	newBossRoom,
	oddsOfFirst,
	planMove,
	planTopple,
	publicBossView,
	startBossMatch,
	submitBossBeat,
	WHIFF_MS,
} from '../src/rules/battle.js'
import { Clockwork } from '../src/rules/agenda.js'
import { SEALED } from '../src/rules/arenas/sealed.js'
import { MASON, TIMEKEEPER, WALLED_UP } from '../src/rules/bosses/timekeeper.js'
import { addStatus } from '../src/rules/status.js'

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
	startBossMatch(room, { uid: uids[0], name: uids[0] }, T0)
	for (const u of uids) Object.assign(room.players[u], { hp: 5000, maxHp: 5000 })
	return room
}
/** 大家都不動，讓場上的敵人把這回合打完；回傳計時者這次抽到第幾種 */
function pass(room: BossRoomState, now: number): 0 | 1 {
	let pick: 0 | 1 = 0
	for (const u of room.seatOrder) submitBossBeat(room, u, { kind: 'end' }, now)
	for (let i = 0; i < 6 && room.phase === 'boss_turn'; i++) {
		if (room.strike!.foe === 'timekeeper') pick = room.strike!.pick
		const at = room.phaseStartedAt + room.strike!.hits.at(-1)! + WHIFF_MS + 50
		for (const u of room.seatOrder)
			submitBossBeat(room, u, { kind: 'defend', inputs: [], strike: room.strike?.seq }, at)
	}
	return pick
}

describe('公布的行程', () => {
	it('提前公布三項，打掉幾項就往前移幾項，留下的一個字都不改', () => {
		const room = open('p1')
		const foe = room.foes[0]
		for (let k = 1; k <= 8; k++) {
			const before = structuredClone(foe.agenda!)
			expect(before).toHaveLength(3)
			const used = pass(room, T0 + k * 60_000) + 1
			expect(foe.agenda!.slice(0, 3 - used)).toEqual(before.slice(used))
			expect(foe.beats).toBe(k)
		}
	})

	it('第一種可能是第一項，第二種把下一項一起打；招名照第一項', () => {
		const room = open('p1')
		const [foe] = room.foes
		const [now, next] = foe.agenda!
		expect(foe.move).toBe(now.move)
		expect(foe.candidates).toEqual([now.shapes, [...now.shapes, ...next.shapes]])
		// 畫面一次最多畫兩個範圍
		for (const c of foe.candidates!) expect(c.length).toBeLessThanOrEqual(2)
	})

	it('越走越快，快到一個頭；身上結冰就快不起來', () => {
		const room = open('p1')
		const [foe] = room.foes
		const calm = oddsOfFirst(room, foe)
		foe.beats = 4
		expect(oddsOfFirst(room, foe)).toBeLessThan(calm)
		addStatus(foe, 'chilled')
		expect(oddsOfFirst(room, foe)).toBe(1)
		expect(new Clockwork(3, 0.1, 0.2, 0.5).haste(99)).toBe(0.5)
	})

	it('公布的地方不看人站在哪，連兩項不會落在同一塊', () => {
		for (const foe of [TIMEKEEPER])
			for (const move of foe.moves) {
				const scene = {
					boss: { x: 0, z: -3.6 },
					facing: 0,
					marks: SEALED.marks!,
					rnd: () => 0.3,
				}
				const near = move.aim({ ...scene, heroes: [{ uid: 'a', x: 3, z: 2, stay: 3 }] })
				expect(near).toEqual(move.aim({ ...scene, heroes: [] }))
			}
		// 併打會一次劃掉兩項，種子不同走法就不同：多試幾場
		for (let seed = 1; seed <= 40; seed++) {
			const room = open('p1')
			room.seed = seed
			delete room.foes[0].agenda
			announce(room)
			for (let k = 1; k <= 10; k++) {
				const [a, b, c] = room.foes[0].agenda!.map((e) => JSON.stringify(e.shapes))
				expect(a).not.toBe(b)
				expect(b).not.toBe(c)
				pass(room, T0 + k * 60_000)
			}
		}
	})
})

describe('併在一起打', () => {
	/** 這回合的行程固定是落錘接封段，而且兩項一起打 */
	function merged(): BossRoomState {
		const room = open('p1')
		const [foe] = room.foes
		const errands = [
			{ move: 'fall', shapes: [{ type: 'slab', x: 0, z: 1, hx: 4.4, hz: 1.9 }] },
			{ move: 'seal', shapes: [{ type: 'disc', x: -2.2, z: 2.4, r: 2 }] },
			{ move: 'toll', shapes: [{ type: 'slab', x: 2.2, z: 0.4, hx: 2.2, hz: 6.4 }] },
		] as NonNullable<typeof foe.agenda>
		foe.agenda = errands
		foe.move = 'fall'
		const both = [...errands[0].shapes, ...errands[1].shapes]
		foe.candidates = [both, both]
		return room
	}
	/** 換種子，直到這回合真的抽到併打 */
	const rush = (at: { x: number; z: number }): BossRoomState => {
		for (let seed = 1; seed < 200; seed++) {
			const room = merged()
			room.seed = seed
			room.foes[0].beats = 9
			Object.assign(room.players.p1, at)
			if (pass(room, T0 + 60_000) === 1) return room
		}
		throw new Error('一直沒抽到併打')
	}

	it('被併進來的封段照樣砌牆，兩項都劃掉', () => {
		const room = rush({ x: 0, z: 7 })
		expect(room.props.filter((c) => c.kind === 'course' && c.standing)).toHaveLength(1)
		expect(room.foes[0].agenda![0].move).toBe('toll')
	})

	it('只被封段打到的人，不會連落錘的踉蹌一起吃', () => {
		// 踉蹌在輪到我方時扣掉 1 點
		expect(rush({ x: 0, z: 1.5 }).players.p1.ap).toBe(rush({ x: -2.2, z: 3.8 }).players.p1.ap - 1)
	})
})

describe('長方形的範圍', () => {
	it('在裡面才算，而且是從頭上來的，掩體擋不住', () => {
		const slab = { type: 'slab', x: 1, z: 2, hx: 2, hz: 1 } as const
		expect(inAny([slab], { x: 0, z: 0 }, { x: 2.9, z: 2.9 })).toBe(true)
		expect(inAny([slab], { x: 0, z: 0 }, { x: 2.9, z: 3.1 })).toBe(false)
		expect(fromAbove(slab)).toBe(true)
	})
})

describe('矮牆與撐木', () => {
	const wall = (room: BossRoomState, x: number, z: number) => {
		const i = room.props.findIndex((c) => c.kind === 'course')
		room.props[i] = { kind: 'course', x, z, standing: true }
		return i
	}

	it('矮牆是一長條：正面要繞過去，貼著兩端走得過去', () => {
		const room = open('p1')
		const p = room.players.p1
		Object.assign(p, { x: 0, z: 4, ap: 9 })
		const straight = planMove(room, 'p1', { x: 0, z: 1 })!.path
		expect(straight).toHaveLength(1)
		wall(room, 0, 2.4)
		expect(planMove(room, 'p1', { x: 0, z: 1 })!.path.length).toBeGreaterThan(1)
		// 圓形的 radius 是 1.1，厚度卻不到半公尺：緊貼著牆面站得住
		expect(planMove(room, 'p1', { x: 0, z: 3.25 })).not.toBeNull()
	})

	it('矮牆擋得住直直打過來的，擋不住從頭上來的', () => {
		const room = open('p1')
		wall(room, 0, 2.4)
		const at = { x: 0, z: 3.6 }
		const [foe] = room.foes
		expect(coverAt(room, foe, [{ type: 'ring', from: 0, to: 20 }], at)).not.toBeNull()
		expect(coverAt(room, foe, [{ type: 'slab', x: 0, z: 4, hx: 4, hz: 2 }], at)).toBeNull()
	})

	it('拆撐木：頂板塌下來砸到附近的敵人、底下的人與矮牆，預覽和結算一致', () => {
		const room = open('p1', 'p2')
		const w = wall(room, 2, 0.6)
		const p = room.players.p1
		Object.assign(p, { x: 3.3, z: 0.6, ap: 4 })
		Object.assign(room.players.p2, { x: 0, z: 7 })
		const plan = planTopple(room, 'p1')!
		expect(room.props[plan.prop].kind).toBe('brace')
		expect(plan.foe).toBe('timekeeper')
		expect(plan.crushed).toEqual({ p1: 14 })
		expect(room.props[w].standing).toBe(true)
		const told = damageFrom(room, 'p1', 'topple')
		const { hp } = room.foes[0]
		expect(submitBossBeat(room, 'p1', { kind: 'topple', qte: 'good' }, T0 + 50).accepted).toBe(true)
		expect(hp - room.foes[0].hp).toBe(told)
		expect(p.hp).toBe(5000 - 14)
		expect(room.players.p2.hp).toBe(5000)
		expect(room.props[plan.prop].standing).toBe(false)
		expect(room.props[w].standing).toBe(false)
		expect(room.lastAction).toMatchObject({ card: 'topple', crushed: { p1: 14 } })
	})

	it('離敵人太遠的撐木也拆得掉，只是砸不到牠', () => {
		const room = open('p1')
		Object.assign(room.players.p1, { x: 3.3, z: 5.4, ap: 4 })
		const { hp } = room.foes[0]
		expect(damageFrom(room, 'p1', 'topple')).toBe(0)
		expect(submitBossBeat(room, 'p1', { kind: 'topple' }, T0 + 50).accepted).toBe(true)
		expect(room.foes[0].hp).toBe(hp)
		expect(room.lastAction).toMatchObject({ card: 'topple', damage: 0 })
	})
})

describe('三幕', () => {
	/** 直接跳到下一幕 */
	function next(room: BossRoomState, now: number, ...down: string[]): void {
		for (const f of room.foes) if (down.includes(f.id)) f.hp = 0
		settleArena(room, now)
		submitBossBeat(room, 'p1', { kind: 'end' }, now)
	}

	it('兩尊都正對著人轉，繞到背後才算背後', () => {
		const room = open('p1')
		next(room, T0 + 100, 'timekeeper')
		const p = room.players.p1
		for (const foe of room.foes) {
			foe.facing = 1.2
			expect(facingOf(room, foe)).toBeCloseTo(1.2)
			expect(
				isFlank(room, { x: foe.x + Math.sin(1.2) * 4, z: foe.z + Math.cos(1.2) * 4 }, foe),
			).toBe(false)
		}
		expect(p.hp).toBeGreaterThan(0)
	})

	it('前端看得到行程，看不到種子；種子瓶與苔敷過得了伺服器的欄位檢查', () => {
		const room = open('p1')
		const view = publicBossView(room)
		expect(view.foes[0].agenda).toHaveLength(3)
		expect(view).not.toHaveProperty('seed')
		expect(parseBeat({ kind: 'cast', element: 'wood', foe: 'timekeeper' })).toMatchObject({
			kind: 'cast',
			element: 'wood',
			foe: 'timekeeper',
		})
		const moss = parseBeat({ kind: 'item', item: 'moss' })
		room.players.p1.hp = 100
		expect(submitBossBeat(room, 'p1', moss, T0 + 50).accepted).toBe(true)
	})

	it('砌石像在第二幕才進場，卡在牆那一頭，不佔掉北邊能站的地方', () => {
		const room = open('p1')
		expect(room.foes[1].absent).toBe(true)
		next(room, T0 + 100, 'timekeeper')
		expect(room).toMatchObject({ act: 1, layout: 'breached' })
		const mason = room.foes[1]
		expect(mason).toMatchObject({ x: 0, z: -8, hp: mason.maxHp })
		Object.assign(room.players.p1, { x: 3, z: 2, ap: 9 })
		const near = { x: 2.2, z: -4 }
		expect(planMove(room, 'p1', near)).not.toBeNull()
		expect(damageFrom(room, 'p1', 'steady', near, mason)).toBeGreaterThan(0)
	})

	it('第三幕計時者剝了殼，比第一幕更趕', () => {
		const room = open('p1')
		const first = oddsOfFirst(room, room.foes[0])
		next(room, T0 + 100, 'timekeeper')
		// 換幕演出還沒完，誰都動不了
		next(room, room.curtain! - 1, 'timekeeper', 'mason')
		expect(room.act).toBe(1)
		next(room, room.curtain!, 'timekeeper', 'mason')
		expect(room).toMatchObject({ act: 2, layout: 'sealed', status: 'playing' })
		expect(room.foes[0]).toMatchObject({ stage: 2, raged: true })
		expect(oddsOfFirst(room, room.foes[0])).toBeLessThan(first)
		next(room, room.curtain!, 'timekeeper')
		expect(room).toMatchObject({ status: 'finished', winner: 'village' })
	})

	it('招式編號與畫面的動作對得上', () => {
		expect(TIMEKEEPER.moves.map((m) => m.id).sort()).toEqual(['fall', 'seal', 'sweep', 'toll'])
		expect(MASON.moves.map((m) => m.id).sort()).toEqual(['breath', 'lay', 'push', 'rake'])
	})
})
