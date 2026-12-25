// 風、高度與墜落：預覽等於結算、結果不看座位、掉下去不會直接沒命
import { describe, expect, it } from 'vitest'
import { onFloor, type Vec } from '../src/rules/arena.js'
import { SHAFT, SHAFT_LAYOUTS } from '../src/rules/arenas/shaft.js'
import {
	bossTick,
	type BossRoomState,
	damageFrom,
	defOf,
	joinBossRoom,
	leadFoe,
	moveAtTurn,
	newBossRoom,
	planDouse,
	planWind,
	settleArena,
	startBossMatch,
	submitBossBeat,
	WHIFF_MS,
} from '../src/rules/battle.js'
import { BLACKWING } from '../src/rules/bosses/blackwing.js'
import { groundOf } from '../src/rules/layout.js'
import type { Surface } from '../src/rules/surfaces.js'
import { FALL_DMG, gustAt, holdAt, shove, waft } from '../src/rules/wind.js'

const NORTHWARD = { angle: Math.PI, force: 2.6 }
function match(spots: Record<string, Vec>, heroes: Record<string, number> = {}): BossRoomState {
	const r = newBossRoom('shaft')
	const ids = Object.keys(spots)
	for (const uid of ids) joinBossRoom(r, { uid, name: uid })
	for (const uid of ids) r.players[uid].hero = heroes[uid] ?? 0
	startBossMatch(r, { uid: ids[0], name: ids[0] }, 0)
	r.props = []
	for (const uid of ids) Object.assign(r.players[uid], spots[uid], { from: { ...spots[uid] } })
	leadFoe(r).candidates = [[], []]
	r.gust = { ...NORTHWARD }
	return r
}
/** 全員結束回合，等牠揮完空 */
function pass(r: BossRoomState): void {
	for (const uid of r.seatOrder) submitBossBeat(r, uid, { kind: 'end' }, 1)
	bossTick(r, 20_000 + WHIFF_MS)
}
const at = (r: BossRoomState, uid: string): Vec => ({ x: r.players[uid].x, z: r.players[uid].z })

describe('風', () => {
	it('吹完停的地方就是預覽說的地方，推完不算自己走動', () => {
		const r = match({ a: { x: -6.4, z: 3 } })
		const plan = planWind(r, 'a', at(r, 'a'))!
		expect(plan).toMatchObject({ fell: false, held: null })
		pass(r)
		expect(at(r, 'a')).toEqual(plan.at)
		expect(r.players.a.stay).toBe(1)
		expect(r.lastDefense!.blown!.a.fell).toBe(false)
	})
	it('推出棧道就掉下去：扣血、少點數，從繫繩點拉回地面', () => {
		const r = match({ a: { x: 0.2, z: 5.6 }, b: { x: -3.4, z: 5.7 } })
		expect(planWind(r, 'a', at(r, 'a'))!.fell).toBe(false) // 吊橋接著
		expect(planWind(r, 'b', at(r, 'b'))!.held).toBe('rope')
		Object.assign(r.players.b, { x: -4, z: 5.4 })
		expect(planWind(r, 'b', at(r, 'b'))!.fell).toBe(true)
		const { hp } = r.players.b
		pass(r)
		expect(r.players.b.hp).toBe(hp - FALL_DMG)
		expect(r.players.b.ap).toBeLessThan(r.players.a.ap)
		expect(onFloor(defOf(r).floor, r.players.b)).toBe(true)
	})
	it('岩壁那一側是牆，推不出去', () => {
		const from = { x: 6, z: 7.5 }
		expect(shove(SHAFT, [], [], from, { angle: 0, force: 5 }).fell).toBe(false)
	})
	it('躲在上風處的木架後面就吹不動，站到下風另一邊沒用', () => {
		const rack = [{ kind: 'rack' as const, x: 0, z: 7, standing: true }]
		expect(holdAt({}, rack, { x: 0, z: 5.8 }, NORTHWARD)).toBe('lee')
		expect(holdAt({}, rack, { x: 0, z: 8.2 }, NORTHWARD)).toBeNull()
	})
	it('誰坐哪個位子都一樣：前後兩人被推完的位置不變', () => {
		const one = { x: -6.4, z: 3 }
		const two = { x: -6.4, z: 4 }
		const r = match({ a: one, b: two })
		const q = match({ a: two, b: one })
		pass(r)
		pass(q)
		expect(at(r, 'a')).toEqual(at(q, 'b'))
		expect(at(r, 'b')).toEqual(at(q, 'a'))
	})
	it('越站得穩的人被推得越近', () => {
		const from = { x: -6.4, z: 4.9 }
		const far = [0, 1, 2, 3].map((hero) => {
			const r = match({ a: from }, { a: hero })
			return from.z - planWind(r, 'a', from, NORTHWARD)!.at.z
		})
		expect(far[3]).toBeLessThan(far[0])
		expect(far[1]).toBeGreaterThan(far[0])
	})
	it('輪著吹，每一輪都有一次無風', () => {
		for (const { gale } of SHAFT_LAYOUTS)
			for (const start of [0, 0.5, 0.99]) {
				const round = gale!.gusts.map((_, i) => gustAt(gale!, i + 1, start))
				expect(round.filter((g) => !g)).toHaveLength(1)
			}
	})
})

describe('地上的東西', () => {
	const lay = (kind: Surface['kind'], x: number, more: Partial<Surface> = {}): Surface => ({
		id: x + 10,
		kind,
		x,
		z: 0,
		r: 1,
		high: false,
		left: 3,
		by: '',
		...more,
	})
	const east = { angle: Math.PI / 2, force: 2 }
	const blow = (...list: Surface[]) =>
		waft(
			list,
			() => east,
			(p) => (p.x > 5 ? null : false),
		)
	it('火往下風處移，水與油不動，蒸汽散掉', () => {
		const { list } = blow(lay('fire', -4), lay('water', 0), lay('steam', 3))
		expect(list.map((s) => [s.kind, s.x])).toEqual([
			['water', 0],
			['fire', -3],
		])
	})
	it('毒越吹越淡；地縫冒的留在原地；吹出場外就沒了', () => {
		const { list } = blow(
			lay('poison', -6, { dose: 3 }),
			lay('poison', 0, { dose: 2, rooted: true }),
			lay('poison', 4, { dose: 3 }),
		)
		expect(list.map((s) => s.dose).sort()).toEqual([2, 2])
	})
	it('火被吹到油上就爆燃', () => {
		expect(blow(lay('fire', -2.2), lay('oil', 0)).reactions.map((e) => e.type)).toEqual(['blast'])
	})
})

describe('高度', () => {
	const aloft = (r: BossRoomState, y: number) => Object.assign(leadFoe(r), { x: 2.6, z: 0.4, y })
	it('飛著時近戰搆不到、遠程可以；站上絞盤台搆得到低飛的', () => {
		const r = match({ a: { x: 1, z: 1 }, b: { x: 1, z: 2 } }, { a: 0, b: 2 })
		aloft(r, 2.4)
		expect(damageFrom(r, 'a', 'steady')).toBe(0)
		expect(damageFrom(r, 'b', 'steady')).toBeGreaterThan(0)
		expect(damageFrom(r, 'a', 'steady', { x: 5.4, z: 0.4 })).toBeGreaterThan(0)
		aloft(r, 4.6)
		expect(damageFrom(r, 'a', 'steady', { x: 5.4, z: 0.4 })).toBe(0)
	})
	it('鉤索把牠扯下來，落在踩得到的地方；在地上時不讓人浪費', () => {
		const r = match({ a: { x: -7.2, z: 4.2 } })
		const use = () => submitBossBeat(r, 'a', { kind: 'device', device: 'winchW' }, 1).accepted
		expect(use()).toBe(false)
		aloft(r, 4.6)
		const { hp } = leadFoe(r)
		expect(use()).toBe(true)
		expect(leadFoe(r).y).toBeUndefined()
		expect(leadFoe(r).hp).toBeLessThan(hp)
		expect(onFloor(defOf(r).floor, leadFoe(r))).toBe(true)
	})
	it('翅膀沾了油就掉下來', () => {
		const r = match({ a: { x: 2.6, z: 5.8 } })
		aloft(r, 2.4)
		expect(planDouse(r, ['oil'], leadFoe(r)).statuses.blackwing[0].id).toBe('oiled')
		const act = { kind: 'cast', element: 'oil', foe: 'blackwing' }
		expect(submitBossBeat(r, 'a', act, 1).accepted).toBe(true)
		expect(leadFoe(r).y).toBeUndefined()
	})
	it('每兩回合至少落地一次，兩個階段都一樣', () => {
		for (const stage of [0, 1])
			for (let turn = 1; turn < 20; turn++) {
				const two = [turn, turn + 1].map((t) => moveAtTurn(BLACKWING, 7, t, stage).id)
				expect(two).toContain('stoop')
			}
	})
	it('換場地時還在飛的不會被拉到地上；橋沒了，絞盤還在', () => {
		const r = match({ a: { x: 0, z: 1 } })
		aloft(r, 4.6)
		leadFoe(r).stage = 1
		settleArena(r, 1)
		expect(r.layout).toBe('broken')
		expect(leadFoe(r)).toMatchObject({ x: 2.6, z: 0.4, y: 4.6 })
		expect(onFloor(defOf(r).floor, { x: 0, z: 1 })).toBe(false)
		expect(onFloor(defOf(r).floor, r.players.a)).toBe(true)
		expect(defOf(r).devices).toHaveLength(2)
	})
	it('繫繩點都踩得到地，懸空區不蓋住岩壁那一側', () => {
		for (const l of SHAFT_LAYOUTS) {
			const { floor, moorings, drops } = groundOf(l)
			for (const m of moorings!) expect(onFloor(floor, m)).toBe(true)
			for (const p of [
				{ x: 8.2, z: 0 },
				{ x: 0, z: 8.8 },
			])
				expect(onFloor(drops!, p)).toBe(false)
		}
	})
})
