// 多層的地：疊上去的平台一層一層爬，敵人搆得到哪一層，拖下來會不會摔傷
import { describe, expect, it } from 'vitest'
import { findPath } from '../src/rules/arena.js'
import { newBossRoom, ENCOUNTERS, hitsAt, joinBossRoom, planMove } from '../src/rules/battle.js'
import { startBossMatch, isNear, heightAt, levelAt } from '../src/rules/battle.js'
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
