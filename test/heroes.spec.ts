import { describe, expect, it } from 'vitest'
import {
	activeSeats,
	type BossRoomState,
	canCast,
	castsLeft,
	chooseBossHero,
	counterFrom,
	joinBossRoom,
	newBossRoom,
	planMove,
	setBossBots,
	startBossMatch,
	submitBossBeat,
	leadFoe,
	isNear,
} from '../src/rules/battle.js'
import { dist, type Vec } from '../src/rules/arena.js'
import { HEROES, heroOf } from '../src/rules/heroes.js'
import { natureOf } from '../src/rules/natures.js'
import { POLICIES, simulate } from './battleBalance.js'

const [KNIGHT, MAGE, ARCHER, PALADIN] = [0, 1, 2, 3]
const FULL = [{ type: 'ring' as const, from: 0, to: 40 }]

/** 指定角色開打，沒有石柱擋路 */
function party(...heroes: number[]): BossRoomState {
	const r = newBossRoom('herlan')
	heroes.forEach((_, i) => joinBossRoom(r, { uid: `p${i}`, name: `p${i}` }))
	heroes.forEach((h, i) => chooseBossHero(r, `p${i}`, h))
	startBossMatch(r, { uid: 'p0', name: 'p0' }, 0)
	r.props = r.props.map((c) => ({ ...c, standing: false }))
	return r
}
const put = (r: BossRoomState, uid: string, at: Vec) =>
	Object.assign(r.players[uid], at, { from: { ...at } })

describe('英雄的差異', () => {
	it('每位英雄的血量、腳程、元素都由自己決定', () => {
		const r = party(KNIGHT, MAGE, ARCHER, PALADIN)
		expect(r.seatOrder.map((u) => r.players[u].maxHp)).toEqual(HEROES.map((h) => h.maxHp))
		expect(r.partyMaxHp).toBe(HEROES.reduce((n, h) => n + h.maxHp, 0))
	})
	it('大廳換角色，血量跟著換；被換走的 AI 也是', () => {
		const r = newBossRoom('herlan')
		joinBossRoom(r, { uid: 'p0', name: 'p0' })
		setBossBots(r, 'p0', 1)
		const bot = r.seatOrder[1]
		chooseBossHero(r, 'p0', r.players[bot].hero)
		for (const u of r.seatOrder) expect(r.players[u].hp).toBe(heroOf(r.players[u]).maxHp)
	})
	it('同樣一點，弓手走得比聖騎士遠', () => {
		const cost = (h: number) => {
			const r = party(h)
			put(r, 'p0', { x: 0, z: 1 })
			return planMove(r, 'p0', { x: 0, z: 6.5 })!.cost
		}
		expect(cost(ARCHER)).toBeLessThan(cost(PALADIN))
	})
	it('弓手上高台不多花點數', () => {
		const cost = (h: number) => {
			const r = party(h)
			put(r, 'p0', { x: -2.9, z: 7 })
			return planMove(r, 'p0', { x: -4, z: 7 })!.cost
		}
		expect(cost(ARCHER)).toBe(1)
		expect(cost(MAGE)).toBe(2)
	})
	it('法師一回合放兩次元素，其他人一次', () => {
		for (const h of [KNIGHT, MAGE, ARCHER, PALADIN]) {
			const r = party(h)
			const at = { x: 0, z: 1 }
			const element = heroOf(r.players.p0).elements[0]
			let n = 0
			while (canCast(r, 'p0', element, at)) {
				expect(submitBossBeat(r, 'p0', { kind: 'cast', element, ...at }, 1000).accepted).toBe(true)
				n++
			}
			expect(n).toBe(h === MAGE ? 2 : 1)
			expect(castsLeft(r.players.p0)).toBe(0)
		}
	})
	it('騎士的反擊最痛', () => {
		const at = { x: 0, z: -1.5 }
		const solo = (h: number) => {
			const r = party(h)
			return [r, leadFoe(r)] as const
		}
		const hit = (h: number) => counterFrom(...solo(h), 'p0', at)
		for (const h of [MAGE, ARCHER, PALADIN]) expect(hit(KNIGHT)).toBeGreaterThan(hit(h))
	})
})

describe('聖騎士替人擋刀', () => {
	/** p0 是聖騎士、p1 是被打的人；全場都會挨打，誰擋下幾段由 parry 決定 */
	function swing(gap: number, set: (r: BossRoomState) => void = () => {}, parry: string[] = []) {
		const r = party(PALADIN, MAGE)
		put(r, 'p0', { x: -1.5, z: 2 })
		put(r, 'p1', { x: -1.5 + gap, z: 2 })
		leadFoe(r).move = 'cleave'
		leadFoe(r).candidates = [FULL, FULL]
		set(r)
		for (const u of r.seatOrder) submitBossBeat(r, u, { kind: 'end' }, 1000)
		const last = Math.max(...Object.values(r.pendingHits).flatMap((p) => p.hits))
		for (const u of Object.keys(r.pendingHits)) {
			const inputs = parry.includes(u)
				? r.pendingHits[u].hits.map((at) => ({ at, mode: 'parry' }))
				: []
			submitBossBeat(r, u, { kind: 'defend', inputs }, 1000 + last + 300)
		}
		return r
	}
	it('近處的隊友少挨一段，自己多扣一段', () => {
		const near = swing(2)
		const far = swing(4.4)
		expect(near.lastDefense!.warded).toHaveLength(1)
		expect(far.lastDefense!.warded).toEqual([])
		expect(near.players.p1.hp).toBeGreaterThan(far.players.p1.hp)
		expect(near.players.p0.hp).toBeLessThan(far.players.p0.hp)
	})
	it('隊友自己全擋下就不插手，反擊照樣觸發', () => {
		const r = swing(2, undefined, ['p1'])
		expect(r.lastDefense!.warded).toEqual([])
		expect(r.lastDefense!.counterTriggered).toBe(true)
	})
	it('擋了自己會倒就不擋', () => {
		const r = swing(2, (q) => (q.players.p0.hp = 5), ['p0'])
		expect(r.lastDefense!.warded).toEqual([])
		expect(r.players.p0.downed).toBe(false)
	})
})

describe('AI 的個性', () => {
	it('每位英雄都有自己的個性', () => {
		expect(new Set(HEROES.map(natureOf)).size).toBe(HEROES.length)
	})
	it('騎士貼身，法師與弓手離得遠；弓手最常換位', () => {
		const sum = HEROES.map(() => ({ n: 0, near: 0, moved: 0 }))
		let phase = ''
		simulate(POLICIES.mixed, 0.4, {
			players: 1,
			bots: 3,
			n: 12,
			watch: (r) => {
				if (r.phase === 'boss_turn' && phase !== 'boss_turn')
					for (const p of activeSeats(r).map((u) => r.players[u])) {
						if (!p.bot) continue
						const s = sum[p.hero]
						s.n++
						if (isNear(r, leadFoe(r), p)) s.near++
						if (dist(p, p.from) >= 1.5) s.moved++
					}
				phase = r.phase
			},
		})
		const near = sum.map((s) => s.near / s.n)
		const moved = sum.map((s) => s.moved / s.n)
		expect(near[KNIGHT]).toBeGreaterThan(0.5)
		expect(near[MAGE]).toBeLessThan(0.3)
		expect(near[ARCHER]).toBeLessThan(0.35)
		expect(moved[ARCHER]).toBe(Math.max(...moved))
	})
})
