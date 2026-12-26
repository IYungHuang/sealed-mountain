// 預兆：規則說下一回合有事，布景先動起來；發生之後就停
import { describe, expect, it } from 'vitest'
import { OLDTOWN_SET, pieceOf } from '../client/set/index.js'
import { Bubbles, Knocks, Omen, OMENS, Omens, pendingIn } from '../client/set/omens.js'
import { OLDTOWN_FIGHT } from '../src/rules/bosses/goblins.js'

const kitOf = () => {
	const told: { type: string }[] = [],
		smoke: object[] = []
	return {
		told,
		smoke,
		fx: { smoke: (o: object) => smoke.push(o), sound: () => {} },
		tell: (e: { type: string }) => told.push(e),
	}
}
const run = (piece: Omens, ms: number) => {
	for (let t = 0; t < ms; t += 20) piece.step(20)
}

describe('預兆', () => {
	it('有預兆、還沒發生的才算', () => {
		expect(pendingIn({ a: { omen: 2 }, b: { omen: 1, done: 2 } })).toEqual(['a'])
		expect(pendingIn(null)).toEqual([])
	})

	it('有預兆才動，發生之後停下來', () => {
		const kit = kitOf(),
			piece = Object.assign(new Omens(), { signs: { a: { sign: 'knocks', at: [[1, 2, 3]] } } })
		piece.build(kit)
		run(piece, 1000)
		expect(kit.smoke).toHaveLength(0)
		piece.on({ type: 'events', log: { a: { omen: 1 } } })
		run(piece, 1500)
		const seen = kit.smoke.length
		expect(seen).toBeGreaterThan(1)
		piece.on({ type: 'events', log: { a: { omen: 1, done: 2 } } })
		run(piece, 1500)
		expect(kit.smoke).toHaveLength(seen)
	})

	it('冒泡交給水面自己畫，敲三下停三拍', () => {
		const kit = kitOf(),
			at = [[0, 0, 0]]
		new Bubbles({ at }).step(1, kit)
		expect(kit.told[0].type).toBe('stir')
		const knocks = new Knocks({ at })
		for (let i = 0; i < 12; i++) knocks.stir(kit, { x: 0, y: 0, z: 0 }, i)
		expect(kit.smoke).toHaveLength(6)
	})

	it('Omen 是抽象的', () => {
		expect(() => new Omen({ at: [] })).toThrow(/抽象/)
	})

	it('舊地城的每件事都有預兆，樣子都登記過', () => {
		const item = OLDTOWN_SET.pieces.find((p) => p.type === 'omens') as {
			signs: Record<string, { sign: string }>
		}
		expect(Object.keys(item.signs).sort()).toEqual(OLDTOWN_FIGHT.events!.map((e) => e.id).sort())
		for (const { sign } of Object.values(item.signs)) expect(sign in OMENS, sign).toBe(true)
	})

	it('布景資料裡的設定會交給零件', () => {
		const wing = OLDTOWN_SET.pieces.find((p) => p.type === 'dragonwing')!
		expect(pieceOf(wing)).toMatchObject({ every: [120, 240], sun: [-5, 16, -4] })
	})
})
