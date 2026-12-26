import { describe, expect, it } from 'vitest'
import {
	ENCOUNTERS,
	bossTick,
	type BossRoomState,
	joinBossRoom,
	lessonOf,
	LESSON_REST_MS,
	newBossRoom,
	publicBossView,
	setBossBots,
	startBossMatch,
	submitBossBeat,
	leadFoe,
} from '../src/rules/battle.js'
import { enter, exit } from '../server/rooms.js'

const ME = 'p0'
let now = 0
function start(): BossRoomState {
	now = 1000
	const r = newBossRoom('sentinel')
	joinBossRoom(r, { uid: ME, name: 'A' })
	startBossMatch(r, { uid: ME, name: 'A' }, now)
	return r
}
const strike = (r: BossRoomState, qte = 'good', card = 'steady') =>
	submitBossBeat(r, ME, { kind: 'attack', card, qte }, (now += 500)).accepted
/** 等守衛出手，再用 mode 全接；off 是按偏多少毫秒 */
function guard(r: BossRoomState, mode: string, off = 0) {
	bossTick(r, (now += LESSON_REST_MS))
	expect(r.phase).toBe('boss_turn')
	const hits = r.pendingHits[ME].hits
	now += hits[hits.length - 1] + 200
	const inputs = hits.map((h) => ({ at: h + off, mode }))
	return submitBossBeat(r, ME, { kind: 'defend', inputs }, now).accepted
}
const at = (r: BossRoomState) => `${lessonOf(r)?.id}${r.lesson?.guided ? '?' : ''}`
/** 一路做對，停在某一課 */
function upTo(id: string) {
	const r = start()
	for (let i = 0; lessonOf(r)?.id !== id && i < 20; i++) {
		const l = lessonOf(r)!
		if (l.side === 'act') strike(r)
		else guard(r, l.modes[0])
	}
	expect(at(r)).toBe(id + '?')
	return r
}

describe('第一關教學', () => {
	it('從頭到尾做對：每課示範、實做各一次，最後用反擊打倒守衛', () => {
		const r = start()
		const seen = [at(r)]
		while (r.status === 'playing' && seen.length < 20) {
			const l = lessonOf(r)!
			if (l.side === 'act') strike(r)
			else guard(r, l.modes[0])
			if (r.status === 'playing') seen.push(at(r))
		}
		const each = ['strike', 'parry', 'dodge', 'feint', 'counter']
		expect(seen).toEqual(each.flatMap((x) => [x + '?', x]))
		expect(r.winner).toBe('village')
		expect(r.lastDefense?.counterTriggered).toBe(true)
	})
	it('守衛的血量只看進度', () => {
		const r = start()
		expect(strike(r, 'perfect')).toBe(true)
		expect(leadFoe(r).hp).toBe(270)
		strike(r, 'miss')
		expect(leadFoe(r).hp).toBe(300)
	})
	it.each(['parry', 'dodge', 'feint', 'counter'])('%s：沒接住就回到示範，不會死', (id) => {
		const r = upTo(id)
		guard(r, lessonOf(r)!.modes[0])
		expect(at(r)).toBe(id)
		for (let i = 0; i < 8; i++) {
			const seq = r.defenseSeq
			const turn = r.turnNo
			expect(guard(r, lessonOf(r)!.modes[0], 2000)).toBe(true)
			expect(at(r)).toBe(id + '?')
			expect(r.players[ME].downed).toBe(false)
			// 往回重來時編號仍要往前，畫面才認得是新的一回合
			expect(r.defenseSeq).toBe(seq + 1)
			expect(r.turnNo).toBe(turn + 1)
		}
	})
	it('下一次出手前補滿血', () => {
		const r = upTo('parry')
		guard(r, 'parry', 2000)
		expect(r.players[ME].hp).toBeLessThan(r.players[ME].maxHp)
		bossTick(r, (now += LESSON_REST_MS))
		expect(r.players[ME].hp).toBe(r.players[ME].maxHp)
	})
	it('只收正在教的操作', () => {
		const r = start()
		for (const kind of ['end', 'move', 'cast', 'defend', 'topple', 'rescue'])
			expect(submitBossBeat(r, ME, { kind, x: 0, z: 3, element: 'fire' }, now).accepted).toBe(false)
		expect(strike(r, 'good', 'power')).toBe(false)
		expect(r.turnNo).toBe(1)
		expect(strike(upTo('parry'))).toBe(false)
	})
	it('教閃避時按格擋不算', () => {
		const r = upTo('dodge')
		guard(r, 'parry')
		expect(at(r)).toBe('dodge?')
		expect(r.lastDefense?.totalHitsTaken).toBe(2)
	})
	it('假動作那一課固定有假動作，反擊那一課最後一下是重擊', () => {
		const f = upTo('feint')
		bossTick(f, (now += LESSON_REST_MS))
		expect(f.strike?.feintAt).toBeGreaterThan(f.strike!.hits[0])
		const c = upTo('counter')
		bossTick(c, (now += LESSON_REST_MS))
		expect(c.strike?.heavy).toEqual([false, false, true])
	})
	it('被假動作騙到就要重來，就算真刀有接住', () => {
		const r = upTo('feint')
		guard(r, 'parry')
		expect(at(r)).toBe('feint')
		bossTick(r, (now += LESSON_REST_MS))
		const { hits, feintAt } = r.strike!
		const inputs = [hits[0], feintAt! + 40, hits[1]].map((t) => ({ at: t, mode: 'parry' }))
		submitBossBeat(r, ME, { kind: 'defend', inputs }, (now += hits[1] + 200))
		expect(r.lastDefense?.totalHitsTaken).toBe(1)
		expect(at(r)).toBe('feint?')
	})
	it('停在示範裡多久都不會被代打', () => {
		const r = upTo('parry')
		bossTick(r, (now += LESSON_REST_MS))
		bossTick(r, (now += 600_000))
		expect(r.phase).toBe('boss_turn')
		expect(r.defendedUids).toEqual([])
	})
	it('只有一個人的位子，也不能帶 AI', () => {
		const r = newBossRoom('sentinel')
		joinBossRoom(r, { uid: ME, name: 'A' })
		expect(joinBossRoom(r, { uid: 'p1', name: 'B' })).toBe(false)
		expect(setBossBots(r, ME, 1)).toBe(false)
	})
	it('進度是純資料，看得到但看不到種子', () => {
		const view = publicBossView(upTo('dodge'))
		expect(JSON.parse(JSON.stringify(view)).lesson).toEqual({ step: 2, guided: true })
		expect(view).not.toHaveProperty('seed')
	})
	it('一般戰鬥沒有課程', () => {
		const r = newBossRoom()
		expect(r.bossId).toBe('herlan')
		expect(r.lesson).toBeUndefined()
	})
	it('關卡在開房時決定，沒指定或不認得的名字從第一站開始', () => {
		const who = { uid: 'x', name: 'x', send() {} }
		const go = (id: string, stage?: string) => {
			const room = enter(id, who, stage)!
			const boss = room.boss.bossId
			return { boss, close: () => exit(id, room, who, 0) }
		}
		const a = go('t-a', 'sentinel')
		const again = go('t-a', 'herlan')
		expect([a.boss, again.boss]).toEqual(['sentinel', 'sentinel'])
		const odd = [go('t-b', '__proto__'), go('t-c', 'nope'), go('t-d')]
		expect(odd.map((x) => x.boss)).toEqual(['oldtown', 'oldtown', 'oldtown'])
		for (const x of [a, ...odd]) x.close()
		expect(Object.keys(ENCOUNTERS)).toContain('sentinel')
	})
})
