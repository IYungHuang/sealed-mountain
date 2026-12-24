// 天生抗性：四位英雄與石衛各有輕重；預覽、結算、狀態長短都用同一份數字
import { beforeEach, describe, expect, it } from 'vitest'
import {
	bossTick,
	type BossRoomState,
	burnAt,
	foresee,
	joinBossRoom,
	leadFoe,
	newBossRoom,
	planMove,
	startBossMatch,
	submitBossBeat,
	WHIFF_MS,
} from '../src/rules/battle.js'
import { GUARD } from '../src/rules/bosses/court.js'
import { HEROES } from '../src/rules/heroes.js'
import type { StatusId } from '../src/rules/status.js'
import type { Element, Surface } from '../src/rules/surfaces.js'

const ELEMENTS: Element[] = ['fire', 'ice', 'water', 'oil']
const T0 = 1e6
let clock = T0
function match(hero: number): BossRoomState {
	const r = newBossRoom()
	joinBossRoom(r, { uid: 'p0', name: 'p0' })
	r.players.p0.hero = hero
	startBossMatch(r, { uid: 'p0', name: 'p0' }, T0)
	clock = T0
	Object.assign(r.players.p0, { x: -0.8, z: 6, from: { x: -0.8, z: 6 } })
	r.props = r.props.map((c) => ({ ...c, standing: false }))
	leadFoe(r).candidates = [[], []]
	return r
}
const lay = (kind: Surface['kind'], x: number, z: number): Surface => ({
	id: 900,
	kind,
	x,
	z,
	r: 1,
	high: false,
	left: 5,
	by: '',
})

describe('天生抗性', () => {
	it('每個人對每種元素都有自己的數字，沒有兩人相同，也沒有人全面吃香', () => {
		for (const { resists } of HEROES) {
			const all = ELEMENTS.map((e) => resists[e]!)
			for (const v of all) expect(Math.abs(v)).toBeGreaterThan(0)
			expect(Math.min(...all)).toBeLessThan(0)
			expect(Math.max(...all)).toBeGreaterThan(0)
			expect(Math.abs(all.reduce((a, b) => a + b, 0))).toBeLessThanOrEqual(0.15)
		}
		for (const e of ELEMENTS) expect(new Set(HEROES.map((h) => h.resists[e])).size).toBe(4)
		expect(ELEMENTS.every((e) => GUARD.resists![e])).toBe(true)
	})
	it('站在同一團火裡，四個人痛的程度照抗性排', () => {
		const hurt = HEROES.map((h, i) => {
			const r = match(i)
			r.surfaces = [lay('fire', -0.8, 6)]
			return { fire: h.resists.fire!, burn: burnAt(r, r.players.p0, r.players.p0) }
		}).sort((a, b) => a.fire - b.fire)
		for (let i = 1; i < 4; i++) expect(hurt[i].burn).toBeLessThan(hurt[i - 1].burn)
	})
})

describe('預覽就是結果', () => {
	let r: BossRoomState
	const cases = HEROES.flatMap((h, i) =>
		(
			[
				['burning', 'oil'],
				['oiled', 'fire'],
				['wet', 'fire'],
				[null, 'fire'],
			] as [StatusId | null, Element][]
		).map(([on, kind]) => [h.name, on, kind, i] as const),
	)
	beforeEach(() => (clock = T0))
	it.each(cases)('%s 身上 %s 停進 %s', (_, on, kind, hero) => {
		r = match(hero)
		if (on) r.players.p0.statuses = [{ id: on, left: 1.36 }]
		r.surfaces = [lay(kind, -0.8, 4)]
		const to = { x: -0.8, z: 4.1 }
		const told = foresee(r, 'p0', to, planMove(r, 'p0', to)!.path).hurt
		submitBossBeat(r, 'p0', { kind: 'move', ...to }, clock)
		submitBossBeat(r, 'p0', { kind: 'end' }, clock)
		bossTick(r, (clock += WHIFF_MS + 10_000))
		expect(told).toBeGreaterThan(0)
		expect(r.players.p0.maxHp - r.players.p0.hp).toBeCloseTo(told, 5)
	})
})
