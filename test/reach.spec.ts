// 隔著距離打過去的招：東西真的從手上飛到人身上，裂縫真的跑到腳下；地上的毒氣再多也都看得見
import { describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { Rack } from '../client/game/rack.js'
import { Fissure, Hurled, Reach } from '../client/game/reach.js'
import { GAS_SPOTS } from '../client/game/ground.js'
import { FIELD } from '../src/rules/arenas/field.js'
import { GATE } from '../src/rules/arenas/gate.js'
import { YARD } from '../src/rules/arenas/yard.js'
import { QUARTERS, QUARTERS_LAYOUTS } from '../src/rules/arenas/quarters.js'
import { MAX_SURFACES } from '../src/rules/surfaces.js'

const actorAt = (x: number, z: number) => {
	const drops: { x: number; z: number }[] = []
	return {
		drops,
		at: { x, z },
		facing: 0,
		shake() {},
		env: {
			THREE,
			parent: new THREE.Group(),
			lift: () => 0,
			under: () => 0,
			fx: { smoke() {}, sparks() {} },
			rubble: { drop: (p: { x: number; z: number }) => drops.push({ x: p.x, z: p.z }) },
		},
	}
}
/** 手上拿著一根東西的最小模型 */
function armed() {
	const g = new THREE.BoxGeometry(0.1, 1, 0.1),
		n = g.attributes.position.count
	g.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(new Uint16Array(n * 4), 4))
	g.setAttribute(
		'skinWeight',
		new THREE.Float32BufferAttribute(
			new Float32Array(n * 4).fill(1).map((_, i) => (i % 4 ? 0 : 1)),
			4,
		),
	)
	const hand = new THREE.Bone()
	hand.position.set(0, 1.5, 0)
	const held = new THREE.SkinnedMesh(g, new THREE.MeshBasicMaterial())
	held.name = 'pick'
	held.add(hand)
	held.updateMatrixWorld(true)
	held.bind(new THREE.Skeleton([hand]))
	return new THREE.Group().add(held)
}
const strike = (x: number, z: number, results: (string | null)[] = [null]) => ({
	id: 'x',
	hits: [1000],
	results,
	aim: { x, z },
	shapes: [{ type: 'disc', x, z, r: 1.4 }],
})

describe('隔著距離打過去', () => {
	it('丟出去的東西離手時手上就沒有了，命中那一刻在人身上，收招後回到手上', () => {
		const actor = actorAt(0, 0),
			it = new Hurled(actor, { part: 'pick' }),
			model = armed(),
			D = strike(0, 8)
		it.dress(model)
		const early = it.early(D),
			fly = it.flyer
		expect(early).toBeGreaterThan(200)
		it.step(D, 1000 - early - 50, 16)
		expect(it.held.visible).toBe(true)
		it.step(D, 1000 - early, 16)
		expect(it.held.visible).toBe(false)
		expect(fly.position.z).toBeLessThan(0.5)
		it.step(D, 1000, 16)
		expect(Math.hypot(fly.position.x, fly.position.z - 8)).toBeLessThan(0.1)
		D.results[0] = 'parry'
		for (let t = 1016; t < 2600; t += 16) it.step(D, t, 16)
		expect(fly.position.y).toBeGreaterThan(0.3)
		expect(fly.position.y).toBeLessThan(0.8)
		expect(fly.position.z).toBeLessThan(8)
		it.end()
		expect(it.held.visible).toBe(true)
		expect(fly.position.y).toBeLessThan(-10)
	})
	it('裂縫一路跑到人腳下；人就在面前時不必跑', () => {
		const actor = actorAt(0, 0),
			it: Reach = new Fissure(actor, { start: 2 }),
			D = strike(0, 8)
		it.begin()
		for (let t = 400; t <= 1000; t += 16) it.step(D, t, 16)
		it.step(D, 1000, 16)
		const zs = actor.drops.map((p) => p.z)
		expect(Math.min(...zs)).toBeLessThan(2.5)
		expect(Math.max(...zs)).toBeCloseTo(8)
		expect(it.early(strike(0, 2.3))).toBe(0)
	})
	it('抽象的送法不能直接拿來用', () => {
		expect(() => new Reach(actorAt(0, 0))).toThrow()
	})
})

describe('地上的毒氣', () => {
	it('倒滿上限再加上所有地縫，每一塊都有格子，也不佔石材的', () => {
		const vents = Math.max(...QUARTERS_LAYOUTS.map((l) => l.springs?.length ?? 0)),
			rack: any = new Rack({ stone: 14, gas: GAS_SPOTS })
		expect(vents).toBeGreaterThan(0)
		for (let i = 0; i < MAX_SURFACES + vents; i++) {
			const slot = rack.free('gas')
			expect(slot?.bay).toBe('gas')
			Object.assign(slot!, { key: `gas${i}`, live: true })
		}
		expect(rack.free('stone')?.bay).toBe('stone')
	})
})

describe('梯子', () => {
	it('只有礦工住處的梯子靠在南緣，其他場地照舊面向東', () => {
		const south = (def: typeof GATE) =>
			def.floor.flatMap((r) => (r.ladders ?? []).filter((g) => Math.abs(g.z - r.z1) < 0.01)).length
		expect([GATE, YARD, FIELD].map(south)).toEqual([0, 0, 0])
		expect(south(QUARTERS)).toBeGreaterThan(0)
	})
})
