// 軌道與礦車：往推的人對面衝、撞到才停；敵人要推的車先被推走，牠那一招就落空
import { describe, expect, it } from 'vitest'
import { AT_FREIGHT, FREIGHT_RAILS } from '../src/rules/arenas/freight.js'
import {
	announce,
	bossTick,
	type BossRoomState,
	joinBossRoom,
	newBossRoom,
	planTopple,
	startBossMatch,
	submitBossBeat,
} from '../src/rules/battle.js'
import { propOf } from '../src/rules/props.js'
import { CART_HALF, type Rail, roll } from '../src/rules/rails.js'

const RAIL: Rail = { id: 'r', from: { x: 0, z: -5 }, to: { x: 0, z: 5 } }
const at = (x: number, z: number) => ({ x, z })

describe('roll', () => {
	it('往推的人對面跑到底', () => {
		expect(roll([RAIL], at(0, 1), at(0, 2), [])?.to).toEqual(at(0, -5))
		expect(roll([RAIL], at(0, 1), at(0, 0), [])?.to).toEqual(at(0, 5))
	})
	it('撞到擋路的就停在他面前，並說出撞到誰；後面的不算', () => {
		const go = roll([RAIL], at(0, 2), at(0, 3), [
			{ ...at(0.3, -3), r: 0.9, foe: 'far' },
			{ ...at(0, -1.5), r: 0.9, foe: 'near' },
			{ ...at(0, 4), r: 0.9, foe: 'behind' },
			{ ...at(3, -1), r: 0.9, foe: 'aside' },
		])
		expect(go?.foe).toBe('near')
		expect(go?.to.z).toBeCloseTo(-1.5 + 0.9 + CART_HALF)
	})
	it('不在軌道上、已經頂到底、前面就有東西，都推不動', () => {
		expect(roll([RAIL], at(1, 1), at(1, 2), [])).toBeNull()
		expect(roll([RAIL], at(0, -5), at(0, -4), [])).toBeNull()
		expect(roll([RAIL], at(0, 1), at(0, 2), [{ ...at(0, -0.6), r: 0.6 }])).toBeNull()
	})
	it('橫的軌道一樣能用', () => {
		const go = roll([{ id: 'x', from: at(-4, 2), to: at(4, 2) }], at(-2, 2), at(-3, 2), [])
		expect(go?.to).toEqual(at(4, 2))
		expect(go?.lane.hx).toBeCloseTo(3 + CART_HALF)
		expect(go?.lane.hz).toBeCloseTo(CART_HALF)
	})
})

const WEST = FREIGHT_RAILS.west.from.x
const EAST = FREIGHT_RAILS.east.from.x
function fight(): BossRoomState {
	const room = newBossRoom('freight')
	joinBossRoom(room, { uid: 'a', name: '甲' })
	joinBossRoom(room, { uid: 'b', name: '乙' })
	startBossMatch(room, { uid: 'a', name: '甲' }, 0)
	return room
}
const cart = (room: BossRoomState, x: number) =>
	room.props.findIndex((p) => p.kind === 'cart' && Math.abs(p.x - x) < 0.01)
const put = (o: { x: number; z: number }, x: number, z: number) => Object.assign(o, { x, z })

describe('卸貨場的礦車', () => {
	it('推向石衛：扣血、門戶大開，車停在牠面前還立著', () => {
		const room = fight()
		const [left, right] = room.foes
		put(left, WEST, AT_FREIGHT.left.z)
		put(right, 0, -5)
		const i = cart(room, WEST)
		put(room.players.a, WEST, room.props[i].z + 1.3)
		const plan = planTopple(room, 'a')
		expect(plan?.foe).toBe(left.id)
		const hp = left.hp
		expect(submitBossBeat(room, 'a', { kind: 'topple', qte: 'good' }, 1).accepted).toBe(true)
		expect(left.hp).toBe(hp - propOf({ kind: 'cart' }).topple)
		expect(left.statuses.map((s) => s.id)).toContain('opened')
		expect(room.props[i]).toMatchObject({ standing: true, x: WEST })
		expect(room.props[i].z).toBeCloseTo(plan!.at.z)
	})
	it('路上的隊友也會挨撞，並被擠到旁邊；推的人沒事', () => {
		const room = fight()
		put(room.foes[0], 0, -5)
		const i = cart(room, WEST)
		put(room.players.a, WEST, room.props[i].z + 1.3)
		put(room.players.b, WEST, -5)
		const before = room.players.b.hp
		const mine = room.players.a.hp
		submitBossBeat(room, 'a', { kind: 'topple', qte: 'good' }, 1)
		expect(room.players.b.hp).toBe(before - propOf({ kind: 'cart' }).rolls)
		expect(room.players.a.hp).toBe(mine)
		expect(
			Math.hypot(room.players.b.x - room.props[i].x, room.players.b.z - room.props[i].z),
		).toBeGreaterThan(1.1)
	})
	it('燒著的煤車撞上去會把火帶過去；燒完還是一台車', () => {
		const burning = propOf({ kind: 'cart' })
		expect(burning.load(true)).toEqual(['fire'])
		expect(burning.catchFire(true)).toMatchObject({ standing: true })
		expect(burning.burnOut()).toEqual({ standing: true })
	})
	/** 右邊那隻石衛站在東邊那台車後面，已經決定要推 */
	function heaving() {
		const room = fight()
		const [left, right] = room.foes
		put(left, -6, -5.5)
		const i = cart(room, EAST)
		put(right, EAST, room.props[i].z - 1.9)
		put(room.players.a, EAST, 3)
		put(room.players.b, -5, 5)
		// 換不同的亂數直到牠決定推車
		for (let seed = 1; seed < 80 && right.move !== 'heave'; seed++) {
			room.seed = seed
			announce(room)
		}
		expect(right.move).toBe('heave')
		expect(right.candidates?.[0][0]?.type).toBe('slab')
		return { room, left, right, i }
	}
	it('石衛瞄好的車被先推走，那一招就落空', () => {
		const { room, right, i } = heaving()
		put(room.players.a, EAST - 1.2, room.props[i].z - 0.4)
		submitBossBeat(room, 'a', { kind: 'topple', qte: 'good' }, 1)
		expect(room.props[i].z).toBeGreaterThan(0)
		expect(right.candidates).toEqual([[], []])
	})
	it('同伴後來走進路上：車還是推得出去，撞停在同伴面前，後面的人沒事', () => {
		const { room, left, right, i } = heaving()
		put(left, EAST, 0.6)
		const hp = left.hp
		submitBossBeat(room, 'a', { kind: 'end' }, 1)
		submitBossBeat(room, 'b', { kind: 'end' }, 1)
		let now = 1
		for (let k = 0; k < 40 && room.strike?.foe !== right.id; k++) bossTick(room, (now += 1500))
		expect(room.strike).toMatchObject({ id: 'heave', rolled: { prop: i, foe: left.id } })
		for (let k = 0; k < 40 && !room.lastDefense?.rolled; k++) bossTick(room, (now += 1500))
		expect(room.props[i].z).toBeLessThan(0.6)
		expect(left.hp).toBeLessThan(hp)
		expect(room.lastDefense?.struck).not.toContain('a')
	})
})
