// 卸貨場先用資料與灰盒排出來。直橋那一場不能被換掉。
import { describe, expect, it } from 'vitest'
import { canStand, findPath, onFloor } from '../src/rules/arena.js'
import { ENCOUNTERS } from '../src/rules/battle.js'
import { GATE } from '../src/rules/arenas/gate.js'
import { YARD } from '../src/rules/arenas/yard.js'
import { BridgeSpace, YardSpace } from '../client/game/camera/space.js'
import { BRIDGE_SET, YARD_SET, PIECES, pieceOf } from '../client/set/index.js'
import { viewOf } from '../client/game/views.js'

const HARD = [
	{ x: 6, z: -2 },
	{ x: -6, z: -2 },
	{ x: -6.7, z: 4 },
	{ x: 6.7, z: 6 },
]

describe('卸貨場資料', () => {
	it('直橋還在，卸貨場是另一份', () => {
		expect(ENCOUNTERS.herlan.floor).toEqual(GATE.floor)
		expect(ENCOUNTERS.yard).toBeTruthy()
		expect(ENCOUNTERS.yard.floor).toEqual(YARD.floor)
		expect(YARD.floor).not.toEqual(GATE.floor)
	})

	it('四個難站位與開場站位都踩得到地，而且走得到', () => {
		for (const p of [...YARD.start, ...HARD])
			expect(onFloor(YARD.floor, p), `${p.x},${p.z}`).toBe(true)
		for (const from of YARD.start)
			for (const to of HARD) expect(findPath(YARD.floor, [], from, to)).not.toBeNull()
		for (const p of YARD.start) expect(canStand(YARD.floor, [], [], p)).toBe(true)
	})
})

describe('卸貨場鏡頭空間', () => {
	it('比直橋寬，巨型鏡頭跟著轉', () => {
		const yard = new YardSpace({ zones: YARD.zones })
		const bridge = new BridgeSpace({ zones: GATE.zones })
		expect(yard.aimGiant).toBe(true)
		expect(bridge.aimGiant).toBe(false)
		expect(yard.bounds.box.x1 - yard.bounds.box.x0).toBeGreaterThan(
			bridge.bounds.box.x1 - bridge.bounds.box.x0,
		)
		expect(yard.free({ x: 10, y: 2, z: 2 })).toBe(true)
		expect(bridge.free({ x: 10, y: 2, z: 2 })).toBe(false)
	})
})

describe('卸貨場灰盒', () => {
	it('布景只有資料，零件都登記了', () => {
		expect(YARD_SET.pieces.length).toBeGreaterThan(0)
		for (const item of YARD_SET.pieces) {
			expect(item.type in PIECES, item.type).toBe(true)
			expect(pieceOf(item.type).id).toBe(item.type)
		}
		expect(BRIDGE_SET.pieces.some((p) => p.type === 'causeway')).toBe(true)
		expect(YARD_SET.pieces.some((p) => p.type === 'causeway')).toBe(false)
		expect(YARD_SET.pieces.some((p) => p.type === 'grey')).toBe(false)
		expect(YARD_SET.pieces.some((p) => p.type === 'flagstone')).toBe(true)
	})

	it('畫面登記表：直橋與灰盒各用各的空間與布景', () => {
		expect(viewOf('herlan').space).toBe(BridgeSpace)
		expect(viewOf('yard').space).toBe(YardSpace)
		expect(viewOf('yard').set).toBe(YARD_SET)
		expect(viewOf('herlan').set).toBe(BRIDGE_SET)
		expect(viewOf('nope').set).toBe(BRIDGE_SET)
	})
})
