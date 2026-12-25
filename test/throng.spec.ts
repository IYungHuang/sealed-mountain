// 群眾戰：只有提燈的算數，燈會傳，倒下的會再站起來，傳完了才輪到排第一的人
import { describe, expect, it } from 'vitest'
import { AT_QUEUE, inLine } from '../src/rules/arenas/queue.js'
import {
	bearerOf,
	discerns,
	ENCOUNTERS,
	joinBossRoom,
	meritOf,
	newBossRoom,
	startBossMatch,
} from '../src/rules/battle.js'
import { LampsPassed } from '../src/rules/goals.js'
import { Queue, type Relay } from '../src/rules/throng.js'
import { MOST_RIVALS } from '../client/game/terrain.js'

const queue = new Queue({
	front: 'front',
	hands: [2, 3, 4, 4],
	surge: 2,
	glow: 2.4,
	rest: 2,
	share: 0.7,
	lag: 5000,
})
const line = (...hp: number[]) =>
	hp.map((h, i) => ({ id: i ? `w${i}` : 'front', hp: h, x: 0, z: i }))
const relay = (over: Partial<Relay> = {}): Relay => ({ bearer: 'w4', passed: 0, held: 0, ...over })
const HERO = [{ x: 0, z: 6 }]

describe('隊伍怎麼傳燈', () => {
	it('最後面的先提；倒了就傳給離得最近、還站著的那一個，輪不到排第一的', () => {
		expect(queue.first(line(1, 1, 1, 1, 1))).toBe('w4')
		expect(queue.heir(line(1, 1, 1, 1, 0), { x: 0, z: 4 })).toBe('w3')
		expect(queue.heir(line(1, 1, 0, 0, 0), { x: 0, z: 4 })).toBe('w1')
		expect(queue.heir(line(1, 0, 0, 0, 0), { x: 0, z: 4 })).toBe(null)
	})
	it('提燈的一定在動手的人裡；拖得越久越多人圍上來，但有上限', () => {
		const all = line(1, 1, 1, 1, 1, 1, 1)
		expect(queue.duty(all, relay({ bearer: 'w1' }), HERO)).toEqual(['w1', 'w6'])
		expect(queue.duty(all, relay({ held: 1 }), HERO)).toHaveLength(3)
		expect(queue.duty(all, relay({ held: 9 }), HERO)).toHaveLength(4)
	})
	it('排第一的人輪到他之前不動也不出手', () => {
		expect(queue.duty(line(1, 0, 0, 0, 1), relay(), HERO)).toEqual(['w4'])
		expect(queue.still('front', relay())).toBe(true)
		expect(queue.still('front', relay({ last: true }))).toBe(false)
	})
	it('燈傳夠次數才過關', () => {
		const goal = new LampsPassed([3, 3, 4, 4])
		expect(goal.met([], relay({ passed: 2 }), 1)).toBe(false)
		expect(goal.met([], relay({ passed: 3 }), 1)).toBe(true)
		expect(goal.met([], relay({ passed: 3 }), 4)).toBe(false)
	})
})

describe('第 14 層的隊伍', () => {
	const room = (party: number) => {
		const r = newBossRoom('queue'),
			uids = ['a', 'b', 'c', 'd'].slice(0, party)
		for (const uid of uids) joinBossRoom(r, { uid, name: uid })
		startBossMatch(r, { uid: 'a', name: 'a' }, 0)
		return r
	}
	it('一人六個，四個人十二個；排第一的永遠都在', () => {
		for (const party of [1, 2, 3, 4]) {
			const { foes } = room(party)
			expect(foes).toHaveLength(inLine(party))
			expect(foes[0].id).toBe('front')
			for (const [i, f] of foes.entries()) expect(f).toMatchObject(AT_QUEUE[i])
		}
		expect(inLine(4)).toBe(AT_QUEUE.length)
	})
	it('提著燈的看得清楚，打他也最划算', () => {
		const r = room(1),
			lit = bearerOf(r)!
		expect(discerns(r, lit)).toBe(true)
		for (const f of r.foes) if (f !== lit) expect(meritOf(r, f)).toBeLessThan(meritOf(r, lit))
	})
	it('同時預告的人數，地上畫得下', () => {
		for (const { throng } of Object.values(ENCOUNTERS)) {
			if (!throng) continue
			const all = Array.from({ length: 20 }, (_, i) => ({ id: `m${i}`, hp: 1, x: 0, z: i })),
				most = throng.duty(all, relay({ bearer: 'm3', held: 99 }), [
					...HERO,
					...HERO,
					...HERO,
					...HERO,
				])
			expect(most.length - 1).toBeLessThanOrEqual(MOST_RIVALS)
		}
	})
})
