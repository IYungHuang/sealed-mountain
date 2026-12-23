import { describe, expect, it } from 'vitest'
import { activeSeats, type BossRoomState, moveOf, powerOf, leadFoe } from '../src/rules/battle.js'
import { MAX_HOPS } from '../src/rules/battleBot.js'
import type { Surface } from '../src/rules/surfaces.js'
import { POLICIES, simulate } from './battleBalance.js'

const ours = (s: Surface) => s.kind === 'fire' && !!s.by

/** 打 n 場，數 AI 放水滅掉幾次自己人的火；idle 是當時沒有人快倒的次數 */
function quenched(n: number) {
	const sum = { all: 0, idle: 0, casts: 0 }
	let seq = 0
	let turn = 0
	let frail = false
	let fires: number[] = []
	const watch = (r: BossRoomState) => {
		const { spill } = r
		if (spill && spill.seq !== seq && spill.by.startsWith('bot')) {
			sum.casts++
			const left = r.surfaces.map((s) => s.id)
			// 過回合燒完的不算
			if (
				spill.element === 'water' &&
				turn === r.turnNo &&
				fires.some((id) => !left.includes(id))
			) {
				sum.all++
				if (!frail) sum.idle++
			}
		}
		seq = spill?.seq ?? 0
		turn = r.turnNo
		frail = activeSeats(r).some(
			(u) => r.players[u].hp <= moveOf(r, leadFoe(r)).dmg * powerOf(r, leadFoe(r)),
		)
		fires = r.surfaces.filter(ours).map((s) => s.id)
	}
	simulate(POLICIES.alwaysCast, 0.6, { players: 1, bots: 3, n, watch })
	return sum
}

describe('AI 與隊友的火', () => {
	const r = quenched(8)
	it('沒有人快倒時，不澆熄自己人的火', () => {
		expect(r.idle).toBe(0)
	})
	it('有人再挨一下就倒，才犧牲火換蒸汽掩護', () => {
		expect(r.all).toBeGreaterThan(0)
	})
	it('仍然會放元素', () => {
		expect(r.casts).toBeGreaterThan(8 * 5)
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
