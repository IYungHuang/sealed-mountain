import { describe, expect, it } from 'vitest'
import {
	allowed,
	type BossRoomState,
	type BossSubmitInput,
	damageFrom,
	hitsAt,
	isFlank,
	joinBossRoom,
	lessonOf,
	newBossRoom,
	planMove,
	resetBossToLobby,
	startBossMatch,
	submitBossBeat,
	leadFoe,
} from '../src/rules/battle.js'
import { tickBossRoom } from '../src/rules/battleBot.js'
import { heroOf } from '../src/rules/heroes.js'

const ME = 'p0'
let now = 0
function start(hero = 0): BossRoomState {
	now = 1000
	const r = newBossRoom('warden')
	joinBossRoom(r, { uid: ME, name: 'A' })
	r.players[ME].hero = hero
	expect(startBossMatch(r, { uid: ME, name: 'A' }, now)).toBe(true)
	return r
}
const act = (r: BossRoomState, input: BossSubmitInput) =>
	submitBossBeat(r, ME, { qte: 'good', ...input }, (now += 400)).accepted
const at = (r: BossRoomState) => `${lessonOf(r)?.id}${r.lesson?.guided ? '?' : ''}`
/** 等他揮完；press 決定擋不擋 */
function swing(r: BossRoomState, press = false) {
	expect(r.phase).toBe('boss_turn')
	const seq = r.defenseSeq
	now += 4500
	const mine = r.pendingHits[ME]
	if (mine) {
		const inputs = press ? mine.hits.map((h) => ({ at: h, mode: 'parry' })) : []
		submitBossBeat(r, ME, { kind: 'defend', inputs }, now)
	}
	for (let i = 0; i < 5 && r.defenseSeq === seq; i++) tickBossRoom(r, now)
	expect(r.defenseSeq).toBe(seq + 1)
}
/** 照示範亮的地方做；實做時拿示範同一套規則找出來的點 */
function follow(r: BossRoomState, goal = r.lesson!.goal) {
	const p = r.players[ME]
	if (goal && Math.hypot(goal.x - p.x, goal.z - p.z) > 0.05)
		expect(act(r, { kind: 'move', ...goal }), at(r)).toBe(true)
}
/** 實做沒有落點：照規則自己找一個 */
const peek = (r: BossRoomState) => {
	const id = lessonOf(r)!.id
	const fits = (to: { x: number; z: number }) => {
		if (id === 'flank') return isFlank(r, to) && damageFrom(r, ME, 'steady', to) > 0
		const hit = hitsAt(r, leadFoe(r), leadFoe(r).candidates![0], to, ME)
		return id === 'cover' ? !!hit.cover : !hit.inside
	}
	for (let z = -1.6; z < 5; z += 0.4)
		for (let x = -5; x < 5.6; x += 0.4) {
			const to = { x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100 }
			const plan = fits(to) && planMove(r, ME, to)
			if (plan && plan.cost <= 5) return to
		}
	throw new Error('找不到做得到的地方 ' + at(r))
}
/** 把現在這一題做對 */
function solve(r: BossRoomState) {
	const { id } = lessonOf(r)!
	const { guided } = r.lesson!
	const p = r.players[ME]
	if (id === 'walk') return follow(r)
	if (id === 'evade' || id === 'cover') {
		follow(r, guided ? r.lesson!.goal : peek(r))
		if (r.phase === 'player_turn') act(r, { kind: 'end' })
		return swing(r)
	}
	if (id === 'flank') {
		follow(r, guided ? r.lesson!.goal : peek(r))
		return expect(act(r, { kind: 'attack', card: 'steady' })).toBe(true)
	}
	if (id === 'rescue') {
		follow(r)
		return expect(act(r, { kind: 'rescue', target: 'bot:1' })).toBe(true)
	}
	const [a, b] = heroOf(p).elements
	const last = [a, b].includes('fire') ? 'fire' : 'ice'
	const first = [a, b].includes('fire') ? 'oil' : 'water'
	const spot = r.lesson!.goal ?? { x: 0, z: -1.4 }
	const cast = (element: string, to = spot) => {
		if (Math.hypot(p.x - to.x, p.z - to.z) > heroOf(p).castRange - 0.1)
			expect(act(r, { kind: 'move', x: 0, z: 4 })).toBe(true)
		expect(act(r, { kind: 'cast', element, ...to }), at(r) + element).toBe(true)
		act(r, { kind: 'end' })
		swing(r, true)
	}
	const step = r.lesson!.step
	if (!guided && !r.surfaces.length) cast(first)
	cast(last)
	for (let i = 0; i < 4 && r.status === 'playing' && at(r) === (guided ? id + '?' : id); i++) {
		act(r, { kind: 'end' })
		swing(r, true)
	}
	expect(step).toBe(5)
}
function upTo(id: string, guided = true, hero = 0) {
	const r = start(hero)
	for (let i = 0; at(r) !== id + (guided ? '?' : '') && i < 20; i++) solve(r)
	expect(at(r)).toBe(id + (guided ? '?' : ''))
	return r
}

describe('第二關教學', () => {
	it.each([0, 1, 2, 3])('角色 %i 從頭做到尾', (hero) => {
		const r = start(hero)
		const seen = [at(r)]
		while (r.status === 'playing' && seen.length < 20) {
			solve(r)
			if (r.status === 'playing') seen.push(at(r))
		}
		expect(seen).toEqual([
			...['walk', 'evade', 'flank', 'cover'].flatMap((x) => [x + '?', x]),
			'rescue?',
			'element?',
			'element',
		])
		expect(r.winner).toBe('village')
		expect(r.players['bot:1'].downed).toBe(false)
	})
	it('示範都有落點，而且走得到', () => {
		for (const id of ['walk', 'evade', 'flank', 'cover', 'rescue', 'element'])
			expect(upTo(id).lesson?.goal, id).toBeDefined()
		for (const id of ['evade', 'flank', 'cover'])
			expect(allowed(upTo(id), 'rescue'), id).toBe(false)
		expect(upTo('evade', false).lesson?.goal).toBeUndefined()
	})
	it.each(['walk', 'evade', 'flank', 'cover'])('%s：什麼都不做就結束，回到示範，不會死', (id) => {
		const r = upTo(id, false)
		for (let i = 0; i < 4; i++) {
			expect(act(r, { kind: 'end' })).toBe(true)
			if (r.phase === 'boss_turn') swing(r)
			expect(at(r)).toBe(id + '?')
			expect(r.players[ME].downed).toBe(false)
			expect(r.phase).toBe('player_turn')
		}
	})
	it.each(['evade', 'flank', 'cover'])('%s：示範的落點點偏一點也算', (id) => {
		for (let i = 0; i < 8; i++) {
			const r = upTo(id)
			const { x, z } = r.lesson!.goal!
			const a = (i / 8) * Math.PI * 2
			const to = { x: x + Math.cos(a) * 0.55, z: z + Math.sin(a) * 0.55 }
			if (!planMove(r, ME, to)) continue
			act(r, { kind: 'move', ...to })
			if (id === 'flank') act(r, { kind: 'attack', card: 'steady' })
			else {
				act(r, { kind: 'end' })
				swing(r)
			}
			expect(at(r), `${i}`).toBe(id)
		}
	})
	it('打正面不算，要繞到側面', () => {
		const r = upTo('flank')
		// 站在魔王正對的方向出手
		const p = r.players[ME]
		Object.assign(p, { x: 0, z: 1 })
		leadFoe(r).facing = 0
		expect(act(r, { kind: 'attack', card: 'steady' })).toBe(true)
		expect(at(r)).toBe('flank?')
	})
	it('自己鋪的那一遍，沒接起來就回到示範', () => {
		const r = upTo('element', false)
		act(r, { kind: 'end' })
		swing(r, true)
		expect(at(r)).toBe('element?')
		expect(r.surfaces.map((s) => s.kind)).toEqual(['oil', 'oil'])
	})
	it.each([
		[0, true],
		[1, true],
		[2, true],
		[3, false],
	])('角色 %i 實做時提示先鋪哪裡：%s，鋪好就不再提示', (hero, own) => {
		const r = upTo('element', false, hero)
		expect(!!r.lesson!.goal).toBe(own)
		if (!own) return
		Object.assign(r.players[ME], { x: 0, z: 4 })
		const element = hero === 1 ? 'water' : 'oil'
		expect(act(r, { kind: 'cast', element, ...r.lesson!.goal! })).toBe(true)
		act(r, { kind: 'end' })
		swing(r, true)
		expect(at(r)).toBe('element')
		expect(r.lesson!.goal).toBeUndefined()
	})
	it('打完之後別人進不來', () => {
		const r = upTo('element')
		r.status = 'finished'
		expect(joinBossRoom(r, { uid: 'p1', name: 'B' })).toBe(false)
		expect(r.seatOrder).toEqual([ME, 'bot:1'])
	})
	it('火要自己燒過去，不是點著就過關', () => {
		const r = upTo('element')
		const { x, z } = r.lesson!.goal!
		act(r, { kind: 'cast', element: 'fire', x, z })
		act(r, { kind: 'end' })
		swing(r, true)
		expect(r.lastDefense?.spread).toBe(1)
		expect(at(r)).toBe('element?')
		act(r, { kind: 'end' })
		swing(r, true)
		expect(at(r)).toBe('element')
	})
	it('守衛的血只看進度，課程中途不會被打死', () => {
		const r = upTo('element', false)
		const left = leadFoe(r).hp
		expect(left).toBe(Math.round((300 * 1) / 11))
		Object.assign(r.players[ME], { x: 0, z: 4 })
		expect(act(r, { kind: 'cast', element: 'fire', x: 0, z: -1.4 })).toBe(true)
		act(r, { kind: 'end' })
		swing(r, true)
		expect(r.status).toBe('playing')
		expect(leadFoe(r).hp).toBe(left)
	})
	it('等人救的隊友不占位子，回大廳就不在了，再來一次又倒回去', () => {
		const r = upTo('element')
		expect(r.players['bot:1'].downed).toBe(false)
		resetBossToLobby(r)
		expect(r.seatOrder).toEqual([ME])
		startBossMatch(r, { uid: ME, name: 'A' }, now)
		expect(r.seatOrder).toEqual([ME, 'bot:1'])
		expect(r.players['bot:1'].downed).toBe(true)
	})
	it('整條路都被掃到，只有落石後面躲得住', () => {
		const r = upTo('cover')
		expect(r.props.filter((c) => c.standing)).toHaveLength(1)
		solve(r)
		expect(r.lastDefense?.totalHitsTaken).toBe(0)
	})
})
