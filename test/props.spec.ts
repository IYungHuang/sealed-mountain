import { describe, expect, it } from 'vitest'
import { Body } from '../src/rules/targets.js'
import { findPath, nearestSpot } from '../src/rules/arena.js'
import {
	type BossRoomState,
	bossTick,
	coverAt,
	defOf,
	kindOf,
	joinBossRoom,
	newBossRoom,
	planPour,
	planTopple,
	startBossMatch,
	submitBossBeat,
	leadFoe,
} from '../src/rules/battle.js'
import { ageProps, kindle } from '../src/rules/kindle.js'
import type { PropState } from '../src/rules/props.js'
import type { Surface } from '../src/rules/surfaces.js'
import { POLICIES, simulate } from './battleBalance.js'

const fire = (x: number, z: number, r = 1.5): Surface => ({
	id: 1,
	kind: 'fire',
	x,
	z,
	r,
	high: false,
	left: 2,
	by: 'a',
})
const rack = (x: number, z: number): PropState => ({ kind: 'rack', x, z, standing: true })
const barrel = (x: number, z: number): PropState => ({ kind: 'barrel', x, z, standing: true })

/** 開好一場，把場上換成指定的東西；a 是騎士（油罐、火瓶） */
function match(props: PropState[], at = { x: 0, z: 4 }): BossRoomState {
	const room = newBossRoom()
	joinBossRoom(room, { uid: 'a', name: 'a' })
	startBossMatch(room, { uid: 'a', name: 'a' }, 0)
	room.props = props
	Object.assign(room.players.a, at)
	return room
}

describe('火與立著的東西', () => {
	it('木架碰到火就燒起來，燒著時沒有掩護，兩回合後垮掉', () => {
		const lit = kindle({ surfaces: [fire(0, 3)], props: [rack(0, 3)], reactions: [] }, true)
		expect(lit.props[0]).toMatchObject({ standing: true, burn: 2 })
		const room = match([rack(0, 2.6)])
		const wave = [{ type: 'ring', from: 0, to: 40 }] as const
		expect(coverAt(room, leadFoe(room), wave, { x: 0, z: 4 })).toEqual({ prop: 0 })
		room.props = [{ ...rack(0, 2.6), burn: 2 }]
		expect(coverAt(room, leadFoe(room), wave, { x: 0, z: 4 })).toBeNull()
		const one = ageProps({ surfaces: [fire(0, 3)], props: lit.props, reactions: [] })
		expect(one.props[0]).toMatchObject({ standing: true, burn: 1 })
		const two = ageProps({ ...one, reactions: [] })
		expect(two.props[0].standing).toBe(false)
	})
	it('澆熄身邊的火，木架也跟著熄', () => {
		const g = kindle({ surfaces: [], props: [{ ...rack(0, 3), burn: 2 }], reactions: [] }, true)
		expect(g.props[0].burn).toBeUndefined()
		expect(g.props[0].standing).toBe(true)
	})
	it('親手點油桶當場就炸；火自己燒過來會先冒煙一回合', () => {
		const g = { surfaces: [fire(0, 3)], props: [barrel(0, 3)], reactions: [] }
		const now = kindle(g, true)
		expect(now.props[0].standing).toBe(false)
		expect(now.reactions.map((r) => r.type)).toEqual(['blast'])
		const crept = kindle(g, false)
		expect(crept.props[0]).toMatchObject({ standing: true, burn: 1 })
		expect(crept.reactions).toEqual([])
		expect(ageProps(crept).reactions.map((r) => r.type)).toEqual(['blast'])
	})
	it('誰點的火，燒出來就算誰的：AI 才知道哪些不能滅', () => {
		for (const by of ['a', '']) {
			const g = kindle(
				{ surfaces: [{ ...fire(0, 3), by }], props: [rack(0, 3)], reactions: [] },
				false,
			)
			expect(g.surfaces.map((s) => s.by)).toEqual([by])
			expect(g.surfaces[0].fed).toBe(true)
		}
	})
	it('一路連鎖：油桶炸開，旁邊的木架也燒起來', () => {
		const g = kindle(
			{ surfaces: [fire(0, 3)], props: [rack(0, 6.2), barrel(0, 4.6)], reactions: [] },
			true,
		)
		expect(g.props[1].standing).toBe(false)
		expect(g.props[0].burn).toBeGreaterThan(0)
	})
	it('預覽就是結果：丟火到油桶，炸到誰、東西怎麼變都一樣', () => {
		const room = match([barrel(1.4, 4), rack(-2, 7)])
		const plan = planPour(room, 'a', 'fire', { x: 1.4, z: 3.4 })
		expect(room.props[0].standing).toBe(true)
		const hp = room.players.a.hp
		expect(
			submitBossBeat(room, 'a', { kind: 'cast', element: 'fire', x: 1.4, z: 3.4 }, 1).accepted,
		).toBe(true)
		expect(room.props).toEqual(plan.props)
		expect(hp - room.players.a.hp).toBeCloseTo(plan.reactions[0].hurt.a, 5)
	})
})

describe('推倒', () => {
	it('推油桶：油潑在魔王身上；再點火就炸到他', () => {
		const room = match([barrel(0.6, 3.2)])
		const plan = planTopple(room, 'a')!
		expect(plan.element).toBe('oil')
		submitBossBeat(room, 'a', { kind: 'topple', qte: 'good' }, 1)
		expect(room.surfaces).toEqual([])
		expect(leadFoe(room).statuses).toEqual([{ id: 'oiled', left: 2 }])
		expect(room.spill).toMatchObject({ element: 'oil', prop: 0, foe: 'herlan', via: 'shove' })
		const { reactions } = new Body(room, leadFoe(room)).plan('a', 'fire')
		expect(reactions[0].foes).toEqual({ herlan: 30 })
	})
	it('推燒著的木架：火燒到魔王身上；沒著火的只是砸過去', () => {
		const room = match([{ ...rack(0.6, 3.2), burn: 1 }])
		expect(planTopple(room, 'a')).toMatchObject({ element: 'fire' })
		room.props = [rack(0.6, 3.2)]
		expect(planTopple(room, 'a')!.element).toBeUndefined()
		submitBossBeat(room, 'a', { kind: 'topple', qte: 'good' }, 1)
		expect(room.spill).toBeNull()
		expect(room.props[0].standing).toBe(false)
	})
	it('兩個都搆得到時推比較近的', () => {
		const room = match([rack(-1.2, 3.4), barrel(0.7, 3.6)])
		expect(planTopple(room, 'a')!.prop).toBe(1)
	})
})

describe('換階段的場地', () => {
	it('掉進火裡的油桶先冒煙，不會等別人放元素才突然炸', () => {
		const room = match([{ ...barrel(0, 0), standing: false }], { x: 0, z: 8 })
		room.surfaces = [fire(2.7, 3.9), fire(-2.7, 3.2)].map((s, i) => ({ ...s, id: i + 1, left: 9 }))
		leadFoe(room).stage = 1
		submitBossBeat(room, 'a', { kind: 'end' }, 1)
		bossTick(room, 60_000)
		expect(leadFoe(room).arenaStage).toBe(1)
		expect(room.props[0]).toMatchObject({ standing: true, burn: 1 })
	})
	it.each([
		[1, 0],
		[1, 3],
		[4, 0],
	])('%i 真人 %i AI：每次換階段都補得出東西，而且沒有人的路被堵死', (players, bots) => {
		let from = 0
		let raised = 0
		let changes = 0
		let before: PropState[] = []
		simulate(POLICIES.mixed, 0.6, {
			players,
			bots,
			n: 10,
			watch: (r) => {
				if (r.turnNo === 1) from = 0
				if (leadFoe(r).arenaStage > from && r.status === 'playing') {
					changes++
					const fresh = r.props.filter(
						(c, i) => c.standing && !(before[i]?.standing && before[i].x === c.x),
					)
					raised += fresh.length
					// 本來就擺滿的話不會再補，但一定有東西可用
					expect(r.props.filter((c) => c.standing).length).toBeGreaterThan(3)
					const def = defOf(r)
					const foe = leadFoe(r)
					const foot = { x: foe.x, z: foe.z + kindOf(r, foe).foot + 1 }
					const front = nearestSpot(def.floor, r.props, [], foot)
					for (const u of r.seatOrder)
						expect(findPath(def.floor, r.props, r.players[u], front)).toBeTruthy()
					if (leadFoe(r).arenaStage === 2) expect(r.cover.wall).toBe(0)
				}
				from = leadFoe(r).arenaStage
				// 規則會就地改這個陣列，要留一份
				before = [...r.props]
			},
		})
		expect(changes).toBeGreaterThan(5)
		expect(raised / changes).toBeGreaterThan(2)
	})
})
