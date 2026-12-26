// 每一場遭遇戰的場地都要過的檢查。新場地登記進 ENCOUNTERS 就會自動跑，不必另外寫測試
import { describe, expect, it } from 'vitest'
import { canStand, dist, findPath, nearestSpot, onFloor, type Vec } from '../src/rules/arena.js'
import { ENCOUNTERS } from '../src/rules/battle.js'
import { OLDTOWN_FIGHT } from '../src/rules/bosses/goblins.js'
import { DRILL, HARD_DRILL } from '../src/rules/bosses/quintain.js'
import type { Marks } from '../src/rules/bossdata.js'
import { type Deck, lay, plain } from '../src/rules/decks.js'
import { heartOf } from '../src/rules/outline.js'
import { heightAt } from '../src/rules/heights.js'
import { layoutsOf } from '../src/rules/layout.js'

/** 問到場地沒有的名字就報錯 */
const strict = (marks: Marks = {}): Marks =>
	new Proxy(marks, {
		get(all, name) {
			if (!Object.hasOwn(all, name)) throw new Error(`場地沒有叫「${String(name)}」的落點`)
			return all[name as string]
		},
	})

/** 規則先做好、畫面還沒做的，也要過同一套檢查 */
const PENDING = [OLDTOWN_FIGHT, DRILL, HARD_DRILL]
const ALL = [...new Set([...Object.values(ENCOUNTERS), ...PENDING])]

describe.each(ALL)('$name（$id）的場地', (def) => {
	// 還沒進場的不佔位置
	const bodies = def.foes.flatMap(({ foe, at, absent }) =>
		foe.body && !absent ? [{ ...at, body: foe.body, standing: true as const }] : [],
	)
	/** 每一塊地的中央；正中央站著敵人的，走到旁邊就算 */
	const middles = def.floor
		.filter((r) => !r.shut)
		.map((r) => nearestSpot(def.floor, bodies, [], heartOf(r)))

	it('開場站位與道具都踩得到地，區域也都鋪了地', () => {
		def.start.forEach((p, i) => {
			const mates = def.start.filter((_, k) => k !== i)
			expect(canStand(def.floor, bodies, mates, p)).toBe(true)
		})
		for (const { spots } of def.props)
			for (const p of spots) expect(onFloor(def.floor, p)).toBe(true)
		for (const { at } of def.zones) expect(onFloor(def.floor, heartOf(at))).toBe(true)
	})

	it('從每個站位走得到每一塊地與每個敵人跟前', () => {
		for (const from of def.start) {
			for (const to of middles) expect(findPath(def.floor, bodies, from, to)).not.toBeNull()
			for (const { foe, at } of def.foes) {
				const front = nearestSpot(def.floor, bodies, [], { x: at.x, z: at.z + foe.foot + 1 })
				expect(findPath(def.floor, bodies, from, front)).not.toBeNull()
			}
		}
	})

	it('每一種開場：英雄踩得到地、互不相撞，地面上的敵人走得到，高處的站在地上那麼高', () => {
		for (const { start, foes = {} } of def.casting?.openings ?? []) {
			const cast = def.foes.map((f) => ({ ...f, ...foes[f.id] }))
			const solid = cast.flatMap(({ foe, at, absent, perch }) =>
				foe.body && !absent && !perch ? [{ ...at, body: foe.body, standing: true as const }] : [],
			)
			start.forEach((p, i) => {
				const mates = start.filter((_, k) => k !== i)
				expect(canStand(def.floor, solid, mates, p)).toBe(true)
			})
			for (const { foe, at, absent, perch } of cast) {
				if (absent) continue
				if (perch) expect(heightAt(def, at)).toBe(perch)
				else {
					const front = nearestSpot(def.floor, solid, [], { x: at.x, z: at.z + foe.foot + 1 })
					for (const from of start) expect(findPath(def.floor, solid, from, front)).not.toBeNull()
				}
			}
		}
	})

	it('事件要的落點，場地都有，而且踩得到地', () => {
		const marks = strict(def.marks)
		for (const { then } of def.events ?? [])
			for (const change of then)
				for (const name of change.marks)
					for (const p of marks[name]) expect(onFloor(def.floor, p)).toBe(true)
	})

	it('招式與階段變化要的落點，場地都有，而且踩得到地', () => {
		const marks = strict(def.marks)
		for (const { foe, at } of def.foes) {
			for (const move of foe.moves)
				for (const facing of [-1, 0, 1])
					for (const roll of [0, 0.99])
						for (const heroes of [[], def.start.map((p, i) => ({ uid: `${i}`, ...p, stay: i }))])
							expect(move.aim({ boss: at, facing, heroes, marks, rnd: () => roll })).toHaveLength(2)
			for (const { enter = [] } of foe.phases)
				for (const change of enter)
					for (const name of change.marks)
						for (const p of marks[name]) expect(onFloor(def.floor, p)).toBe(true)
		}
	})

	it('每一個 Layout 的站位都踩得到地，換過去也走得到', () => {
		for (const layout of layoutsOf(def)) {
			const { floor } = lay(layout.decks)
			for (const p of def.start) expect(onFloor(floor, p), `${layout.id}`).toBe(true)
			for (const from of def.start)
				for (const { foe, at } of def.foes) {
					const front = nearestSpot(floor, bodies, [], { x: at.x, z: at.z + foe.foot + 1 })
					expect(findPath(floor, bodies, from, front), `${layout.id}`).not.toBeNull()
				}
		}
	})
})

describe('地塊', () => {
	const DECKS: readonly Deck[] = [
		{ id: 'yard', at: { x0: -4, x1: 4, z0: 0, z1: 10 } },
		{
			id: 'walk',
			name: '棧道',
			at: { x0: -7, x1: -4, z0: 3, z1: 9 },
			ladders: [
				{ x: -4, z: 4 },
				{ x: -4, z: 8 },
			],
			y: 1.5,
			cover: 1,
		},
	]
	const { floor, zones } = lay(DECKS)
	const above = { x: -6, z: 8 }
	const through = (path: Vec[] | null, z: number) =>
		!!path?.some((p) => dist(p, { x: -4, z }) < 1e-6)

	it('有兩把梯子時走近的那一把', () => {
		expect(through(findPath(floor, [], { x: 0, z: 8 }, above), 8)).toBe(true)
		expect(through(findPath(floor, [], { x: 0, z: 4 }, { x: -6, z: 4 }), 4)).toBe(true)
	})
	it('一把被堵住就走另一把', () => {
		const lump = { x: -3.2, z: 8, body: 0.9, standing: true as const }
		const path = findPath(floor, [lump], { x: 0, z: 8 }, above)
		expect(through(path, 4)).toBe(true)
		expect(through(path, 8)).toBe(false)
	})
	it('不會停在圍起來的邊線上', () => {
		expect(canStand(floor, [], [], { x: -7, z: 6 })).toBe(false)
		expect(canStand(floor, [], [], { x: -6.5, z: 6 })).toBe(true)
		const spot = nearestSpot(floor, [], [], { x: -7, z: 6 })
		expect(findPath(floor, [], { x: 0, z: 5 }, spot)).not.toBeNull()
	})
	it('教學用的同一塊地只留高低', () => {
		expect(zones).toHaveLength(1)
		const [bare] = lay(plain(DECKS)).zones
		expect(bare).toMatchObject({ id: 'walk', y: 1.5 })
		expect(bare.cover).toBeUndefined()
	})
})
