// 砌死坑道的場地：每一階段都走得通，越打越窄，立東西的地方都在地上
import { describe, expect, it } from 'vitest'
import { findPath, onFloor } from '../src/rules/arena.js'
import { AT_SEALED, SEALED, SEALED_LAYOUTS } from '../src/rules/arenas/sealed.js'
import { lay } from '../src/rules/decks.js'

describe('砌死坑道的場地', () => {
	it.each(SEALED_LAYOUTS)('$id：從起點走得到每一塊地', ({ decks }) => {
		const { floor } = lay(decks)
		for (const from of SEALED.start) expect(onFloor(floor, from)).toBe(true)
		for (const { at } of decks)
			expect(
				findPath(floor, [], SEALED.start[0], { x: (at.x0 + at.x1) / 2, z: (at.z0 + at.z1) / 2 }),
			).toBeTruthy()
	})
	it('越打越窄', () => {
		const area = SEALED_LAYOUTS.map(({ decks }) =>
			decks.reduce((n, { at }) => n + (at.x1 - at.x0) * (at.z1 - at.z0), 0),
		)
		expect(area[0]).toBeGreaterThan(area[1])
		expect(area[1]).toBeGreaterThan(area[2])
	})
	it('撐木與矮牆的位置在最後一階段也站得住', () => {
		const { floor } = lay(SEALED_LAYOUTS.at(-1)!.decks)
		const { braces, courses } = SEALED.marks!
		for (const p of [...braces, ...courses]) expect(onFloor(floor, p)).toBe(true)
		expect(onFloor(SEALED.floor, AT_SEALED)).toBe(true)
	})
})
