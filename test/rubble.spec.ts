// 崩落：越後面的階段掉得越勤、落地會停、池子不會越掉越多、從石衛臉上掉
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { lookOf } from '../client/game/bosses.js'
import { Buttress } from '../client/game/buttress.js'
import { Crumbler, RubblePool, Weathering } from '../client/game/rubble.js'
import { loadHero } from './helpers.js'

const falls = (weathering: any, phase: number, seconds: number) => {
	let times = 0,
		stones = 0
	const c = new Crumbler(
		weathering,
		({ count }: any) => {
			times++
			stones += count
		},
		() => 0.5,
	)
	for (let t = 0; t < seconds; t += 1 / 60) c.step(1 / 60, phase)
	return { times, stones }
}
const pool = (floorAt: () => number | null, size = 8) => {
	const landed: number[] = []
	const p = new RubblePool(
		{
			THREE,
			parent: new THREE.Group(),
			material: new THREE.MeshBasicMaterial(),
			floorAt,
			onLand: (at: any) => landed.push(at.y),
		},
		size,
	)
	const run = (s: number) => {
		for (let t = 0; t < s; t += 1 / 60) p.step(1 / 60)
	}
	return { p, run, landed }
}

describe('崩落', () => {
	it('赫蘭撐著的石衛一階段比一階段掉得多', () => {
		const { weathering } = (lookOf('herlan') as any).buttress
		const seen = [0, 1, 2].map((k) => falls(weathering, k, 60))
		expect(seen[1].times).toBeGreaterThan(seen[0].times)
		expect(seen[2].times).toBeGreaterThan(seen[1].times)
		expect(seen[2].stones).toBeGreaterThan(seen[0].stones * 3)
	})
	it('階段比資料多時用最後一筆', () => {
		const one = { every: [1, 1], count: [1, 1], size: [1, 1] } as any
		expect(new Weathering([one]).at(4)).toBe(one)
	})
	it('落在橋面上，過一會兒不見', () => {
		const { p, run, landed } = pool(() => 0.35)
		p.drop({ x: 0, y: 6, z: 0 }, 0.2)
		run(1.4)
		expect(landed.length).toBeGreaterThan(0)
		expect(p.bits[0].at.y).toBeGreaterThanOrEqual(0.35)
		run(2)
		expect(p.falling).toBe(0)
	})
	it('沒有地面就一直往下掉', () => {
		const { p, run, landed } = pool(() => null)
		p.drop({ x: 9, y: 2, z: 0 }, 0.2)
		run(1.5)
		expect(p.bits[0].at.y).toBeLessThan(-5)
		expect(landed).toEqual([])
	})
	it('一口氣掉很多也不會超過池子', () => {
		const { p } = pool(() => 0)
		for (let i = 0; i < 50; i++) p.drop({ x: 0, y: 5, z: 0 }, 0.1)
		expect(p.falling).toBe(8)
	})
	it('特寫時石塊縮小，也不往鏡頭崩', () => {
		const wide = pool(() => null),
			near = pool(() => null)
		const size = (k: any) => {
			const m = new THREE.Matrix4()
			k.p.mesh.getMatrixAt(0, m)
			return new THREE.Vector3().setFromMatrixScale(m).x
		}
		for (let i = 0; i < 60; i++) near.p.step(1 / 60, true)
		for (const k of [wide, near]) k.p.drop({ x: 0, y: 5, z: 0 }, 0.5, 0, [0, 0, 4])
		wide.p.step(0.1)
		near.p.step(0.1, true)
		expect(size(wide)).toBeCloseTo(0.5)
		expect(size(near)).toBeLessThan(0.15)
		expect(near.p.bits[0].at.z).toBeLessThan(0.6)
	})
	it('石衛身上有掉石頭的地方，都在橋面上方', async () => {
		const guard = await loadHero('guard_fallen')
		const from: any[] = []
		const stone = new Buttress(
			{
				THREE,
				parent: new THREE.Group(),
				onLoose() {},
				onCatch() {},
				onRelease() {},
				onCrumb: (at: any) => from.push(at.clone()),
			},
			(lookOf('herlan') as any).buttress,
		)
		stone.dress(guard.scene)
		for (let t = 0; t < 20; t += 1 / 60)
			stone.step({ dv: 1000 / 60, hold: true, phase: 2, sink: 0 })
		expect(from.length).toBeGreaterThan(8)
		for (const at of from) expect(at.y).toBeGreaterThan(3)
	})
})
