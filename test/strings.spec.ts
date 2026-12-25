// 繃緊的弦：割斷之後少一條火線、少一塊地，站在上面的一起摔下去
import { describe, expect, it } from 'vitest'
import { findPath, onFloor } from '../src/rules/arena.js'
import { AT_WELL, WELL_ARENA, WELL_STRINGS } from '../src/rules/arenas/well.js'
import {
	type BossRoomState,
	defOf,
	ENCOUNTERS,
	deviceView,
	joinBossRoom,
	leadFoe,
	newBossRoom,
	planDevice,
	resetBossToLobby,
	startBossMatch,
	submitBossBeat,
} from '../src/rules/battle.js'
import { STRINGER_FIGHT } from '../src/rules/bosses/stringer.js'
import { hungGround, intact, laneOf } from '../src/rules/strings.js'

// 外觀與聲音做好之前不登記進遊戲，這裡自己加
ENCOUNTERS.well = STRINGER_FIGHT
const [WHOLE] = WELL_ARENA.layouts!
const ids: string[] = WELL_STRINGS.map((s) => s.id)
/** 弦斷掉的每一種組合 */
const COMBOS = [...Array(1 << ids.length)].map((_, n) => ids.filter((_, i) => n & (1 << i)))
const MIDDLE = { x: 0, z: -0.6 }
const CUTTER = { x: 0.6, z: 3.9 }

function fight(): BossRoomState {
	const room = newBossRoom('well')
	joinBossRoom(room, { uid: 'a', name: '甲' })
	joinBossRoom(room, { uid: 'b', name: '乙' })
	startBossMatch(room, { uid: 'a', name: '甲' }, 0)
	return room
}
const cut = (room: BossRoomState, device = 'cut-mid') =>
	submitBossBeat(room, 'a', { kind: 'device', device }, 1).accepted

describe('弦', () => {
	it('火線沿著弦，直的橫的都行', () => {
		expect(laneOf(WELL_STRINGS[0], 1)).toMatchObject({ x: 0, z: 0, hx: 1, hz: 6.8 })
		expect(laneOf(WELL_STRINGS[2], 1)).toMatchObject({ x: 0, z: 4.7, hx: 7, hz: 1 })
	})
	it('不管斷了哪幾條，每個站位都還走得到對面', () => {
		expect(COMBOS).toHaveLength(8)
		for (const gone of COMBOS) {
			const { floor } = hungGround(WHOLE, WELL_STRINGS, gone)
			for (const from of WELL_ARENA.start)
				expect(findPath(floor, [], from, AT_WELL), gone.join()).not.toBeNull()
		}
	})
	it('斷了的地塊變成懸空，其餘不動', () => {
		const { floor, drops } = hungGround(WHOLE, WELL_STRINGS, ['cross'])
		const up = { x: 6, z: 5.6 }
		expect(onFloor(floor, up)).toBe(false)
		expect(onFloor(drops!, up)).toBe(true)
		expect(onFloor(floor, MIDDLE)).toBe(true)
	})
})

describe('割弦', () => {
	it('他站在橋上時割：連人帶橋摔下去，門戶大開；同一條不能再割', () => {
		const room = fight()
		const foe = leadFoe(room)
		Object.assign(foe, MIDDLE)
		Object.assign(room.players.a, CUTTER)
		const { hp } = foe
		expect(cut(room)).toBe(true)
		expect(hp - foe.hp).toBe(Math.round(foe.maxHp * 0.2))
		expect(foe.statuses.map((s) => s.id)).toContain('opened')
		expect(onFloor(defOf(room).floor, MIDDLE)).toBe(false)
		expect(onFloor(defOf(room).floor, foe)).toBe(true)
		expect(intact(WELL_STRINGS, room.cut!).map((s) => s.id)).toEqual(['east', 'cross'])
		expect(cut(room)).toBe(false)
	})
	it('橋上沒有敵人也割得斷，只是傷不到他；AI 不會這樣浪費', () => {
		const room = fight()
		const foe = leadFoe(room)
		const { hp } = foe
		Object.assign(room.players.a, CUTTER)
		expect(deviceView(room).hung('mid')).toEqual({ foeHp: 0, heroes: 0 })
		expect(cut(room)).toBe(true)
		expect(foe.hp).toBe(hp)
	})
	it('橋上的隊友也會摔，但還站在場上', () => {
		const room = fight()
		Object.assign(room.players.a, CUTTER)
		Object.assign(room.players.b, MIDDLE)
		const { hp } = room.players.b
		cut(room)
		expect(room.players.b.hp).toBeLessThan(hp)
		expect(onFloor(defOf(room).floor, room.players.b)).toBe(true)
	})
	it('先看得到會怎樣，看了不算用；真的割下去跟看到的一樣', () => {
		const room = fight(),
			foe = leadFoe(room)
		Object.assign(foe, MIDDLE)
		Object.assign(room.players.b, MIDDLE)
		expect(planDevice(room, 'a', 'cut-mid')).toBeNull()
		Object.assign(room.players.a, CUTTER)
		const was = structuredClone(room),
			plan = planDevice(room, 'a', 'cut-mid')!
		expect(room).toEqual(was)
		cut(room)
		expect(plan).toEqual({
			cost: 2,
			foes: { stringer: was.foes[0].hp - foe.hp },
			hurt: { b: was.players.b.hp - room.players.b.hp },
		})
		expect(planDevice(room, 'a', 'cut-mid')).toBeNull()
		expect(planDevice(room, 'a', '沒這個')).toBeNull()
	})
	it('重新開打，弦都接回來', () => {
		const room = fight()
		Object.assign(room.players.a, CUTTER)
		cut(room)
		resetBossToLobby(room)
		startBossMatch(room, { uid: 'a', name: '甲' }, 2)
		expect(room.cut).toEqual([])
		expect(onFloor(defOf(room).floor, MIDDLE)).toBe(true)
	})
})
