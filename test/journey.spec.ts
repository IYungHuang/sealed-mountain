// 打贏之後往上走：順序照資料，沒做好的跳過；整隊的角色、裝備與 AI 隊友都帶著
import { describe, expect, it } from 'vitest'
import { type Client, act, enter } from '../server/rooms.js'
import {
	climbBossRoom,
	ENCOUNTERS,
	joinBossRoom,
	newBossRoom,
	nextStop,
	setBossBots,
	startBossMatch,
} from '../src/rules/battle.js'
import { Ascent, TOWER } from '../src/rules/journey.js'

const A = { uid: 'a', name: '甲' }

function won(stage: string) {
	const room = newBossRoom(stage)
	joinBossRoom(room, A)
	joinBossRoom(room, { uid: 'b', name: '乙' })
	setBossBots(room, 'a', 1)
	room.players.a.hero = 2
	startBossMatch(room, A, 0)
	room.status = 'finished'
	room.winner = 'village'
	return room
}

describe('往上走', () => {
	it('照順序，還沒做好的跳過，最後一站與不在路上的沒有下一站', () => {
		const way = new Ascent(['x', 'y', 'z'].map((stage) => ({ stage, floor: stage })))
		expect(way.after('x', () => true)?.stage).toBe('y')
		expect(way.after('x', (s) => s !== 'y')?.stage).toBe('z')
		expect(way.after('z', () => true)).toBeNull()
		expect(way.after('別處', () => true)).toBeNull()
	})
	it('從第一站一路走得到底，每一站都登記過', () => {
		const seen = [TOWER.first.stage]
		for (let s = nextStop({ bossId: seen[0] }); s; s = nextStop({ bossId: s.stage })) {
			expect(ENCOUNTERS).toHaveProperty(s.stage)
			seen.push(s.stage)
		}
		expect(new Set(seen).size).toBe(seen.length)
		expect(seen.slice(0, 2)).toEqual(['oldtown', 'hall'])
		expect(seen.at(-1)).toBe('well')
	})
	it('換到下一層：隊伍原班人馬，敵人換新，回到大廳', () => {
		const room = won('hall')
		const seats = [...room.seatOrder]
		expect(climbBossRoom(room, 'a')).toBe(true)
		expect(room.bossId).toBe('quarters')
		expect(room.status).toBe('lobby')
		expect(room.seatOrder).toEqual(seats)
		expect(room.players.a.hero).toBe(2)
		expect(startBossMatch(room, A, 0)).toBe(true)
		expect(room.foes.map((f) => f.id)).toEqual(ENCOUNTERS.quarters.foes.map((f) => f.id))
		expect(room.players.a.hp).toBe(room.players.a.maxHp)
	})
	it('輸了、還在打、不在隊伍裡，都不能走；最後一站也沒得走', () => {
		const room = won('hall')
		expect(climbBossRoom(room, '路人')).toBe(false)
		room.winner = 'boss'
		expect(climbBossRoom(room, 'a')).toBe(false)
		room.winner = 'village'
		room.status = 'playing'
		expect(climbBossRoom(room, 'a')).toBe(false)
		expect(climbBossRoom(won('well'), 'a')).toBe(false)
	})
	it('兩個人同時按，只往上一層', () => {
		const sent: string[] = [],
			me = (uid: string): Client => ({ uid, name: uid, send: (m) => sent.push(m) })
		const [p, q] = [me('p'), me('q')]
		const room = enter('journey-test', p, 'hall')!
		enter('journey-test', q)
		for (const c of [p, q]) act(room, c, 'join', {})
		act(room, p, 'start', {})
		room.boss.status = 'finished'
		room.boss.winner = 'village'
		expect(act(room, p, 'climb', {}).ok).toBe(true)
		expect(act(room, q, 'climb', {}).ok).toBe(false)
		expect(JSON.parse(sent.at(-1)!).tugBoss.bossId).toBe('quarters')
	})
})
