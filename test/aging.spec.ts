// 材料放久了的樣子：參數由資料決定，烤出來的顆粒接得起來
import { describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three/webgpu'
// @ts-expect-error three 沒有附型別宣告
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { measureGrain } from '../client/gfx/matter/plank.js'
import * as aging from '../client/gfx/matter/aging.js'
import { CRUMB_PERIOD, crumble, PERIOD, swell } from '../client/gfx/grain.js'
import { MATTERS } from '../client/gfx/matter/index.js'

const kinds = Object.values(aging).filter(
	(k) => typeof k === 'function' && k.prototype instanceof aging.Aging,
) as unknown as (new (o?: object) => Record<string, unknown>)[]

describe('Aging', () => {
	it('抽象類別不能直接用；每一種都實作了 leave', () => {
		expect(() => new aging.Aging()).toThrow()
		expect(kinds.length).toBeGreaterThan(6)
		for (const K of kinds) expect(K.prototype.leave).not.toBe(aging.Aging.prototype.leave)
	})

	it('呼叫端給的參數不會被預設值蓋掉', () => {
		for (const K of kinds)
			for (const key of ['power', ...Object.keys((K as unknown as { traits: object }).traits)])
				expect(new K({ [key]: 0.123 })[key]).toBe(0.123)
	})

	it('石、木、鐵、布、紙都會老', () => {
		for (const id of [
			'flagstone',
			'townWall',
			'timber',
			'ladder',
			'chain',
			'wrought',
			'pillar',
			'cloth',
			'dyed',
			'hung',
			'sacking',
			'paper',
		])
			expect(MATTERS[id as keyof typeof MATTERS].aged.length).toBeGreaterThan(0)
	})

	it('顆粒的兩端接得起來', () => {
		for (const [x, y, z] of [
			[0.3, 1.7, 2.2],
			[3.9, 0.1, 1.1],
		]) {
			expect(swell(x + PERIOD, y, z)).toBeCloseTo(swell(x, y, z), 6)
			expect(crumble(x, y - CRUMB_PERIOD, z)).toBeCloseTo(crumble(x, y, z), 6)
		}
	})
})

describe('木紋的方向', () => {
	const board = (l: number, h: number, w: number, turn = 0) =>
		new THREE.BoxGeometry(l, h, w, 3, 1, 1).rotateZ(turn)
	const along = (geo: THREE.BufferGeometry, i: number) =>
		[0, 1, 2].map((k) => geo.attributes.along.array[i * 4 + k] / 127)

	it('橫的、直的、斜的木板各照自己的長邊', () => {
		for (const turn of [0, 0.2, Math.PI / 2, 2.6]) {
			const [x, y, z] = along(measureGrain(board(1.6, 0.2, 0.05, turn)), 0)
			expect(Math.abs(x * Math.cos(turn) + y * Math.sin(turn))).toBeGreaterThan(0.995)
			expect(Math.abs(z)).toBeLessThan(0.05)
		}
	})

	it('釘在一起的木板分開量', () => {
		const a = board(1.6, 0.2, 0.05),
			b = board(0.12, 1.4, 0.1).translate(0.3, 0, 0.2)
		const geo = measureGrain(mergeGeometries([a, b]))
		expect(Math.abs(along(geo, 0)[0])).toBeCloseTo(1, 1)
		expect(Math.abs(along(geo, a.attributes.position.count)[1])).toBeCloseTo(1, 1)
	})

	it('方方正正的不亂指', () => {
		const d = along(measureGrain(board(1, 1, 1)), 0).map(Math.abs)
		expect(Math.max(...d)).toBeCloseTo(1, 1)
	})
})
