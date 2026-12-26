// 開場與事件兩個零件：挑哪一種開場、條件怎麼組合、預兆一定比事情早一回合
import { describe, expect, it } from 'vitest'
import { Tumble } from '../src/rules/arenaChanges.js'
import {
	ENCOUNTERS,
	joinBossRoom,
	newBossRoom,
	settleArena,
	startBossMatch,
} from '../src/rules/battle.js'
import type { Encounter } from '../src/rules/bossdata.js'
import {
	advance,
	After,
	All,
	Aloft,
	Any,
	Chance,
	Cue,
	DeviceUsed,
	type EventLog,
	FewLeft,
	FoeBelow,
	FromTurn,
	HeroBelow,
	omensIn,
	type Plight,
	type StageEvent,
	Trodden,
} from '../src/rules/events.js'
import { OLDTOWN_FIGHT, OLDTOWN_OPENINGS } from '../src/rules/bosses/goblins.js'
import { Always, FRESH, type Opening, Remembered, Shuffled } from '../src/rules/openings.js'
import { plot } from '../src/rules/outline.js'

const opening = (id: string): Opening => ({ id, start: [{ x: 0, z: 0 }] })
const [A, B, C] = ['a', 'b', 'c'].map(opening)

describe('開場', () => {
	it('第一次來、輸過、打贏之後各不相同', () => {
		const casting = new Remembered(A, B, C)
		expect(casting.pick(FRESH, 0.9).id).toBe('a')
		expect(casting.pick({ won: 0, lost: 2 }, 0.9).id).toBe('b')
		expect(casting.pick({ won: 1, lost: 2 }, 0.2).id).toBe('c')
		expect(casting.pick({ won: 1, lost: 2 }, 0.8).id).toBe('a')
	})
	it('隨機的每一種都抽得到', () => {
		const casting = new Shuffled([A, B, C])
		expect([0, 0.5, 0.999, 1].map((k) => casting.pick(FRESH, k).id)).toEqual(['a', 'b', 'c', 'c'])
	})
})

const scene = (over: Partial<Plight> = {}): Plight => ({
	turn: 1,
	heroes: [{ x: 0, z: 0, hp: 50, maxHp: 100 }],
	foeLeft: () => 1,
	standing: 3,
	opening: '',
	used: () => false,
	layout: '',
	since: () => null,
	roll: 0.5,
	...over,
})

describe('條件', () => {
	const met = (cue: Cue, over: Partial<Plight> = {}) => cue.met(scene(over))
	it('各自看得到自己要的局勢', () => {
		expect(met(new FromTurn(2))).toBe(false)
		expect(met(new FromTurn(2), { turn: 3 })).toBe(true)
		expect(met(new FoeBelow('x', 0.5), { foeLeft: () => 0.4 })).toBe(true)
		expect(met(new FoeBelow('x', 0.5), { foeLeft: () => null })).toBe(false)
		expect(met(new FewLeft(2))).toBe(false)
		expect(met(new HeroBelow(0.6))).toBe(true)
		expect(met(new DeviceUsed('d'), { used: (id) => id === 'd' })).toBe(true)
		expect(met(new After('e', 2), { since: () => 1 })).toBe(false)
		expect(met(new After('e', 2), { since: () => 2 })).toBe(true)
		expect(met(new Chance(0.4))).toBe(false)
	})
	it('大家都躲在高處：看幾層樓高、幾成的人', () => {
		const up = (...levels: number[]) => ({
			heroes: levels.map((level) => ({ x: 0, z: 0, hp: 9, maxHp: 9, level })),
		})
		expect(met(new Aloft(2), up(3, 0))).toBe(true)
		expect(met(new Aloft(2), up(3, 0, 0))).toBe(false)
		expect(met(new Aloft(2), up(1, 1))).toBe(false)
		expect(met(new Aloft(2), up())).toBe(false)
		expect(met(new Aloft(2))).toBe(false)
	})
	it('踩進不是長方形的地也算', () => {
		const wedge = plot([
			[-1, -1],
			[1, -1],
			[-1, 1],
		])
		expect(met(new Trodden([wedge]), { heroes: [{ x: -0.5, z: -0.5, hp: 1, maxHp: 1 }] })).toBe(
			true,
		)
		expect(met(new Trodden([wedge]), { heroes: [{ x: 0.8, z: 0.8, hp: 1, maxHp: 1 }] })).toBe(false)
	})
	it('可以組合，也可以現場加一種新的', () => {
		class Odd extends Cue {
			met({ turn }: Plight) {
				return turn % 2 === 1
			}
		}
		const cue = new All(new Odd(), new Any(new FromTurn(5), new HeroBelow(0.9)))
		expect(met(cue)).toBe(true)
		expect(met(cue, { turn: 2 })).toBe(false)
	})
})

describe('事件', () => {
	const events: StageEvent[] = [
		{ id: 'one', when: new FromTurn(2), then: [] },
		{ id: 'two', when: new After('one'), hold: new FewLeft(2), then: [] },
	]
	const run = (turn: number, log: EventLog, standing = 3) =>
		advance(events, log, () =>
			scene({
				turn,
				standing,
				since: (id) => (log[id]?.done === undefined ? null : turn - log[id].done!),
			}),
		)
	it('先有預兆，下一回合才發生；等得到人少才來，而且只來一次', () => {
		const t1 = run(1, {})
		expect([t1.log, t1.due]).toEqual([{}, []])
		const t2 = run(2, t1.log)
		expect([omensIn(t2.log), t2.due]).toEqual([['one'], []])
		const t3 = run(3, t2.log)
		expect(t3.due.map((e) => e.id)).toEqual(['one'])
		const t4 = run(4, t3.log)
		expect(omensIn(t4.log)).toEqual(['two'])
		const t5 = run(5, t4.log)
		expect([omensIn(t5.log), t5.due]).toEqual([['two'], []])
		const t6 = run(6, t5.log, 2)
		expect(t6.due.map((e) => e.id)).toEqual(['two'])
		expect(run(7, t6.log, 1).due).toEqual([])
	})
})

describe('接到一場真的戰鬥', () => {
	const base = ENCOUNTERS.oldtown
	const high: Opening = {
		id: 'high',
		start: base.start,
		foes: {
			bolter: { at: { x: -7, z: -5.6 }, perch: 3 },
			left: { absent: true },
			chief: { facing: Math.PI },
		},
	}
	const play = (over: Partial<Encounter>, body: () => void) => {
		ENCOUNTERS.oldtown = { ...base, ...over }
		try {
			body()
		} finally {
			ENCOUNTERS.oldtown = base
		}
	}
	const open = () => {
		const room = newBossRoom('oldtown')
		startBossMatch(room, { uid: 'a', name: 'a' }, 0)
		return room
	}
	const foe = (room: ReturnType<typeof open>, id: string) => room.foes.find((f) => f.id === id)!

	it('站在高處的不走、還沒到的不在、背對著的沒回頭', () => {
		play({ casting: new Always(high) }, () => {
			const room = open()
			expect(room.opening).toBe('high')
			expect(foe(room, 'bolter')).toMatchObject({ y: 3, perched: true, x: -7 })
			expect(foe(room, 'left')).toMatchObject({ absent: true, hp: 0 })
			expect(foe(room, 'chief').facing).toBe(Math.PI)
		})
	})
	it('摔下來：掉血、落地、下一回合出不了手', () => {
		const events: StageEvent[] = [
			{ id: 'slip', when: new FromTurn(1), then: [new Tumble('bolter', 0.2, 'below')] },
		]
		play(
			{
				casting: new Always(high),
				events,
				marks: { ...base.marks, below: [{ x: -4.6, z: -3.4 }] },
			},
			() => {
				const room = open()
				settleArena(room, 1)
				expect(omensIn(room.events)).toEqual(['slip'])
				expect(foe(room, 'bolter').perched).toBe(true)
				const was = foe(room, 'bolter').hp
				room.turnNo += 1
				settleArena(room, 2)
				const down = foe(room, 'bolter')
				expect(down.perched ?? down.y).toBeUndefined()
				expect(down.hp).toBeLessThan(was)
				expect(down.stunned).toBe(room.turnNo + 1)
			},
		)
	})
	it('賴在天橋上，鷹架會被扯垮；已經垮了就不再垮一次', () => {
		const was = ENCOUNTERS.oldtown
		ENCOUNTERS.oldtown = { ...OLDTOWN_FIGHT, casting: new Always(OLDTOWN_OPENINGS.DOOR) }
		try {
			const r = newBossRoom('oldtown')
			joinBossRoom(r, { uid: 'a', name: 'a' })
			startBossMatch(r, { uid: 'a', name: 'a' }, 0)
			Object.assign(r.players.a, { x: -5, z: -6.8 })
			const shake = OLDTOWN_FIGHT.events!.find((e) => e.id === 'shake')!
			const pull = () => {
				r.turnNo += 2
				r.events = Object.fromEntries(
					OLDTOWN_FIGHT.events!.map(({ id }) =>
						id === shake.id ? [id, { omen: 1 }] : [id, { omen: 0, done: 0 }],
					),
				)
				settleArena(r, 0)
			}
			pull()
			expect([r.layout, r.looming?.layout]).toEqual(['slow', 'fast'])
			// 先繃緊，下一回合才垮
			pull()
			expect(r.layout).toBe('fast')
			pull()
			expect(r.looming).toBeUndefined()
		} finally {
			ENCOUNTERS.oldtown = was
		}
	})
	it('沒有寫開場與事件的場地，房間裡不多任何東西', () => {
		const room = newBossRoom('hall')
		for (const key of ['opening', 'events', 'pasts']) expect(room).not.toHaveProperty(key)
	})
})
