import { describe, expect, it } from 'vitest'
import {
	type BossRoomState,
	bossTick,
	footHas,
	joinBossRoom,
	newBossRoom,
	planMove,
	setBossBots,
	startBossMatch,
	strikesOf,
	submitBossBeat,
	WHIFF_MS,
	leadFoe,
} from '../src/rules/battle.js'
import { BLAST_BOSS, BLAST_HERO, pour } from '../src/rules/reactions.js'
import { ageGround, OIL_FIRE_TURNS, SPREAD_MAX } from '../src/rules/ground.js'
import { addStatus, hasStatus } from '../src/rules/status.js'
import { tickBossRoom } from '../src/rules/battleBot.js'
import { HEROES } from '../src/rules/heroes.js'
import { type Element, MAX_SURFACES, type Surface } from '../src/rules/surfaces.js'

const at = (kind: Element, x = 0, z = 0, high = false) => ({
	kind,
	x,
	z,
	r: 1.5,
	high,
	left: 2,
	by: 'p0',
})
const pourAll = (...adds: ReturnType<typeof at>[]) => {
	let list: Surface[] = []
	const types: string[] = []
	for (const a of adds) {
		const r = pour(list, a)
		list = r.list
		types.push(...r.reactions.map((e) => e.type))
	}
	return { kinds: list.map((s) => s.kind).sort(), types, list }
}

function room(n = 1, hero = 0): BossRoomState {
	const r = newBossRoom()
	for (let i = 0; i < n; i++) joinBossRoom(r, { uid: `p${i}`, name: `p${i}` })
	r.players.p0.hero = hero
	startBossMatch(r, { uid: 'p0', name: 'p0' }, 0)
	r.props = []
	return r
}
const BURN_HERO = 10
const BURN_BOSS = 7
const FOOT = { x: 0, z: -1 }
const cast = (r: BossRoomState, element: Element, to = FOOT, uid = 'p0') =>
	submitBossBeat(r, uid, { kind: 'cast', element, ...to }, 1000).accepted
/** 讓這回合的攻擊打不到任何人，直接演到下一回合 */
function pass(r: BossRoomState) {
	leadFoe(r).candidates = [[], []]
	for (const u of r.seatOrder) submitBossBeat(r, u, { kind: 'end' }, 1000)
	bossTick(r, 1000 + 4000 + WHIFF_MS)
}

describe('元素反應', () => {
	it.each([
		['water', 'fire', ['steam'], ['steam']],
		['water', 'ice', ['freeze'], ['ice', 'ice']],
	] as const)('%s 與 %s：先放哪個結果都一樣', (a, b, types, kinds) => {
		for (const [p, q] of [
			[at(a), at(b, 1)],
			[at(b, 1), at(a)],
		]) {
			const r = pourAll(p, q)
			expect(r.types).toEqual(types)
			expect(r.kinds).toEqual(kinds)
		}
	})
	it('沒列出的組合並存，不反應', () => {
		for (const [a, b] of [
			['fire', 'ice'],
			['oil', 'water'],
			['oil', 'ice'],
		] as const)
			expect(pourAll(at(a), at(b, 1))).toMatchObject({ types: [], kinds: [a, b].sort() })
	})
	it('連在一起的油一路炸過去，而且會停', () => {
		const oils = Array.from({ length: 6 }, (_, i) => at('oil', i * 2.4))
		const r = pourAll(...oils, at('fire', -1.5))
		expect(r.types).toEqual(Array(6).fill('blast'))
		expect(r.kinds).toEqual(Array(6).fill('fire'))
	})
	it('高台與橋面互不影響，數量有上限', () => {
		expect(pourAll(at('oil'), at('fire', 0, 0, true)).types).toEqual([])
		const many = Array.from({ length: 20 }, (_, i) => at('oil', i * 5))
		expect(pourAll(...many).list).toHaveLength(MAX_SURFACES)
	})
	it('每位英雄自己的兩種就能反應', () => {
		for (const {
			elements: [a, b],
		} of HEROES)
			expect(pourAll(at(a), at(b)).types).toHaveLength(1)
	})
})

describe('施放', () => {
	it('一回合一次、花一點，不佔出招；別人的元素、太遠、懸空、壞座標都不行', () => {
		const r = room()
		Object.assign(r.players.p0, { x: 0, z: 2 })
		expect(cast(r, 'ice')).toBe(false)
		expect(cast(r, 'oil', { x: 0, z: 40 })).toBe(false)
		expect(cast(r, 'oil', { x: 4.5, z: 2 })).toBe(false)
		expect(cast(r, 'oil', { x: NaN, z: 0 })).toBe(false)
		expect(cast(r, 'oil')).toBe(true)
		expect(r.players.p0.ap).toBe(3)
		expect(cast(r, 'fire')).toBe(false)
		expect(submitBossBeat(r, 'p0', { kind: 'attack', card: 'steady' }, 1000).accepted).toBe(true)
	})
	it('單人兩回合接出爆燃：炸到魔王，也炸到站太近的人', () => {
		const r = room()
		Object.assign(r.players.p0, { x: 0, z: 0.4 })
		cast(r, 'oil')
		pass(r)
		const { hp } = leadFoe(r)
		expect(cast(r, 'fire')).toBe(true)
		expect(hp - leadFoe(r).hp).toBe(BLAST_BOSS)
		expect(r.players.p0.hp).toBe(r.players.p0.maxHp - BLAST_HERO)
		expect(r.spill!.reactions[0]).toMatchObject({ type: 'blast', hurt: { p0: BLAST_HERO } })
	})
	it('紀錄的是真正扣掉的血，連環爆不重複算倒下的人', () => {
		const r = room(2)
		Object.assign(r.players.p1, { x: 0, z: 0.4, hp: 20 })
		Object.assign(r.players.p0, { x: 0, z: 4 })
		r.surfaces = [
			{ ...at('oil', 0, 0), id: 1 },
			{ ...at('oil', 0.4, 0), id: 2 },
			{ ...at('oil', -0.4, 0), id: 3 },
		]
		cast(r, 'fire')
		expect(r.spill!.reactions.map((e) => e.hurt.p1 ?? 0)).toEqual([16, 4, 0])
		expect(r.players.p1.hp).toBe(0)
	})
	it('炸倒最後一個人就結束，不會卡住', () => {
		const r = room()
		Object.assign(r.players.p0, { x: 0, z: 0.4, hp: 5 })
		cast(r, 'oil')
		pass(r)
		cast(r, 'fire')
		expect(r.status).toBe('finished')
		expect(r.winner).toBe('boss')
	})
	it('炸倒還沒結束回合的隊友，其他人都結束時照樣推進', () => {
		const r = room(2)
		Object.assign(r.players.p1, { x: 0, z: 0.4, hp: 5 })
		Object.assign(r.players.p0, { x: 0, z: 4 })
		r.surfaces = [{ ...at('oil', 0, -1), id: 1 }]
		cast(r, 'fire')
		expect(r.players.p1.downed).toBe(true)
		submitBossBeat(r, 'p0', { kind: 'end' }, 1000)
		expect(r.phase).toBe('boss_turn')
	})
})

it('隊友剛放完，AI 會等演出，不會同一刻蓋掉', () => {
	const r = newBossRoom()
	joinBossRoom(r, { uid: 'p0', name: 'p0' })
	setBossBots(r, 'p0', 3)
	startBossMatch(r, { uid: 'p0', name: 'p0' }, 0)
	const now = 60_000
	const { x, z } = r.players.p0
	expect(submitBossBeat(r, 'p0', { kind: 'cast', element: 'oil', x, z }, now).accepted).toBe(true)
	const { seq } = r.spill!
	tickBossRoom(r, now)
	expect(r.spill!.seq).toBe(seq)
	expect(r.actionSeq).toBe(0)
})

describe('地面的作用', () => {
	it('火燒站在上面的人與腳邊的魔王，兩回合後熄滅', () => {
		const r = room()
		Object.assign(r.players.p0, { x: 0, z: 0 })
		cast(r, 'fire')
		const { hp } = leadFoe(r)
		pass(r)
		expect(r.players.p0.hp).toBe(r.players.p0.maxHp - BURN_HERO)
		expect(hp - leadFoe(r).hp).toBe(BURN_BOSS)
		expect(r.lastDefense).toMatchObject({
			burned: { p0: BURN_HERO },
			burnedFoes: { herlan: BURN_BOSS },
		})
		pass(r)
		expect(r.surfaces).toEqual([])
	})
	it('橋面的火燒不到高台上的人', () => {
		const r = room()
		Object.assign(r.players.p0, { x: -3.5, z: 6 })
		r.surfaces = [{ ...at('fire', -2.5, 6), id: 1 }]
		pass(r)
		expect(r.players.p0.hp).toBe(r.players.p0.maxHp)
	})
	it('冰上滑行不花點數', () => {
		const r = room()
		Object.assign(r.players.p0, { x: 0, z: 6 })
		const to = { x: 0, z: 1.5 }
		const dry = planMove(r, 'p0', to)!.cost
		r.surfaces = [{ ...at('ice', 0, 4), id: 1 }]
		expect(planMove(r, 'p0', to)!.cost).toBe(dry - 1)
	})
	it('腳邊凍住：多段招少一段，單段招留到下一次', () => {
		const r = room(1, 1)
		cast(r, 'water')
		pass(r)
		cast(r, 'ice')
		expect(hasStatus(leadFoe(r), 'frozen')).toBe(true)
		expect(footHas(r, leadFoe(r), 'ice')).toBe(true)
		leadFoe(r).move = 'drag'
		expect(strikesOf(r, leadFoe(r))).toBe(1)
		pass(r)
		expect(hasStatus(leadFoe(r), 'frozen')).toBe(true)
		leadFoe(r).move = 'rain'
		leadFoe(r).candidates = [[], []]
		submitBossBeat(r, 'p0', { kind: 'end' }, 1000)
		expect(r.strike!.hits).toHaveLength(2)
		expect(r.strike!.tempo).not.toBe('quick')
		expect(hasStatus(leadFoe(r), 'frozen')).toBe(false)
	})
	it('蒸汽藏住人：少挨一段，拖拽整招落空，也不消耗石柱', () => {
		for (const [move, hits] of [
			['slam', 1],
			['drag', 0],
		] as const) {
			const r = room()
			const { x, z } = r.players.p0
			r.surfaces = [{ ...at('fire', x, z), kind: 'steam', id: 1 }]
			leadFoe(r).move = move
			const s = { type: 'disc' as const, x, z, r: 3 }
			leadFoe(r).candidates = [[s], [s]]
			submitBossBeat(r, 'p0', { kind: 'end' }, 1000)
			expect(r.pendingHits.p0?.hits.length ?? 0).toBe(hits)
		}
	})
	it('砸地在落點留火，當回合先不燒人', () => {
		const r = room()
		leadFoe(r).move = 'slam'
		const s = { type: 'disc' as const, x: 0, z: 5, r: 0.1 }
		leadFoe(r).candidates = [[s], [s]]
		Object.assign(r.players.p0, { x: 0, z: 4 })
		submitBossBeat(r, 'p0', { kind: 'end' }, 1000)
		bossTick(r, 30_000)
		expect(r.surfaces).toMatchObject([{ kind: 'fire', x: 0, z: 5, by: '' }])
		expect(r.lastDefense!.burned).toEqual({})
	})
})

it('四人 AI 場：會用元素、會接反應，而且打得完', () => {
	let casts = 0
	let reacted = 0
	// 種子是隨機的，一場可能很快就輸，看六場合計
	for (let g = 0; g < 6; g++) {
		const r = newBossRoom()
		joinBossRoom(r, { uid: 'p0', name: 'p0' })
		setBossBots(r, 'p0', 3)
		startBossMatch(r, { uid: 'p0', name: 'p0' }, 0)
		let seen = 0
		for (let now = 0; now < 1_200_000 && r.status === 'playing'; now += 200) {
			if (r.phase === 'player_turn' && !r.actedUids.includes('p0'))
				submitBossBeat(r, 'p0', { kind: 'end' }, now)
			tickBossRoom(r, now)
			if (r.spill && r.spill.seq !== seen) {
				seen = r.spill.seq
				if (r.spill.by) casts++
				reacted += r.spill.reactions.length
			}
		}
		expect(r.status).toBe('finished')
	}
	expect(casts).toBeGreaterThan(24)
	expect(reacted).toBeGreaterThan(8)
})

it('剛解凍的下一回合凍不住，再下一回合又可以', () => {
	const r = room()
	addStatus(leadFoe(r), 'frozen')
	leadFoe(r).move = 'sweep'
	pass(r)
	expect(hasStatus(leadFoe(r), 'thawed')).toBe(true)
	addStatus(leadFoe(r), 'frozen')
	expect(hasStatus(leadFoe(r), 'frozen')).toBe(false)
	pass(r)
	addStatus(leadFoe(r), 'frozen')
	expect(hasStatus(leadFoe(r), 'frozen')).toBe(true)
})

describe('油助燃與蔓延', () => {
	it('火丟到油上：炸一次，整片燒成更旺更久的火', () => {
		const r = pourAll(at('oil'), at('fire', 1))
		expect(r.types).toEqual(['blast'])
		expect(r.list).toMatchObject([{ kind: 'fire', x: 0, fed: true, left: OIL_FIRE_TURNS }])
	})
	it('油倒進火裡：不爆炸，火勢延長；連油也一起燒過去', () => {
		const r = pourAll(at('fire'), at('oil', 1))
		expect(r.types).toEqual(['flare'])
		expect(r.list.every((s) => s.kind === 'fire' && s.fed && s.left === OIL_FIRE_TURNS)).toBe(true)
		const chain = pourAll(at('fire'), at('oil', 5), at('oil', 2.5))
		expect(chain.types).toEqual(['flare', 'flare'])
		expect(chain.kinds).toEqual(['fire', 'fire', 'fire'])
	})
	it('倒在火的正中央：同一團火變旺，不疊成兩塊', () => {
		const r = pourAll(at('oil'), at('fire'), at('oil', 0.1))
		expect(r.types).toEqual(['blast', 'flare'])
		expect(r.list).toHaveLength(1)
	})
	it('不能每回合重複引爆：腳邊還在燒時，再倒油只會助燃', () => {
		const r = room()
		Object.assign(r.players.p0, { x: 0, z: 4 })
		cast(r, 'oil')
		pass(r)
		cast(r, 'fire')
		pass(r)
		const { hp } = leadFoe(r)
		cast(r, 'oil')
		expect(r.spill!.reactions.map((e) => e.type)).toEqual(['flare'])
		expect(leadFoe(r).hp).toBe(hp)
	})
	it('在油火上再放一把火，不會把它變小', () => {
		const r = pourAll(at('oil'), at('fire'), at('fire', 0.2))
		expect(r.list).toMatchObject([{ fed: true, left: OIL_FIRE_TURNS }])
	})
	it('油火每回合往外擴，碰到別灘油就燒過去；普通的火不會', () => {
		const list = [
			{ ...at('fire'), id: 1, left: 3, fed: true },
			{ ...at('oil', 3.3), id: 2 },
			{ ...at('oil', 6.6), id: 3 },
		]
		const one = ageGround(list)
		expect(one.lit).toBe(1)
		expect(one.list.map((s) => s.kind)).toEqual(['fire', 'fire', 'oil'])
		expect(one.list[0].r).toBeGreaterThan(1.5)
		expect(ageGround([{ ...list[0], fed: false }, list[1]]).lit).toBe(0)
		let big = list.slice(0, 1).map((s) => ({ ...s, left: 20 }))
		for (let i = 0; i < 9; i++) big = ageGround(big).list as typeof big
		expect(big[0].r).toBe(SPREAD_MAX)
	})
	it('旁邊有水或冰，火勢就擴不出去', () => {
		const fire = { ...at('fire'), id: 1, left: 3, fed: true }
		expect(ageGround([fire, { ...at('ice', 2.8), id: 2 }]).list[0].r).toBe(1.5)
	})
	it('油火燒得比較痛', () => {
		const r = room()
		Object.assign(r.players.p0, { x: 0, z: 0 })
		r.surfaces = [{ ...at('fire', 0, -1), id: 1, left: 3, fed: true }]
		const { hp } = leadFoe(r)
		pass(r)
		expect(r.players.p0.hp).toBe(r.players.p0.maxHp - 14)
		expect(hp - leadFoe(r).hp).toBe(10)
	})
})
