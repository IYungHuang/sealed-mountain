// Layout、Reshape、礦斗：直橋那一場的地面與階段變化不能跟著變。
import { describe, expect, it } from 'vitest'
import { canStand, findPath, landOf, nearestSpot, onFloor } from '../src/rules/arena.js'
import {
	bossTick,
	defOf,
	joinBossRoom,
	leadFoe,
	newBossRoom,
	settleArena,
	startBossMatch,
	submitBossBeat,
	type BossRoomState,
} from '../src/rules/battle.js'
import { GATE } from '../src/rules/arenas/gate.js'
import { YARD } from '../src/rules/arenas/yard.js'
import { ENCOUNTERS } from '../src/rules/battle.js'
import { lay } from '../src/rules/decks.js'
import { groundOf, layoutsOf } from '../src/rules/layout.js'
import { devicesOf } from '../src/rules/devices.js'

const CRACK = { x: 0, z: 4.1 }
const LANE_L = { x: -3.9, z: 4.1 }
const LANE_R = { x: 3.9, z: 4.1 }
const HOIST = { x: 7.6, z: 0.6 }
const HIT = { x: 1.8, z: -1.2 }

function match(bossId: string): BossRoomState {
	const room = newBossRoom(bossId)
	joinBossRoom(room, { uid: 'a', name: 'a' })
	startBossMatch(room, { uid: 'a', name: 'a' }, 0)
	return room
}

function toStage(room: BossRoomState, stage: number): void {
	leadFoe(room).stage = stage
	submitBossBeat(room, 'a', { kind: 'end' }, 1)
	bossTick(room, 60_000)
}

describe('Layout 資料', () => {
	it('直橋沒有 Layout，卸貨場三個階段各一份', () => {
		expect(layoutsOf(ENCOUNTERS.herlan)).toEqual([])
		expect(layoutsOf(ENCOUNTERS.yard).map((l) => l.id)).toEqual(['open', 'crack', 'fall'])
		expect(ENCOUNTERS.herlan.floor).toEqual(GATE.floor)
		expect(ENCOUNTERS.yard.floor).toEqual(YARD.floor)
	})

	it('每個 Layout 的開場站位與機關都踩得到地，而且走得到', () => {
		for (const layout of layoutsOf(ENCOUNTERS.yard)) {
			const { floor } = lay(layout.decks)
			for (const p of YARD.start) expect(onFloor(floor, p), `${layout.id} ${p.x},${p.z}`).toBe(true)
			for (const device of layout.devices ?? [])
				expect(onFloor(floor, device.at), `${layout.id} ${device.id}`).toBe(true)
			for (const from of YARD.start)
				for (const to of YARD.start)
					expect(findPath(floor, [], from, to), `${layout.id}`).not.toBeNull()
		}
	})
})

describe('Reshape', () => {
	it('第一階段裂口蓋著木板可以走', () => {
		const room = match('yard')
		expect(onFloor(defOf(room).floor, CRACK)).toBe(true)
		expect(leadFoe(room).arenaStage).toBe(0)
	})

	it('第二階段木板斷掉，中間不能走，左右通道還在', () => {
		const room = match('yard')
		toStage(room, 1)
		expect(leadFoe(room).arenaStage).toBe(1)
		expect(onFloor(defOf(room).floor, CRACK)).toBe(false)
		expect(onFloor(defOf(room).floor, LANE_L)).toBe(true)
		expect(onFloor(defOf(room).floor, LANE_R)).toBe(true)
		expect(findPath(defOf(room).floor, [], YARD.start[0], { x: 0, z: -1 })).not.toBeNull()
	})

	it('站在裂口上的人移到最近空位，不受傷；裂口上的火與東西清掉', () => {
		const room = match('yard')
		const hp = room.players.a.hp
		Object.assign(room.players.a, CRACK)
		room.surfaces = [
			{ id: 1, kind: 'fire', x: CRACK.x, z: CRACK.z, r: 1.2, high: false, left: 3, by: 'a' },
		]
		room.props = [{ kind: 'rack', x: CRACK.x, z: CRACK.z, standing: true }]
		leadFoe(room).stage = 1
		settleArena(room, 1)
		expect(room.players.a.hp).toBe(hp)
		expect(onFloor(defOf(room).floor, room.players.a)).toBe(true)
		expect(canStand(defOf(room).floor, room.props, [], room.players.a)).toBe(true)
		expect(room.surfaces.some((s) => s.by === 'a')).toBe(false)
		expect(room.props.some((c) => c.standing && !onFloor(defOf(room).floor, c))).toBe(false)
	})

	it('換 Layout 之後沒有人被困住', () => {
		const room = match('yard')
		toStage(room, 1)
		const def = defOf(room)
		const foe = leadFoe(room)
		const front = nearestSpot(def.floor, room.props, [], { x: foe.x, z: foe.z + 4.6 })
		expect(findPath(def.floor, room.props, room.players.a, front)).toBeTruthy()
		toStage(room, 2)
		expect(findPath(defOf(room).floor, room.props, room.players.a, front)).toBeTruthy()
	})

	it('第三階段棧道塌成平路，卸貨台掩護失效', () => {
		const room = match('yard')
		expect(room.cover.dock).toBe(2)
		toStage(room, 2)
		const walk = defOf(room).zones.find((z) => z.id === 'walk')
		expect(walk?.y ?? 0).toBe(0)
		expect(room.cover.dock ?? 0).toBe(0)
	})

	it('機關跟著 Layout 換；沒寫的地面資料沿用場地原本的', () => {
		const room = match('yard')
		expect(devicesOf(defOf(room))).toBe(YARD.layouts![0].devices)
		const bare = groundOf({ id: 'bare', decks: [], devices: [] })
		expect(devicesOf({ ...YARD, ...bare })).toEqual([])
		expect({ ...YARD, ...bare }.marks).toBe(YARD.marks)
	})

	it('斷開的平台：只算自己這一座', () => {
		const floor = lay([
			{ id: 'a', at: { x0: 0, x1: 2, z0: 0, z1: 2 } },
			{ id: 'b', at: { x0: 2, x1: 4, z0: 0, z1: 2 } },
			{ id: 'c', at: { x0: 6, x1: 8, z0: 0, z1: 2 } },
			{ id: 'up', at: { x0: 6, x1: 8, z0: 2, z1: 4 }, ladders: [{ x: 7, z: 2 }] },
		]).floor
		expect(landOf(floor, { x: 1, z: 1 })).toEqual(floor.slice(0, 2))
		expect(landOf(floor, { x: 7, z: 1 })).toEqual(floor.slice(2))
		expect(landOf(YARD.floor, YARD.start[0])).toBe(YARD.floor)
	})

	it('直橋換階段不會改地面', () => {
		const room = match('herlan')
		const floor = defOf(room).floor
		toStage(room, 1)
		expect(defOf(room).floor).toEqual(floor)
		expect(ENCOUNTERS.herlan.floor).toEqual(GATE.floor)
		expect(ENCOUNTERS.yard.floor).toEqual(YARD.floor)
	})
})

describe('礦斗', () => {
	it('卸貨場有絞盤，直橋沒有', () => {
		expect(devicesOf(ENCOUNTERS.yard).map((d) => d.id)).toEqual(['hoist'])
		expect(devicesOf(ENCOUNTERS.herlan)).toEqual([])
	})

	it('站在絞盤旁花 2 點放下礦斗：60 傷、破盾、潑油、留下掩體，全場一次', () => {
		const room = match('yard')
		const foe = leadFoe(room)
		foe.shieldActive = true
		const hp = foe.hp
		Object.assign(room.players.a, HOIST)
		expect(submitBossBeat(room, 'a', { kind: 'device', device: 'hoist' }, 1).accepted).toBe(true)
		expect(room.players.a.ap).toBe(2)
		expect(foe.hp).toBe(hp - 60)
		expect(foe.shieldActive).toBe(false)
		expect(
			room.surfaces.some((s) => s.kind === 'oil' && Math.hypot(s.x - HIT.x, s.z - HIT.z) < 0.2),
		).toBe(true)
		expect(room.props.some((c) => c.standing && Math.hypot(c.x - HIT.x, c.z - HIT.z) < 0.2)).toBe(
			true,
		)
		expect(submitBossBeat(room, 'a', { kind: 'device', device: 'hoist' }, 2).accepted).toBe(false)
	})

	it('離絞盤太遠或直橋上都不能用', () => {
		const yard = match('yard')
		expect(submitBossBeat(yard, 'a', { kind: 'device', device: 'hoist' }, 1).accepted).toBe(false)
		const gate = match('herlan')
		Object.assign(gate.players.a, HOIST)
		expect(submitBossBeat(gate, 'a', { kind: 'device', device: 'hoist' }, 1).accepted).toBe(false)
	})
})
