import { describe, expect, it } from 'vitest'
import {
	type BossRoomState,
	joinBossRoom,
	newBossRoom,
	planPour,
	startBossMatch,
	submitBossBeat,
} from '../src/rules/battle.js'
import { MAX_HOPS, readBoard } from '../src/rules/battleBot.js'
import { POLICIES, simulate } from './battleBalance.js'

/** 騎士站在自己人的火裡，聖騎士拿著水袋；frail：再挨一下就倒。回傳聖騎士澆熄了幾次 */
function quenched(frail: boolean): number {
	let n = 0
	for (let seed = 1; seed <= 40; seed++) {
		const r = newBossRoom()
		for (const [i, hero] of [3, 0].entries()) {
			joinBossRoom(r, { uid: `p${i}`, name: `p${i}` })
			r.players[`p${i}`].hero = hero
		}
		startBossMatch(r, { uid: 'p0', name: 'p0' }, 0)
		r.seed = seed
		const at = { x: 0, z: 1 }
		Object.assign(r.players.p1, at)
		if (frail) r.players.p1.hp = 6
		r.surfaces = planPour(r, 'p1', 'fire', at).surfaces
		const fire = r.surfaces[0].id
		for (let i = 0; i < 6; i++) {
			const input = readBoard(r, 'p0', { parry: 0.4, fear: 1.5, keepFire: true })
			if (input.kind === 'end' || !submitBossBeat(r, 'p0', input, 1000).accepted) break
			if (r.surfaces.some((s) => s.id === fire)) continue
			n++
			break
		}
	}
	return n
}

describe('AI 與隊友的火', () => {
	it('沒有人快倒時，不澆熄自己人的火', () => {
		expect(quenched(false)).toBe(0)
	})
	it('有人再挨一下就倒，才犧牲火換蒸汽掩護', () => {
		expect(quenched(true)).toBeGreaterThan(0)
	})
	it('仍然會放元素', () => {
		let casts = 0
		let seq = 0
		const watch = ({ spill }: BossRoomState) => {
			if (spill && spill.seq !== seq && spill.by.startsWith('bot')) casts++
			seq = spill?.seq ?? 0
		}
		simulate(POLICIES.alwaysCast, 0.6, { players: 1, bots: 3, n: 8, watch })
		expect(casts).toBeGreaterThan(8 * 3)
	})
})

describe('AI 不會走個沒完', () => {
	it('冰上滑行不花點數，一回合的步數仍有上限', () => {
		let most = 0
		let last = 0
		let idle = 0
		const watch = (r: BossRoomState) => {
			for (const u of r.seatOrder) if (r.players[u].bot) most = Math.max(most, r.players[u].hops)
			idle = r.turnNo === last ? idle + 1 : 0
			last = r.turnNo
			expect(idle).toBeLessThan(60)
		}
		simulate(POLICIES.alwaysCast, 0.6, { players: 1, bots: 3, n: 12, watch })
		expect(most).toBeGreaterThan(1)
		expect(most).toBeLessThanOrEqual(MAX_HOPS)
	})
})
