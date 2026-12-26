// 多層的地：疊上去的平台一層一層爬，敵人搆得到哪一層，拖下來會不會摔傷
import { describe, expect, it } from 'vitest'
import { canStand, dist, findPath } from '../src/rules/arena.js'
import { OLDTOWN, OLDTOWN_LAYOUTS } from '../src/rules/arenas/oldtown.js'
import { trapOf } from '../src/rules/traps.js'
import { newBossRoom, ENCOUNTERS, hitsAt, joinBossRoom, planMove } from '../src/rules/battle.js'
import {
	bossTick,
	submitBossBeat,
	startBossMatch,
	isNear,
	heightAt,
	levelAt,
} from '../src/rules/battle.js'
import { spots } from '../src/rules/battleBot.js'
import { OLDTOWN_FIGHT } from '../src/rules/bosses/goblins.js'
import { type Deck, lay } from '../src/rules/decks.js'
import { climbBetween, dropHurt, groundAt, storeyOf } from '../src/rules/heights.js'

const deck = (id: string, y: number, at: Deck['at'], ladder: { x: number; z: number }): Deck => ({
	id,
	name: id,
	at,
	y,
	climb: 1,
	over: true,
	ranged: 1 + y / 10,
	ladders: [ladder],
})
/** 一疊三層：每層比下面那層小，梯口都踩得到下面那層 */
const STACK: readonly Deck[] = [
	{ id: 'ground', at: { x0: -8, x1: 8, z0: -7.6, z1: 9 } },
	deck('one', 1.5, { x0: -6, x1: 0, z0: 0, z1: 6 }, { x: -3, z: 6 }),
	deck('two', 3, { x0: -6, x1: 0, z0: 0, z1: 4 }, { x: -3, z: 4 }),
	deck('three', 4.5, { x0: -6, x1: 0, z0: 0, z1: 2 }, { x: -3, z: 2 }),
]
ENCOUNTERS.stack = {
	...OLDTOWN_FIGHT,
	...lay(STACK),
	id: 'stack',
	props: [],
	springs: [],
	traps: [],
	devices: [],
	layouts: undefined,
}
const seat = (x: number, z: number) => {
	const room = newBossRoom('stack')
	joinBossRoom(room, { uid: 'a', name: 'A' })
	startBossMatch(room, { uid: 'a', name: 'A' }, 0)
	const p = room.players.a
	Object.assign(p, { x, z, from: { x, z }, ap: 6, spare: 0 })
	return { room, p }
}

describe('一層一層往上', () => {
	const { floor, zones } = lay(STACK)
	it('重疊的地方算在最上面那一層，底下的地敵人照走', () => {
		expect([5.5, 3, 1].map((z) => levelAt({ zones }, { x: -3, z }))).toEqual([1, 2, 3])
		expect(heightAt({ zones }, { x: -3, z: 1 })).toBe(4.5)
		expect(groundAt({ zones }, { x: -3, z: 1 })).toBe(0)
		expect([0, 0.7, 1.2, 1.5, 3, 4.5].map(storeyOf)).toEqual([0, 0, 1, 1, 2, 3])
	})
	it('不能跳過一層：三把梯子都要經過', () => {
		const path = findPath(floor, [], { x: -3, z: 7.5 }, { x: -3, z: 1 })!
		expect(path.map((p) => p.z)).toEqual([6, 4, 2, 1])
	})
	it('每上一層各花一點；下來不花', () => {
		const up = seat(-3, 7)
		const flat = planMove(up.room, 'a', { x: 3, z: 7 })!.cost
		expect(flat).toBeGreaterThan(0)
		const one = planMove(up.room, 'a', { x: -3, z: 5 })!
		const two = planMove(up.room, 'a', { x: -3, z: 3 })!
		expect(two.cost - one.cost).toBeGreaterThanOrEqual(1)
		const down = seat(-3, 3)
		expect(planMove(down.room, 'a', { x: -3, z: 7 })!.cost).toBeLessThan(two.cost)
		expect(
			climbBetween(
				undefined,
				zones.find((z) => z.id === 'three'),
			),
		).toBe(3)
		expect(
			climbBetween(
				zones.find((z) => z.id === 'three'),
				zones.find((z) => z.id === 'one'),
			),
		).toBe(1)
	})
	it('AI 找落腳處時，重疊的地方只算一次', () => {
		const { room, p } = seat(-3, 7)
		const seen = spots(room, p).map(
			(q) => `${q.x.toFixed(2)},${q.z.toFixed(2)},${levelAt({ zones }, q)}`,
		)
		expect(seen.some((q) => q.endsWith(',3'))).toBe(true)
		expect(
			spots(room, p).filter((q) => q.x > -5.9 && q.x < -0.1 && q.z > 0.1 && q.z < 1.9).length,
		).toBeLessThan(60)
	})
})

describe('站得高的好處與代價', () => {
	it('矮個子的近戰打得到一樓，打不到二樓；丟的與拖的多高都行', () => {
		const { room } = seat(-3, 5)
		const foe = room.foes[0]
		Object.assign(foe, { x: -3, z: 7, move: 'smash' })
		const hit = (z: number) =>
			hitsAt(room, foe, [{ type: 'ring', from: 0, to: 9 }], { x: -3, z }, 'a').inside
		expect([hit(5), hit(3)]).toEqual([true, false])
		foe.move = 'haul'
		expect([hit(5), hit(3), hit(1)]).toEqual([true, true, true])
	})
	it('自己站在二樓，近戰也砍不到底下的矮個子', () => {
		const { room } = seat(-3, 5)
		const foe = room.foes[0]
		Object.assign(foe, { x: -3, z: 5 })
		expect(isNear(room, foe, { x: -3, z: 5 })).toBe(true)
		expect(isNear(room, foe, { x: -3, z: 3 })).toBe(false)
	})
	it('掉一層樓站得穩，再高才摔傷', () => {
		expect([dropHurt(1.5, 0), dropHurt(3, 0), dropHurt(4.5, 0), dropHurt(0, 3)]).toEqual([
			0, 8, 16, 0,
		])
	})
})

describe('舊地城：一整圈三層樓', () => {
	ENCOUNTERS.oldtown = OLDTOWN_FIGHT
	const { floor } = OLDTOWN
	const def = OLDTOWN
	const town = (x: number, z: number) => {
		const room = newBossRoom('oldtown')
		joinBossRoom(room, { uid: 'a', name: 'A' })
		startBossMatch(room, { uid: 'a', name: 'A' }, 0)
		Object.assign(room.players.a, { x, z, from: { x, z }, ap: 6, spare: 0 })
		return room
	}
	const STREET = { x: -4, z: 1 }
	const BRIDGE = { x: 0, z: -6.8 }
	it('兩邊都上得了橋，也都下得來；鷹架垮了只剩東邊', () => {
		const ground = OLDTOWN_LAYOUTS.map((l) => lay(l.decks))
		for (const { floor, zones } of ground)
			for (const [from, to] of [
				[STREET, BRIDGE],
				[BRIDGE, STREET],
			]) {
				const path = findPath(floor, [], from, to)!
				expect(path).not.toBeNull()
				const seen = path.map((p, i) =>
					levelAt(
						{ zones },
						{ x: (p.x + (path[i - 1] ?? from).x) / 2, z: (p.z + (path[i - 1] ?? from).z) / 2 },
					),
				)
				for (let i = 1; i < seen.length; i++)
					expect(Math.abs(seen[i] - seen[i - 1]), JSON.stringify(path)).toBeLessThanOrEqual(1)
			}
		const west = (f: typeof floor) =>
			findPath(f, [], STREET, { x: -5, z: -6.8 })!.some((p) => p.x < -6)
		expect(ground.map((g) => west(g.floor))).toEqual([true, false])
	})
	it('石階上不能停人，也不能從旁邊穿過去', () => {
		const at = { x: -7, z: -1.6 }
		expect(canStand(floor, [], [], at)).toBe(false)
		const round = findPath(floor, [], { x: -5.6, z: -1.6 }, { x: -7, z: 0.4 })!
		expect(round.some((p) => p.z < -0.9 && p.x < -6.35)).toBe(false)
		// 從階頂不能直接跳到街上
		const down = findPath(floor, [], { x: -7, z: -3 }, { x: -5.2, z: -3 })!
		expect(down.length).toBeGreaterThan(2)
	})
	it('吊籃一點上兩層；籃子在上面時，底下的人只能把它叫下來', () => {
		const room = town(4.7, -5.5)
		const p = room.players.a
		expect(submitBossBeat(room, 'a', { kind: 'device', device: 'basket' }, 1)).toBeTruthy()
		expect([levelAt(def, p), p.ap]).toEqual([2, 5])
		Object.assign(p, { x: 4.7, z: -5.5 })
		submitBossBeat(room, 'a', { kind: 'device', device: 'basket' }, 5000)
		expect([levelAt(def, p), p.ap]).toEqual([0, 4])
		submitBossBeat(room, 'a', { kind: 'device', device: 'basket' }, 9000)
		expect([levelAt(def, p), p.ap]).toEqual([2, 3])
	})
	it('從橋上放下濕布，砸在石階口的鏈主頭上，地上一灘水', () => {
		const room = town(0, -6.8)
		const chief = room.foes[0]
		Object.assign(chief, { x: 0, z: -4.9 })
		const hp = chief.hp
		submitBossBeat(room, 'a', { kind: 'device', device: 'laundry' }, 1)
		expect(chief.hp).toBe(hp - 30)
		expect(room.surfaces.some((s) => s.kind === 'water' && dist(s, chief) < 2)).toBe(true)
	})
	it('鏈主把正上方橋上的人也拖得下來，落在街上會摔傷', () => {
		const room = town(0, -6.8)
		const chief = room.foes[0]
		const p = room.players.a
		Object.assign(chief, { x: 0.4, z: -6 })
		// 這一回合只有他出手，瞄的就是橋上
		for (const f of room.foes.slice(1)) Object.assign(f, { hp: 0, candidates: null })
		const here = [{ type: 'disc' as const, ...BRIDGE, r: 1.5 }]
		Object.assign(chief, { move: 'haul', candidates: [here, here], hidden: undefined })
		const hp = p.hp
		submitBossBeat(room, 'a', { kind: 'end' }, 1)
		for (let t = 1000; t < 90_000 && levelAt(def, p); t += 250) bossTick(room, t)
		expect(levelAt(def, p)).toBe(0)
		expect(hp - p.hp).toBeGreaterThan(16)
	})
	it('後半場高橋上也有弩線，只打橋上的人', () => {
		const above = OLDTOWN_LAYOUTS[1].traps!.find((t) => t.id === 'above')!
		const trap = trapOf(above)
		expect(trap.strikes({ ...BRIDGE, level: 3 }, [])).toBe(true)
		expect(trap.strikes({ ...BRIDGE, level: 0 }, [])).toBe(false)
	})
})
