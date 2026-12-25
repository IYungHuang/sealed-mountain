// 一場分成幾幕：怎樣換幕、誰進場、換幕時什麼東西要作廢
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { Reshape, Rise } from '../src/rules/arenaChanges.js'
import {
	type BossRoomState,
	bossTick,
	ENCOUNTERS,
	joinBossRoom,
	livingFoes,
	newBossRoom,
	startBossMatch,
	submitBossBeat,
	wearOf,
	WHIFF_MS,
} from '../src/rules/battle.js'
import { stepBossBots } from '../src/rules/battleBot.js'
import type { Encounter, FoeDef } from '../src/rules/bossdata.js'
import { DefeatAll, DefeatLeader } from '../src/rules/goals.js'

const smack: FoeDef['moves'][number] = {
	id: 'smack',
	name: '打',
	hitOffsetsMs: [900],
	dmg: 5,
	aim: () => [[{ type: 'ring', from: 0, to: 40 }], [{ type: 'ring', from: 0, to: 40 }]],
}
const LONER: FoeDef = {
	id: 'loner',
	name: '獨行',
	hp: [100, 100, 100, 100],
	power: [1, 1, 1, 1],
	turn: 0.4,
	body: 0.8,
	near: 4,
	foot: 0.8,
	reach: 6,
	moves: [smack],
	phases: [
		{ below: 1, moves: ['smack'], reach: 0, quick: 0, patience: 9000 },
		{ below: 0.5, moves: ['smack'], reach: 0, quick: 0, patience: 9000 },
		{ below: 1, gated: true, moves: ['smack'], reach: 0, quick: 0, patience: 9000 },
	],
}
const HULK: FoeDef = {
	...LONER,
	id: 'hulk',
	name: '巨像',
	wedged: true,
	phases: [LONER.phases[0]],
}
const FULL = [{ id: 'all', at: { x0: -5, x1: 5, z0: -5, z1: 8 } }]
const HALF = [{ id: 'fore', at: { x0: -5, x1: 5, z0: 0, z1: 8 } }]
const PLAY: Encounter = {
	id: 'acts',
	name: '三幕',
	floor: [FULL[0].at],
	zones: [],
	start: [
		{ x: 0, z: 3 },
		{ x: 2, z: 3 },
	],
	props: [],
	marks: { stand: [{ x: 0, z: 1 }] },
	layouts: [
		{ id: 'whole', decks: FULL },
		{ id: 'half', decks: HALF },
	],
	acts: [
		{ id: 'one', goal: new DefeatLeader('a') },
		{
			id: 'two',
			goal: new DefeatAll(),
			enter: [new Reshape('half'), new Rise('b', 0), new Rise('a', 1, 0.6, 'stand')],
			curtain: 5000,
		},
		{ id: 'three', goal: new DefeatLeader('a'), enter: [new Rise('a', 2, 0.4)] },
	],
	foes: [
		{ id: 'a', foe: LONER, at: { x: 0, z: -2 } },
		{ id: 'b', foe: HULK, at: { x: 0, z: -7 }, absent: true },
	],
}
beforeAll(() => {
	ENCOUNTERS[PLAY.id] = PLAY
})
afterAll(() => {
	delete ENCOUNTERS[PLAY.id]
})

const T0 = 1_000_000
function open(...uids: string[]): BossRoomState {
	const room = newBossRoom(PLAY.id)
	for (const uid of uids) joinBossRoom(room, { uid, name: uid })
	startBossMatch(room, { uid: uids[0], name: uids[0] }, T0)
	return room
}
const at = (room: BossRoomState, id: string) => room.foes.find((f) => f.id === id)!
/** 讓牠只剩一點血，再由玩家補一刀 */
function finish(room: BossRoomState, id: string, now: number): void {
	at(room, id).hp = 1
	const foe = at(room, id)
	const p = room.players.p1
	Object.assign(p, { x: Math.min(4, foe.x + 1.5), z: Math.max(foe.z + 1.6, 0.3), ap: 4 })
	expect(
		submitBossBeat(room, 'p1', { kind: 'attack', card: 'steady', foe: id }, now).accepted,
	).toBe(true)
}

describe('幕', () => {
	it('還沒到場的不在場上：打不到、不擋路、不出手', () => {
		const room = open('p1')
		expect(at(room, 'b')).toMatchObject({ absent: true, hp: 0, candidates: null })
		expect(livingFoes(room).map((f) => f.id)).toEqual(['a'])
	})

	it('打倒第一幕的主角不算贏，大家從新的回合接著打', () => {
		const room = open('p1', 'p2')
		finish(room, 'a', T0 + 100)
		expect(room).toMatchObject({ status: 'playing', act: 1, phase: 'player_turn', turnNo: 2 })
		expect(room).toMatchObject({ layout: 'half', strike: null, queue: [], actedUids: [] })
		expect(at(room, 'a')).toMatchObject({ hp: 60, maxHp: 60, stage: 1, x: 0, z: 1, statuses: [] })
		expect(at(room, 'b')).toMatchObject({ hp: 100, stage: 0, x: 0, z: -7 })
		expect(at(room, 'b').absent).toBeUndefined()
		for (const f of livingFoes(room)) expect(f.candidates).not.toBeNull()
	})

	it('一刀打得再重也只換一幕，血不會跨幕扣，也打不進下一幕的階段', () => {
		const room = open('p1')
		at(room, 'a').hp = 1
		at(room, 'a').stage = 1
		finish(room, 'a', T0 + 100)
		expect(room.act).toBe(1)
		expect(at(room, 'a').hp).toBe(60)
		at(room, 'a').hp = 10
		expect(wearOf(room, at(room, 'a'))).toBeGreaterThan(1)
		expect(wearOf(room, at(room, 'a'))).toBeLessThan(2)
		finish(room, 'a', T0 + 9000)
		expect(at(room, 'a').stage).toBe(1)
	})

	it('第二幕要兩個都倒；最後一幕打完才算贏', () => {
		const room = open('p1')
		finish(room, 'a', T0 + 100)
		finish(room, 'a', T0 + 9000)
		expect(room).toMatchObject({ act: 1, status: 'playing' })
		at(room, 'b').hp = 1
		Object.assign(at(room, 'b'), { x: 0, z: 0 })
		finish(room, 'b', T0 + 9100)
		expect(room).toMatchObject({ act: 2, status: 'playing' })
		expect(at(room, 'a')).toMatchObject({ hp: 40, stage: 2, raged: true })
		expect(at(room, 'b').hp).toBe(0)
		finish(room, 'a', T0 + 20_000)
		expect(room).toMatchObject({ status: 'finished', winner: 'village' })
	})

	it('在牠出手時被反擊打倒，一樣換幕', () => {
		const room = open('p1')
		at(room, 'a').hp = 1
		submitBossBeat(room, 'p1', { kind: 'end' }, T0 + 100)
		const hit = room.strike!.hits[0]
		submitBossBeat(
			room,
			'p1',
			{ kind: 'defend', inputs: [{ at: hit, mode: 'parry' }] },
			T0 + 100 + hit + 50,
		)
		expect(room).toMatchObject({ act: 1, phase: 'player_turn', strike: null, swung: [] })
	})

	it('回合收尾時被燒死，一樣換幕', () => {
		const room = open('p1')
		Object.assign(at(room, 'a'), { hp: 1, statuses: [{ id: 'burning', left: 3 }] })
		submitBossBeat(room, 'p1', { kind: 'end' }, T0 + 100)
		const done = T0 + 100 + room.strike!.hits[0] + WHIFF_MS + 50
		submitBossBeat(room, 'p1', { kind: 'defend', inputs: [] }, done)
		expect(room).toMatchObject({ act: 1, phase: 'player_turn' })
		expect(at(room, 'a').hp).toBe(60)
	})

	it('演出還沒完：敵人不蓄力，AI 不動', () => {
		const room = open('p1')
		finish(room, 'a', T0)
		expect(room.curtain).toBe(T0 + 5000)
		bossTick(room, T0 + 4900)
		expect(at(room, 'a').charge).toBe(0)
		expect(stepBossBots(room, T0 + 4900)).toBe(false)
		bossTick(room, T0 + 7000)
		expect(at(room, 'a').charge).toBeGreaterThan(0)
	})

	it('兩邊同時倒下就是輸，不換幕', () => {
		const room = open('p1')
		const p = room.players.p1
		Object.assign(at(room, 'a'), { hp: 1, statuses: [{ id: 'burning', left: 3 }] })
		p.hp = 6
		room.surfaces = [{ id: 1, kind: 'fire', x: p.x, z: p.z, r: 1.5, high: false, left: 3, by: '' }]
		submitBossBeat(room, 'p1', { kind: 'end' }, T0 + 100)
		const done = T0 + 100 + room.strike!.hits[0] + WHIFF_MS + 50
		submitBossBeat(room, 'p1', { kind: 'defend', inputs: [] }, done)
		expect(p.downed).toBe(true)
		expect(room).toMatchObject({ act: 0, status: 'finished', winner: 'boss' })
	})

	it('重開一場回到第一幕', () => {
		const room = open('p1')
		finish(room, 'a', T0)
		room.status = 'finished'
		startBossMatch(room, { uid: 'p1', name: 'p1' }, T0 + 20_000)
		expect(room).toMatchObject({ act: 0, layout: 'whole' })
		expect(room.curtain).toBeUndefined()
		expect(at(room, 'b').absent).toBe(true)
	})
})
