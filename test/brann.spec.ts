// 布倫：有方向的盾、撞柱子露出破綻、柱廊塌一側；以及道具與兵器附魔
import { beforeEach, describe, expect, it } from 'vitest'
import { angleFrom, dist } from '../src/rules/arena.js'
import {
	bossTick,
	type BossRoomState,
	canUse,
	damageFrom,
	defOf,
	facingOf,
	isFlank,
	joinBossRoom,
	leapOf,
	newBossRoom,
	settleArena,
	soakedOf,
	startBossMatch,
	submitBossBeat,
	throughGuard,
} from '../src/rules/battle.js'
import { FrontShield } from '../src/rules/guards.js'
import { resistOf } from '../src/rules/resist.js'
import { addStatus, hasStatus, withStatus } from '../src/rules/status.js'

let room: BossRoomState
const at = (uid: string, x: number, z: number) => Object.assign(room.players[uid], { x, z })
beforeEach(() => {
	room = newBossRoom('hall')
	joinBossRoom(room, { uid: 'a', name: 'a' })
	joinBossRoom(room, { uid: 'b', name: 'b' })
	room.players.a.hero = 0
	room.players.b.hero = 2
	startBossMatch(room, { uid: 'a', name: 'a' }, 0)
	Object.assign(room.foes[0], { x: 0, z: 0, facing: 0 })
})
const boss = () => room.foes[0]

describe('有方向的盾', () => {
	it('越往旁邊擋得越少，沒有哪個角度是零傷害', () => {
		const g = new FrontShield(0.75, 0.7, 1.5)
		const list = [0, 0.7, 0.9, 1.1, 1.3, 1.5, Math.PI].map((a) => g.through(a))
		expect(list[0]).toBeCloseTo(0.25)
		expect(list.at(-1)).toBe(1)
		for (let i = 1; i < list.length; i++) expect(list[i]).toBeGreaterThanOrEqual(list[i - 1])
	})
	it('正面砍不太動，繞到背後全額還有側擊加成', () => {
		at('a', 0, 2.4)
		const front = damageFrom(room, 'a', 'steady')
		at('a', 0, -2.4)
		expect(isFlank(room, room.players.a)).toBe(true)
		expect(damageFrom(room, 'a', 'steady')).toBeCloseTo(front * 5, 5)
	})
	it('重砸在盾上，這回合剩下的時間他舉不起來；下一回合又舉起來', () => {
		at('a', 0, 2.4)
		submitBossBeat(room, 'a', { kind: 'attack', card: 'smash', qte: 'good' }, 1)
		expect(hasStatus(boss(), 'opened')).toBe(true)
		expect(throughGuard(room, boss(), room.players.a)).toBe(1)
		expect(boss().statuses.find((s) => s.id === 'opened')?.left).toBe(1)
	})
})

describe('衝撞', () => {
	const charge = (x: number, z: number) => {
		boss().move = 'charge'
		const shapes = [
			{ type: 'beam' as const, angle: angleFrom(boss(), { x, z }), half: 1.3, far: 9 },
		]
		boss().candidates = [shapes, shapes]
		at('a', x, z)
		at('b', 0, 8)
		for (const uid of ['a', 'b']) submitBossBeat(room, uid, { kind: 'end' }, 1)
	}
	const settle = () => {
		for (const uid of Object.keys(room.pendingHits))
			submitBossBeat(room, uid, { kind: 'defend', inputs: [] }, 9000)
		// 沒人挨打的時候由時鐘推進
		bossTick(room, 9000)
	}
	it('引他撞柱子：柱子斷，他停在柱子前，盾掉下來', () => {
		const i = room.props.findIndex((p) => p.kind === 'pillar' && p.x > 0 && p.z > 0 && p.z < 1)
		expect(i).toBeGreaterThanOrEqual(0)
		charge(6.4, 0.55)
		const to = leapOf(room)
		expect(to?.airborne).toBe(false)
		expect(to!.x).toBeLessThan(room.props[i].x)
		settle()
		expect(room.props[i].standing).toBe(false)
		expect(room.phase).toBe('player_turn')
		expect(hasStatus(boss(), 'opened')).toBe(true)
		expect({ x: boss().x, z: boss().z }).toEqual({ x: to!.x, z: to!.z })
	})
	it('沒撞到東西就衝過去站在那裡，盾還在', () => {
		charge(0, 5)
		settle()
		expect(boss().z).toBeGreaterThan(3)
		expect(hasStatus(boss(), 'opened')).toBe(false)
	})
	it('打完會轉向傷他最重的人', () => {
		boss().threat.b = 99
		charge(0, 5)
		settle()
		expect(facingOf(room, boss())).toBeCloseTo(angleFrom(boss(), room.players.b))
	})
})

describe('柱廊塌一側', () => {
	it('東側走不進去，站在那裡的人被移到能站的地方，中廳多了石塊', () => {
		at('a', 6.5, 0)
		boss().stage = 1
		settleArena(room, 1)
		const { floor } = defOf(room)
		const inside = floor.some((r) => r.x0 <= 6 && r.x1 >= 6 && r.z0 <= 0 && r.z1 >= 0)
		expect(inside).toBe(false)
		expect(dist(room.players.a, { x: 6.5, z: 0 })).toBeGreaterThan(1)
		expect(room.props.some((p) => p.kind === 'boulder' && p.standing)).toBe(true)
		const up = room.props.filter((p) => p.kind === 'pillar' && p.standing)
		expect(up.filter((p) => p.x > 0).map((p) => p.z)).toEqual([3.8])
		expect(up.filter((p) => p.x < 0)).toHaveLength(3)
	})
})

describe('道具', () => {
	const use = (uid: string, item: string, target?: string) =>
		submitBossBeat(room, uid, { kind: 'item', item, target }, 1).accepted
	it('止血膏可以給身旁的隊友，滿血或太遠就不讓人浪費', () => {
		at('a', 0, 5)
		at('b', 1.2, 5)
		expect(canUse(room, 'a', 'salve', 'b')).toBeNull()
		room.players.b.hp = 20
		expect(use('a', 'salve', 'b')).toBe(true)
		expect(room.players.b.hp).toBe(55)
		expect(room.players.a.items.salve).toBe(0)
		expect(use('a', 'salve', 'b')).toBe(false)
	})
	it('暖身酒是藥水：和本身的抗性相加，也不會洗掉身上的火與增益', () => {
		const p = room.players.a
		addStatus(p, 'burning')
		addStatus(p, 'oiled')
		addStatus(p, 'rallied')
		const before = resistOf(soakedOf(room, p).resists, 'ice')
		addStatus(p, 'warmed')
		expect(resistOf(soakedOf(room, p).resists, 'ice')).toBeCloseTo(before + 0.45)
		expect(p.statuses.map((s) => s.id)).toEqual(['burning', 'oiled', 'rallied', 'warmed'])
	})
	it('兵器只留最新塗的一種，整場有效', () => {
		const list = withStatus(withStatus([], 'firebrand'), 'rimed')
		expect(list).toEqual([{ id: 'rimed', left: null }])
	})
	it('塗了火脂，從背後砍會點著他；從正面砍只沾到一點', () => {
		use('a', 'pitch')
		at('a', 0, 2.4)
		submitBossBeat(room, 'a', { kind: 'attack', card: 'steady', qte: 'good' }, 1)
		const front = boss().statuses.find((s) => s.id === 'burning')!.left!
		boss().statuses = []
		room.players.a.ap = 4
		at('a', 0, -2.4)
		submitBossBeat(room, 'a', { kind: 'attack', card: 'steady', qte: 'good' }, 1)
		const back = boss().statuses.find((s) => s.id === 'burning')!.left!
		expect(front).toBeGreaterThan(0)
		expect(front).toBeCloseTo(back * 0.25, 1)
	})
	it('沒有的道具、亂寫的名字與對象都不收', () => {
		expect(use('a', 'frostSalt')).toBe(false)
		expect(use('a', 'toString')).toBe(false)
		room.players.a.hp = 10
		expect(use('a', 'salve', '__proto__')).toBe(false)
	})
})
