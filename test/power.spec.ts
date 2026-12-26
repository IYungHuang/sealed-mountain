// 動力：水車一停，靠它的弩線、拉鏈與升降跟著停；敵人會去重開，被扯壞的閘就再也關不了
import { beforeEach, describe, expect, it } from 'vitest'
import { dist } from '../src/rules/arena.js'
import {
	type BossRoomState,
	bossTick,
	devicesIn,
	joinBossRoom,
	newBossRoom,
	startBossMatch,
	submitBossBeat,
	trapsDue,
	trapWaits,
} from '../src/rules/battle.js'
import { MILL } from '../src/rules/arenas/oldtown.js'
import { OLDTOWN_FIGHT } from '../src/rules/bosses/goblins.js'

const ROPE = OLDTOWN_FIGHT.powers![0].rope!
let room: BossRoomState
const me = () => room.players.a
const use = (device: string, now = 1) => submitBossBeat(room, 'a', { kind: 'device', device }, now)
/** 跑到下一個我方回合 */
function nextTurn(): void {
	const was = room.turnNo
	const from = room.phaseStartedAt
	for (let t = from; room.turnNo === was && room.status === 'playing'; t += 500) {
		// 沒有上限的話，回合卡住時整組測試會跟著卡死，看不出是哪裡壞
		if (t > from + 600_000) throw new Error('這一回合沒有自己結束')
		bossTick(room, t)
	}
}
beforeEach(() => {
	room = newBossRoom('oldtown')
	joinBossRoom(room, { uid: 'a', name: 'A' })
	startBossMatch(room, { uid: 'a', name: 'A' }, 0)
	Object.assign(me(), {
		x: 4.4,
		z: -2,
		from: { x: 4.4, z: -2 },
		ap: 6,
		spare: 0,
		hp: 999,
		maxHp: 999,
	})
})

describe('關水閘', () => {
	it('弩線不射，節拍照數；再拉一次就恢復', () => {
		expect(trapsDue(room).map((t) => t.id)).toEqual(['bridge'])
		expect(use('sluice')).toBeTruthy()
		expect([trapsDue(room), trapWaits(room)]).toEqual([[], {}])
		use('sluice', 5000)
		expect(trapsDue(room).map((t) => t.id)).toEqual(['bridge'])
		expect(room.still).toBeUndefined()
	})
	it('漫出來的水積在街上', () => {
		use('sluice')
		expect(
			room.surfaces.some((s) => s.kind === 'water' && dist(s, { x: 3.2, z: -2.4 }) < 1.5),
		).toBe(true)
	})
	it('拉鏈沒有張力，拉不動；吊籃改用人力，貴一點', () => {
		const cost = () => devicesIn(room).find((d) => d.id === 'basket')!.cost
		expect(cost()).toBe(1)
		use('sluice')
		expect(cost()).toBe(2)
		Object.assign(me(), { x: -2.6, z: 2.6 })
		expect(use('chain-bridge', 5000)?.accepted).toBe(false)
	})
})

describe('敵人去重開', () => {
	it('拾荒鬼走過去拉，那一回合的箭還是不射，之後才恢復', () => {
		use('sluice')
		Object.assign(me(), { x: -0.9, z: 7.6 })
		const tugging = () => room.foes.find((f) => f.hp > 0 && f.move === 'tug')
		let pulled = 0
		for (let i = 0; i < 8 && room.still; i++) {
			const by = tugging()
			if (by) expect(dist(by, ROPE)).toBeLessThan(1.8)
			nextTurn()
			if (by) pulled++
			// 拉的那一回合箭沒有射
			if (!room.still) expect(room.lastDefense?.shot).toBeUndefined()
		}
		expect([pulled > 0, room.still]).toEqual([true, undefined])
	})
	it('拾荒鬼都倒了，閘就一直關著；鏈主不會自己去開', () => {
		use('sluice')
		Object.assign(me(), { x: -0.9, z: 7.6 })
		for (const f of room.foes) if (f.id !== 'chief') Object.assign(f, { hp: 0, candidates: null })
		for (let i = 0; i < 4; i++) nextTurn()
		expect(room.still).toEqual([MILL])
	})
})

it('後半場先看到鏈子繃緊，隔一回合鷹架才垮、閘板才被扯掉', () => {
	use('sluice')
	Object.assign(room.foes[0], { hp: Math.floor(room.foes[0].maxHp * 0.4), stage: 1 })
	nextTurn()
	expect([room.layout, room.looming]).toEqual(['slow', { layout: 'fast', by: 'chief' }])
	nextTurn()
	expect(room.looming).toBeUndefined()
	expect([room.layout, room.still]).toEqual(['fast', undefined])
	expect(devicesIn(room).some((d) => d.id === 'sluice')).toBe(false)
})
