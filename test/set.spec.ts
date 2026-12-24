// 直橋的鋪法搬成 Piece 資料。第二個場地只換資料，不改 terrain.js
import { describe, expect, it } from 'vitest'
import { BRIDGE_SET, PIECES, pieceOf } from '../client/set/index.js'

describe('布景', () => {
	it('直橋的每一件都對得到類別', () => {
		expect(BRIDGE_SET.pieces.length).toBeGreaterThan(0)
		for (const item of BRIDGE_SET.pieces) {
			expect(item.type in PIECES, item.type).toBe(true)
			expect(pieceOf(item.type).id).toBe(item.type)
		}
	})

	it('沒登記的零件直接報錯', () => {
		expect(() => pieceOf('nope')).toThrow(/沒有叫/)
	})
})
