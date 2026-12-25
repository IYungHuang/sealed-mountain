// 風、幻、靴油、耐火泥，以及水對藥與粉做的事
import { describe, expect, it } from 'vitest'
import {
	type BossRoomState,
	canUse,
	damageFrom,
	ENCOUNTERS,
	facingOf,
	hurtShare,
	joinBossRoom,
	leadFoe,
	newBossRoom,
	oddsOfFirst,
	planDouse,
	planGust,
	planMove,
	soakedHero,
	startBossMatch,
	submitBossBeat,
} from '../src/rules/battle.js'
import { WALLED_UP } from '../src/rules/bosses/timekeeper.js'
import { type ItemId, ITEMS } from '../src/rules/items.js'
import { AREAS, Find } from '../src/rules/walk/index.js'
import { resistOf } from '../src/rules/resist.js'
import { addStatus, hasStatus, type StatusId } from '../src/rules/status.js'
import type { Surface } from '../src/rules/surfaces.js'
import { averted, TURNED_BY } from '../src/rules/wind.js'

ENCOUNTERS[WALLED_UP.id] ??= WALLED_UP

function fight(stage = 'hall', uids = ['a']) {
	const r = newBossRoom(stage)
	for (const uid of uids) joinBossRoom(r, { uid, name: uid })
	startBossMatch(r, { uid: 'a', name: 'a' }, 0)
	const p = r.players.a
	p.items = { fan: 5, dubbin: 5, clay: 5, spore: 5 }
	const use = (item: ItemId, target?: string) => {
		p.ap = 4
		return submitBossBeat(r, 'a', { kind: 'item', item, target }, 1).accepted
	}
	return { r, p, foe: leadFoe(r), use }
}
const pool = (kind: Surface['kind'], at: { x: number; z: number }, more = {}): Surface => ({
	id: 1,
	kind,
	r: 1.5,
	high: false,
	left: 2,
	by: 'a',
	...at,
	...more,
})
/** 站到敵人正前方 far 公尺 */
function front(r: BossRoomState, far: number): void {
	const foe = leadFoe(r)
	const a = facingOf(r, foe)
	Object.assign(r.players.a, { x: foe.x + Math.sin(a) * far, z: foe.z + Math.cos(a) * far })
	r.players.a.from = { x: r.players.a.x, z: r.players.a.z }
}

describe('爐扇', () => {
	it('正面搧過去，牠背過身：原本砍在盾上的位置變成側面', () => {
		const { r, p, foe, use } = fight()
		front(r, 3)
		const before = damageFrom(r, 'a', 'steady', p, foe)
		const plan = planGust(r, 'a', foe, 2.4)
		const shapes = JSON.stringify(foe.candidates)
		expect(use('fan', foe.id)).toBe(true)
		expect(foe.facing).toBeCloseTo(plan.turned[foe.id])
		expect(damageFrom(r, 'a', 'steady', p, foe)).toBeGreaterThan(before * 1.2)
		// 已經畫出來的範圍不跟著轉
		expect(JSON.stringify(foe.candidates)).toBe(shapes)
	})
	it('轉多少照風的抗性連續變化，不會轉過頭又面向你', () => {
		expect(averted(0, 0, 0)).toBeCloseTo(TURNED_BY)
		expect(averted(0, 0, 0.3)).toBeCloseTo(TURNED_BY * 0.7)
		expect(averted(-0.1, 0, 0)).toBeCloseTo(-0.1 - TURNED_BY)
		expect(Math.abs(averted(3, 0, 0))).toBeCloseTo(Math.PI)
	})
	it('被根鬚纏住的轉不動', () => {
		const { r, foe } = fight()
		front(r, 3)
		addStatus(foe, 'snared')
		expect(planGust(r, 'a', foe, 2.4).turned).toEqual({})
	})
	it('沿路的火吹到牠腳下，身後的不動', () => {
		const { r, p, foe } = fight()
		front(r, 4.5)
		const mid = { x: (p.x + foe.x) / 2, z: (p.z + foe.z) / 2 }
		const back = { x: p.x * 2 - foe.x, z: p.z * 2 - foe.z }
		r.surfaces = [pool('fire', mid), pool('fire', back, { id: 2 })]
		const { surfaces } = planGust(r, 'a', foe, 2.4)
		const gap = (s: { x: number; z: number }) => Math.hypot(s.x - foe.x, s.z - foe.z)
		expect(gap(surfaces.find((s) => s.id !== 2)!)).toBeLessThan(gap(mid) - 1)
		expect(surfaces.find((s) => s.id === 2)).toMatchObject(back)
	})
	it('捲起冰面就是冰暴：下風處的人與敵人都變寒，濕的凍住，冰面沒了', () => {
		const { r, p, foe } = fight('hall', ['a', 'b'])
		front(r, 2.6)
		const mid = { x: (p.x + foe.x) / 2, z: (p.z + foe.z) / 2 }
		Object.assign(r.players.b, mid)
		addStatus(foe, 'wet')
		r.surfaces = [pool('ice', mid)]
		const plan = planGust(r, 'a', foe, 2.4)
		expect(plan.reactions.map((e) => e.type)).toEqual(['squall'])
		expect(plan.surfaces).toEqual([])
		expect(hasStatus({ statuses: plan.heroes.b }, 'chilled')).toBe(true)
		expect(hasStatus({ statuses: plan.statuses[foe.id] }, 'frozen')).toBe(true)
	})
	it('油面被吹開，再點火燒得比較廣', () => {
		const { r, p, foe } = fight()
		front(r, 3)
		r.surfaces = [pool('oil', { x: (p.x + foe.x) / 2, z: (p.z + foe.z) / 2 })]
		expect(planGust(r, 'a', foe, 2.4).surfaces[0].r).toBeGreaterThan(1.5)
	})
})

describe('迷菇粉', () => {
	it('偏向打人少的那一邊，差幾個人就偏多少；沒有一定引得開', () => {
		const { r, foe, use } = fight('hall', ['a', 'b'])
		const here = (x: number, z: number) => [{ type: 'disc' as const, x, z, r: 1 }]
		Object.assign(r.players.a, { x: foe.x, z: foe.z + 3 })
		Object.assign(r.players.b, { x: foe.x, z: foe.z + 3.2 })
		foe.candidates = [here(foe.x, foe.z + 3), here(foe.x + 9, foe.z + 9)] as never
		const calm = oddsOfFirst(r, foe)
		expect(use('spore', foe.id)).toBe(true)
		const both = oddsOfFirst(r, foe)
		Object.assign(r.players.b, { x: foe.x - 5, z: foe.z + 5 })
		const one = oddsOfFirst(r, foe)
		expect(both).toBeLessThan(calm - 0.2)
		expect(one).toBeGreaterThan(both)
		expect(both).toBeGreaterThanOrEqual(0.1)
	})
	it('照行程走的計時者不看人站哪，不讓人浪費', () => {
		const { r, p, foe } = fight(WALLED_UP.id)
		const t = foe
		expect(t.agenda).toBeDefined()
		Object.assign(p, { x: t.x, z: t.z + 2 })
		expect(canUse(r, 'a', 'spore', t.id)).toBeNull()
	})
})

describe('靴油與耐火泥', () => {
	it('每回合第一步省 1 點，第二步照常；怕火一點', () => {
		const { r, p, use } = fight()
		const to = { x: p.x + 1.5, z: p.z }
		const plain = planMove(r, 'a', to)!.cost
		const fire = resistOf(soakedHero(r, p).resists, 'fire')
		expect(use('dubbin')).toBe(true)
		expect(planMove(r, 'a', to)!.cost).toBe(plain - 1)
		expect(resistOf(soakedHero(r, p).resists, 'fire')).toBeLessThan(fire)
		p.hops = 1
		expect(planMove(r, 'a', to)!.cost).toBe(plain)
	})
	it('糊上泥先悶熄身上的火，之後比較不怕燒；被水沖就沒了', () => {
		const { r, p, use } = fight()
		const bare = resistOf(soakedHero(r, p).resists, 'fire')
		addStatus(p, 'burning')
		expect(use('clay')).toBe(true)
		expect(hasStatus(p, 'burning')).toBe(false)
		expect(resistOf(soakedHero(r, p).resists, 'fire')).toBeCloseTo(bare + 0.45)
		const { heroes } = planDouse(r, ['water'], p)
		expect(hasStatus({ statuses: heroes.a }, 'caked')).toBe(false)
	})
})

describe('潑水', () => {
	it.each(['dusted', 'mortared', 'crusted', 'daunted', 'rattled', 'dazed'] as StatusId[])(
		'%s 洗得掉，敵我都一樣',
		(id) => {
			const { r, p, foe } = fight()
			for (const who of [p, foe]) {
				addStatus(who, id)
				const { heroes, statuses } = planDouse(r, ['water'], who)
				expect(hasStatus({ statuses: heroes.a ?? statuses[foe.id] }, id)).toBe(false)
			}
			expect(hurtShare(p)).toBeGreaterThan(0)
		},
	)
	it('敷著青苔的多回一回合；身上還濕著就喝不下更多', () => {
		const { r, p } = fight()
		addStatus(p, 'mending')
		const left = () => p.statuses.find((s) => s.id === 'mending')!.left
		const pour = () => (p.statuses = planDouse(r, ['water'], p).heroes.a)
		pour()
		expect(left()).toBe(4)
		pour()
		expect(left()).toBe(4)
	})
})

describe('道具都拿得到', () => {
	it.each(Object.keys(ITEMS) as ItemId[])('%s 至少有一關會發，或路上撿得到', (id) => {
		const issued = Object.values(ENCOUNTERS).some((e) =>
			Object.values(e.packs ?? {}).some((pack) => pack[id]),
		)
		const found = Object.values(AREAS).some((a) =>
			a.def.triggers.some((t) => t instanceof Find && t.what.items?.[id]),
		)
		expect(issued || found).toBe(true)
	})
})
