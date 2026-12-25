// 階段的開場招：進入那一階段的第一回合一定出，之後不再出現
import { describe, expect, it } from 'vitest'
import {
	announce,
	joinBossRoom,
	leadFoe,
	newBossRoom,
	settleArena,
	startBossMatch,
} from '../src/rules/battle.js'
import { BLACKWING } from '../src/rules/bosses/blackwing.js'

function playing(id: string) {
	const r = newBossRoom(id as never)
	joinBossRoom(r, { uid: 'a', name: 'a' })
	startBossMatch(r, { uid: 'a', name: 'a' }, 0)
	return r
}

describe('階段開場招', () => {
	it('開場招不在平常的輪替裡', () => {
		for (const p of BLACKWING.phases) {
			expect(p.moves).not.toContain('mob')
			expect(p.cycle!.flat()).not.toContain('mob')
		}
	})
	it('黑翼換階段後的第一招是群襲，只有一次', () => {
		const room = playing('shaft')
		const foe = leadFoe(room)
		expect(foe.move).not.toBe('mob')
		foe.stage = 1
		settleArena(room)
		announce(room)
		expect(foe.move).toBe('mob')
		expect(foe.candidates!.every((c) => c.length > 0 && c.length <= 2)).toBe(true)
		for (let i = 0; i < 6; i++) {
			room.turnNo += 1
			announce(room)
			expect(foe.move).not.toBe('mob')
		}
	})
})
