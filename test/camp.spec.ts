// 全隊倒下之後在最近的營火醒來，再走過去打一次；路上沒有營火的關卡照舊原地重打
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { act, enter, type Room, useVault } from '../server/rooms.js'
import { MemoryVault } from '../server/vault.js'
import { campOf, ENCOUNTERS } from '../src/rules/battle.js'
import { STRINGER_FIGHT } from '../src/rules/bosses/stringer.js'
import { AREAS } from '../src/rules/walk/index.js'

const person = (uid: string) => {
	const got: any[] = []
	return { uid, name: uid, got, send: (m: string) => void got.push(JSON.parse(m)) }
}
const { flue } = AREAS
const lose = (room: Room) => Object.assign(room.boss, { status: 'finished', winner: 'boss' })
function party(id: string, stage: string, n = 1) {
	const all = Array.from({ length: n }, (_, i) => person(`${id}-${i}`)),
		room = enter(id, all[0], stage)!
	for (const p of all) {
		enter(id, p)
		act(room, p, 'join', {}, 0)
	}
	return { room, all }
}

describe('在營火醒來', () => {
	beforeAll(() => {
		useVault(new MemoryVault())
		ENCOUNTERS.well = STRINGER_FIGHT
	})
	afterAll(() => void delete ENCOUNTERS.well)

	it('每一處營火旁的四個位子都站得住，也走得到出口那一頭', () => {
		for (const area of Object.values(AREAS)) {
			if (!area.camp) continue
			expect(area.camp.spots).toHaveLength(4)
			for (const p of area.camp.spots) expect(area.stands(p), JSON.stringify(p)).toBe(true)
		}
		// 一步一步試，繞得過火與行囊
		for (const from of flue.camp!.spots) {
			const line = [from],
				seen = new Set<string>()
			let out = false
			for (let p = line.shift(); p && !out; p = line.shift()) {
				out = p.z < -28
				for (const [dx, dz] of [
					[0.3, 0],
					[-0.3, 0],
					[0, 0.3],
					[0, -0.3],
				]) {
					const q = { x: p.x + dx, z: p.z + dz },
						key = `${q.x.toFixed(1)},${q.z.toFixed(1)}`
					if (seen.has(key) || !flue.clear(p, q)) continue
					seen.add(key)
					line.push(q)
				}
			}
			expect(out).toBe(true)
		}
	})
	it.each(['start', 'reset'])(
		'輸了按 %s：全隊回到火邊，劇情不重演，再走到底就開得了打',
		(action) => {
			const { room, all } = party('camp-' + action, 'well', 2)
			act(room, all[0], 'bots', { count: 1 }, 0)
			act(room, all[0], 'start', {}, 0)
			const seats = [...room.boss.seatOrder]
			lose(room)
			expect(act(room, all[1], action, {}, 1000).ok).toBe(true)
			expect(room.boss).toMatchObject({ bossId: 'well', status: 'lobby', seatOrder: seats })
			const { walk } = all[0].got.at(-1)
			expect(walk.area).toBe('flue')
			expect(walk.past).toEqual(['barred', 'brass', 'roped', 'shaft', 'string'])
			all.forEach((p, i) => {
				const { x, z } = flue.camp!.spots[i]
				expect(walk.people[p.uid].slice(0, 2)).toEqual([x, z])
			})
			// 還沒走到，不能直接開打；重按也不會再醒一次
			expect(act(room, all[0], 'start', {}, 1000).ok).toBe(false)
			for (const p of all) {
				Object.assign(room.walk!.people[p.uid], { x: -1, z: -31.4, at: 3000 })
				act(room, p, 'step', { x: -1, z: -31.8, turn: 0 }, 4000)
			}
			expect(room.walk).toBeNull()
			expect(act(room, all[0], 'start', {}, 5000).ok).toBe(true)
		},
	)
	it('旁觀的人不能替隊伍決定；打贏了不會被送回火邊', () => {
		const { room, all } = party('camp-other', 'well'),
			other = person('camp-other-x')
		enter('camp-other', other)
		act(room, all[0], 'start', {}, 0)
		lose(room)
		expect(act(room, other, 'start', {}, 1000).ok).toBe(false)
		expect(act(room, other, 'reset', {}, 1000).ok).toBe(false)
		room.boss.winner = 'village'
		expect(act(room, all[0], 'reset', {}, 1000).ok).toBe(true)
		expect(room.walk).toBeNull()
	})
	it('來的路上沒有營火：照舊原地重打', () => {
		expect(campOf('quarters')).toBeNull()
		expect(campOf('不在路上')).toBeNull()
		const { room, all } = party('camp-none', 'quarters')
		act(room, all[0], 'start', {}, 0)
		lose(room)
		expect(act(room, all[0], 'start', {}, 1000).ok).toBe(true)
		expect(room.walk).toBeNull()
		expect(room.boss.status).toBe('playing')
	})
})
