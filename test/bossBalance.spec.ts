import { describe, expect, it } from 'vitest'
import { POLICIES, simulate } from './bossBalance.js'

describe('boss balance', () => {
	it.each([1, 2, 4])('%i players: reading the board beats every fixed habit', (players) => {
		const mixed = simulate(POLICIES.mixed, 0.5, players).win
		for (const [name, policy] of Object.entries(POLICIES)) {
			if (name === 'mixed') continue
			expect(mixed - simulate(policy, 0.5, players).win, name).toBeGreaterThan(0.05)
		}
	})

	it.each([1, 2, 4])('%i players: standing still never pays off for skilled players', (players) => {
		const mixed = simulate(POLICIES.mixed, 0.7, players)
		const camp = simulate(POLICIES.heavyOnly, 0.7, players)
		expect(mixed.win).toBeGreaterThanOrEqual(camp.win)
		expect(camp.turns - mixed.turns).toBeGreaterThan(1)
		// 幾乎不失誤的人都會贏，差別在快慢
		const fast = simulate(POLICIES.mixed, 0.9, players).turns
		expect(simulate(POLICIES.heavyOnly, 0.9, players).turns - fast).toBeGreaterThan(1)
	})

	it('solo is beatable for beginners and rewards skill, without dragging on', () => {
		const novice = simulate(POLICIES.mixed, 0.4)
		const skilled = simulate(POLICIES.mixed, 0.7)
		expect(novice.win).toBeGreaterThan(0.3)
		expect(novice.win).toBeLessThan(0.7)
		expect(skilled.win).toBeGreaterThan(0.8)
		expect(skilled.turns).toBeLessThan(11)
	})
})
