import './plain.js'
import { describe, expect, it } from 'vitest'
import {
	BODY_BLAST,
	type BossRoomState,
	bossTick,
	canKindle,
	edgeGap,
	foeById,
	joinBossRoom,
	leadFoe,
	newBossRoom,
	startBossMatch,
	submitBossBeat,
	WHIFF_MS,
} from '../src/rules/battle.js'
import { readBoard } from '../src/rules/battleBot.js'
import { douse } from '../src/rules/body.js'
import { HEROES, sourcesOf } from '../src/rules/heroes.js'
import { BLAST_BOSS, BLAST_HERO } from '../src/rules/reactions.js'
import { CAST_COST, ElementSource } from '../src/rules/sources.js'
import { addStatus, hasStatus, MAX_STATUSES, type StatusState } from '../src/rules/status.js'
import type { Element } from '../src/rules/surfaces.js'
import { Body, Floor, Target, targetOf } from '../src/rules/targets.js'

const [KNIGHT, MAGE, ARCHER, PALADIN] = [0, 1, 2, 3]
function match(heroes: number[], bossId?: string): BossRoomState {
	const r = newBossRoom(bossId)
	heroes.forEach((_, i) => joinBossRoom(r, { uid: `p${i}`, name: `p${i}` }))
	heroes.forEach((h, i) => (r.players[`p${i}`].hero = h))
	startBossMatch(r, { uid: 'p0', name: 'p0' }, 0)
	r.props = []
	return r
}
const act = (r: BossRoomState, input: object, uid = 'p0') =>
	submitBossBeat(r, uid, { qte: 'good', ...input }, 1000).accepted
const throwAt = (r: BossRoomState, element: Element, foe = leadFoe(r).id, uid = 'p0') =>
	act(r, { kind: 'cast', element, foe }, uid)
/** 這回合誰都打不到，直接到下一回合 */
function pass(r: BossRoomState) {
	for (const f of r.foes) f.candidates = [[], []]
	for (const u of r.seatOrder) act(r, { kind: 'end' }, u)
	for (let i = 1; i < 6 && r.phase === 'boss_turn'; i++) bossTick(r, 1000 + i * (4000 + WHIFF_MS))
}
const ids = (r: BossRoomState, i = 0) => r.foes[i].statuses.map((s) => s.id)

describe('來源', () => {
	it('來源與目標的基底都是抽象的，新的一種只要補上自己的部分', () => {
		class Free extends ElementSource {
			readonly delivery = 'spell'
			readonly range = 3
			left() {
				return 1
			}
			protected spend() {}
		}
		const p = { ap: 2, casts: 0, flasks: {} }
		const s = new Free('fire')
		expect(s.ready(p)).toBe(true)
		s.pay(p)
		expect(p.ap).toBe(2 - CAST_COST)
		expect(Target.prototype).not.toHaveProperty('plan')
	})
	it('四個人帶的都不一樣，用不到的就沒有', () => {
		const list = HEROES.map((_, hero) =>
			sourcesOf({ hero, flasks: HEROES[hero].flasks }).map((s) => s.delivery + s.element),
		)
		expect(new Set(list.map(String)).size).toBe(4)
		expect(list[MAGE]).toEqual(['spellice', 'spellwater', 'throwfire'])
		expect(throwAt(match([PALADIN]), 'fire')).toBe(false)
	})
	it('瓶子用完就沒了，過回合、被救起都不會補；別場重新給', () => {
		const r = match([KNIGHT, PALADIN])
		const { p0 } = r.players
		expect(throwAt(r, 'fire')).toBe(true)
		expect(p0.flasks.fire).toBe(0)
		pass(r)
		expect(p0.ap).toBeGreaterThan(CAST_COST)
		expect(throwAt(r, 'fire')).toBe(false)
		Object.assign(p0, { hp: 0, downed: true, x: 0, z: 4 })
		Object.assign(r.players.p1, { x: 0.8, z: 4 })
		expect(act(r, { kind: 'rescue', target: 'p0' }, 'p1')).toBe(true)
		expect(p0.flasks.fire).toBe(0)
		expect(HEROES[KNIGHT].flasks).toEqual(match([KNIGHT]).players.p0.flasks)
	})
	it('法師一回合施兩次法，瓶子另外算；其他人只受瓶數與點數限制', () => {
		const r = match([MAGE])
		expect(throwAt(r, 'water')).toBe(true)
		expect(throwAt(r, 'ice')).toBe(true)
		expect(throwAt(r, 'ice')).toBe(false)
		expect(throwAt(r, 'fire')).toBe(true)
		pass(r)
		expect(throwAt(r, 'ice')).toBe(true)
	})
	it('沒點數就不能用，被拒時什麼都沒扣', () => {
		const r = match([KNIGHT])
		r.players.p0.ap = 0
		expect(throwAt(r, 'oil')).toBe(false)
		expect(r.players.p0.flasks).toEqual(HEROES[KNIGHT].flasks)
	})
})

describe('打中的是身體', () => {
	it('丟在赫蘭前面的地上，傷不到他，也不會沾到他', () => {
		const r = match([KNIGHT])
		const { hp } = leadFoe(r)
		const at = { x: 0, z: -1.4 }
		expect(act(r, { kind: 'cast', element: 'oil', ...at })).toBe(true)
		expect(act(r, { kind: 'cast', element: 'fire', ...at })).toBe(true)
		expect(r.spill!.reactions.map((e) => [e.type, e.foes])).toEqual([['blast', {}]])
		pass(r)
		expect(leadFoe(r).hp).toBe(hp)
		expect(ids(r)).toEqual([])
	})
	it('對著他丟：地上不留東西，先油後火就爆燃，之後身上繼續燒', () => {
		const r = match([KNIGHT])
		const { hp } = leadFoe(r)
		throwAt(r, 'oil')
		expect(ids(r)).toEqual(['oiled'])
		throwAt(r, 'fire')
		expect(r.surfaces).toEqual([])
		expect(hp - leadFoe(r).hp).toBe(BLAST_BOSS)
		expect(leadFoe(r).statuses).toEqual([{ id: 'burning', left: 3, fed: true }])
		pass(r)
		expect(r.lastDefense!.burnedFoes).toEqual({ herlan: 10 })
	})
	it('先火後油只助燃，不能一直引爆；燒完就熄', () => {
		const r = match([KNIGHT])
		const { hp } = leadFoe(r)
		throwAt(r, 'fire')
		throwAt(r, 'oil')
		expect(r.spill!.reactions[0]).toMatchObject({ type: 'flare', foes: {} })
		expect(leadFoe(r).hp).toBe(hp)
		for (let i = 0; i < 3; i++) pass(r)
		expect(ids(r)).toEqual([])
		expect(hp - leadFoe(r).hp).toBe(30)
	})
	it('距離量到身體邊緣：開場就丟得到，太遠、指名不存在或倒下的都不行', () => {
		const r = match([KNIGHT])
		expect(edgeGap(r, leadFoe(r), r.players.p0)).toBeLessThan(7)
		expect(throwAt(r, 'oil', 'nobody')).toBe(false)
		expect(targetOf(r, { foe: 'nobody', x: 0, z: 0 })).toBeNull()
		Object.assign(r.players.p0, { x: 0, z: 8.8 })
		expect(throwAt(r, 'oil')).toBe(false)
		const c = match([KNIGHT], 'court')
		foeById(c, 'left')!.hp = 0
		expect(throwAt(c, 'oil', 'left')).toBe(false)
		expect(c.players.p0.flasks.oil).toBe(2)
	})
	it('貼著他的人會被波及，站開就不會；預覽就是結果', () => {
		const r = match([KNIGHT, PALADIN, MAGE])
		const edge = 3.6
		Object.assign(r.players.p1, { x: 0, z: -5.6 + edge + BODY_BLAST - 0.1 })
		Object.assign(r.players.p2, { x: 0, z: -5.6 + edge + BODY_BLAST + 0.1 })
		throwAt(r, 'oil')
		const plan = new Body(r, leadFoe(r)).plan('p0', 'fire')
		expect(plan.reactions[0].hurt).toEqual({ p1: BLAST_HERO })
		const { hp } = r.players.p1
		throwAt(r, 'fire')
		expect(hp - r.players.p1.hp).toBe(BLAST_HERO)
		expect(leadFoe(r).statuses).toEqual(plan.statuses.herlan)
		expect(r.spill).toMatchObject({ foe: 'herlan', via: 'throw', reactions: plan.reactions })
	})
	it('走在地上的敵人要踩進去才算，站在邊上不算', () => {
		const r = match([KNIGHT], 'court')
		const guard = foeById(r, 'left')!
		r.surfaces = new Floor(r, { x: guard.x, z: guard.z + 1.4 }).plan('p0', 'fire').surfaces
		const { hp } = guard
		pass(r)
		expect(hp - foeById(r, 'left')!.hp).toBe(7)
		const s = match([KNIGHT], 'court')
		const g = foeById(s, 'left')!
		s.surfaces = new Floor(s, { x: g.x, z: g.z + 1.6 }).plan('p0', 'fire').surfaces
		pass(s)
		expect(foeById(s, 'left')!.hp).toBe(hp)
	})
	it('身上的火與腳下的火只算比較痛的那一處', () => {
		const r = match([KNIGHT], 'court')
		const guard = foeById(r, 'left')!
		r.surfaces = new Floor(r, guard).plan('p0', 'fire').surfaces
		addStatus(guard, 'burning')
		const { hp } = guard
		pass(r)
		expect(hp - foeById(r, 'left')!.hp).toBe(7)
	})
})

describe('冰與水', () => {
	it.each([
		['water', 'ice'],
		['ice', 'water'],
	] as const)('%s 再 %s：凍住，水和冰都用掉', (a, b) => {
		const { statuses, reactions } = douse([], [a, b])
		expect(reactions).toEqual([{ type: 'freeze' }])
		expect(statuses.map((s) => s.id)).toEqual(['frozen'])
	})
	it('只有冰是變慢：這回合不出快刀，也不少打', () => {
		const r = match([MAGE])
		throwAt(r, 'ice')
		expect(ids(r)).toEqual(['chilled'])
		for (let seed = 1; seed < 60; seed++) {
			const x = structuredClone(r)
			x.seed = seed
			leadFoe(x).candidates = [[], []]
			act(x, { kind: 'end' })
			expect(x.strike!.tempo).not.toBe('quick')
		}
	})
	it('水澆熄身上的火，火也燒乾身上的水', () => {
		expect(douse([{ id: 'burning', left: 2 }], ['water'])).toEqual({
			statuses: [],
			reactions: [{ type: 'steam' }],
		})
		expect(douse([{ id: 'wet', left: 2 }], ['fire'])).toEqual({
			statuses: [],
			reactions: [{ type: 'steam' }],
		})
	})
	it('剛解凍時凍不住，冰還留在身上', () => {
		const { statuses } = douse([{ id: 'thawed', left: 1 }], ['water', 'ice'])
		expect(statuses.map((s) => s.id)).toEqual(['thawed', 'chilled'])
	})
})

describe('身上最多兩種', () => {
	it('新的擠掉最舊的，抗性不佔位置也擠不掉', () => {
		const list: StatusState[] = [
			{ id: 'thawed', left: 1 },
			{ id: 'chilled', left: 2 },
			{ id: 'burning', left: 2 },
		]
		const { statuses } = douse(list, ['oil', 'ice'])
		expect(statuses.filter((s) => s.id !== 'thawed').length).toBeLessThanOrEqual(MAX_STATUSES)
		expect(statuses[0]).toEqual({ id: 'thawed', left: 1 })
	})
	it('凍結被擠掉也算解凍，不能馬上再凍一次', () => {
		const r = match([KNIGHT])
		const foe = leadFoe(r)
		for (const id of ['frozen', 'chilled', 'burning'] as const) addStatus(foe, id)
		expect(ids(r).sort()).toEqual(['burning', 'chilled', 'thawed'])
		addStatus(foe, 'frozen')
		expect(hasStatus(foe, 'frozen')).toBe(false)
	})
	it('推算不改動原本的資料', () => {
		const list = Object.freeze([Object.freeze({ id: 'oiled', left: 2 })]) as StatusState[]
		expect(() => douse(list, ['fire', 'water', 'ice'])).not.toThrow()
	})
})

describe('沾火', () => {
	const BY_FIRE = { x: 5.2, z: -1 }
	it('弓手站在火旁才能沾，不花點；下一箭點著對手，之後就用掉了', () => {
		const r = match([ARCHER])
		const { p0 } = r.players
		expect(act(r, { kind: 'kindle' })).toBe(false)
		Object.assign(p0, BY_FIRE)
		const { ap } = p0
		expect(act(r, { kind: 'kindle' })).toBe(true)
		expect(act(r, { kind: 'kindle' })).toBe(false)
		expect(p0.ap).toBe(ap)
		expect(act(r, { kind: 'attack', card: 'steady' })).toBe(true)
		expect(ids(r)).toEqual(['burning'])
		expect(r.spill).toMatchObject({ via: 'arrow', element: 'fire', foe: 'herlan' })
		expect(hasStatus(p0, 'kindled')).toBe(false)
		expect(canKindle(r, 'p0')).toBe(false)
	})
	it('對方沾了油，帶火的箭就引爆', () => {
		const r = match([ARCHER])
		Object.assign(r.players.p0, BY_FIRE)
		throwAt(r, 'oil')
		act(r, { kind: 'kindle' })
		const { hp } = leadFoe(r)
		act(r, { kind: 'attack', card: 'steady' })
		expect(hp - leadFoe(r).hp).toBe(r.lastAction!.damage + BLAST_BOSS)
	})
	it('地上的火、燒著的木架也能沾；高台上搆不到橋面的', () => {
		const r = match([ARCHER])
		const at = { x: 0, z: 4 }
		Object.assign(r.players.p0, at)
		r.surfaces = new Floor(r, { x: 0, z: 2 }).plan('p0', 'fire').surfaces
		expect(canKindle(r, 'p0')).toBe(true)
		r.surfaces = []
		expect(canKindle(r, 'p0')).toBe(false)
		r.props = [{ kind: 'rack', x: 1, z: 4, standing: true, burn: 1 }]
		expect(canKindle(r, 'p0')).toBe(true)
		Object.assign(r.players.p0, { x: -3.5, z: 7 })
		r.props = [{ kind: 'rack', x: -2.6, z: 7, standing: true, burn: 1 }]
		expect(canKindle(r, 'p0')).toBe(false)
	})
	it('沒射出去，過了這回合就熄了；別人不會這招', () => {
		const r = match([ARCHER, KNIGHT])
		Object.assign(r.players.p0, BY_FIRE)
		Object.assign(r.players.p1, { x: -5.2, z: -1 })
		expect(act(r, { kind: 'kindle' }, 'p1')).toBe(false)
		act(r, { kind: 'kindle' })
		pass(r)
		expect(hasStatus(r.players.p0, 'kindled')).toBe(false)
	})
})

describe('AI', () => {
	const taste = { parry: 0.4, fear: 1.5, keepFire: true }
	it('他身上燒著自己人的火時，絕不潑水', () => {
		for (const hero of [MAGE, PALADIN])
			for (let seed = 1; seed < 12; seed++) {
				const r = match([hero, KNIGHT])
				r.seed = seed
				addStatus(leadFoe(r), 'burning')
				for (let i = 0; i < 6; i++) {
					const input = readBoard(r, 'p0', taste)
					expect(input.kind === 'cast' && input.element === 'water' && !!input.foe).toBe(false)
					if (!submitBossBeat(r, 'p0', input, 1000).accepted || input.kind === 'end') break
				}
			}
	})
	it('他沾著油，手上有火就會點', () => {
		const r = match([KNIGHT])
		addStatus(leadFoe(r), 'oiled')
		const seen: object[] = []
		for (let i = 0; i < 6; i++) {
			const input = readBoard(r, 'p0', taste)
			seen.push(input)
			if (input.kind === 'end' || !submitBossBeat(r, 'p0', input, 1000).accepted) break
		}
		expect(seen).toContainEqual(
			expect.objectContaining({ kind: 'cast', element: 'fire', foe: 'herlan' }),
		)
	})
	it('弓手站在火旁、還有一箭可射，就會先沾火', () => {
		const r = match([ARCHER])
		Object.assign(r.players.p0, { x: 5.2, z: -1 })
		expect(readBoard(r, 'p0', taste)).toEqual({ kind: 'kindle' })
	})
})
