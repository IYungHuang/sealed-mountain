// 舊地城的哥布林：每一招都有動作；弩箭準時飛到、鏈頭準時砸到，平常拖在地上不穿過身體
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { Loosed } from '../client/game/arrows.js'
import { lookOf } from '../client/game/bosses.js'
import { Cast, Lash, Orbit, Overhead, Swing } from '../client/game/lash.js'
import { OLDTOWN_FIGHT } from '../src/rules/bosses/goblins.js'

/** glb 的 JSON 段：節點名稱與每段動作多長 */
function glb(file: string) {
	const b = readFileSync(new URL(`../assets/models/${file}`, import.meta.url)),
		j = JSON.parse(b.subarray(20, 20 + b.readUInt32LE(12)).toString())
	return {
		nodes: new Set(j.nodes.map((n: any) => n.name)),
		clips: new Map<string, number>(
			j.animations.map((a: any) => [
				a.name,
				Math.max(...a.samplers.map((s: any) => j.accessors[s.input].max[0])),
			]),
		),
	}
}
const kinds = [...new Map(OLDTOWN_FIGHT.foes.map((f) => [f.foe.id, f.foe])).values()]

describe('哥布林的模型', () => {
	it.each(kinds.map((k) => [k.id, k] as const))('%s 的每一招、站姿與走路都有動作', (id, foe) => {
		const look = lookOf(id),
			{ clips } = glb(look.model)
		for (const { id: move, hitOffsetsMs } of foe.moves)
			for (let i = 0; i < hitOffsetsMs.length; i++)
				for (const p of ['Windup', 'Strike'])
					expect([...clips.keys()]).toContain(p + look.arm(move, i))
		for (const s of [...(look.stances ?? []), look.walk])
			expect(clips.get(s.clip), s.clip).toBeCloseTo(s.length, 1)
	})
	it('手上的東西與鏈頭的骨頭都在', () => {
		expect(glb('foe_scrapper.glb').nodes).toContain('pot')
		for (const n of ['bow', 'helm', 'HandR']) expect(glb('foe_bolter.glb').nodes).toContain(n)
		for (const n of ['Weight', 'HandR', 'HandL']) expect(glb('foe_chief.glb').nodes).toContain(n)
	})
})

const env = () => ({
	THREE,
	parent: new THREE.Group(),
	lift: () => 0,
	under: () => 0,
	fx: { smoke() {}, sparks() {}, sound() {} },
})
const beam = (results: (string | null)[] = [null]) => ({
	id: 'bolt',
	hits: [1000],
	results,
	aim: { x: 0, z: 5 },
	shapes: [{ type: 'beam', angle: 0, half: 0.1, reach: 9 }],
})

describe('弩箭', () => {
	const nocked = () => {
		const r: any = new Loosed(
			{ at: { x: 0, z: 0 }, facing: 0, env: env() } as any,
			{
				muzzle: { bone: 'HandR', at: [0, 0, 0] },
			} as any,
		)
		const model = new THREE.Group(),
			hand = new THREE.Bone()
		hand.name = 'HandR'
		hand.position.set(0, 1.2, 0.4)
		model.add(hand)
		r.dress(model)
		r.begin()
		return r
	}
	it('命中那一刻正好飛到人身上', () => {
		const r = nocked(),
			D = beam()
		r.step(D, 500)
		expect(r.arrow.position.y).toBeLessThan(-10)
		r.step(D, 1000 - r.early(D) / 2)
		expect(r.arrow.position.z).toBeGreaterThan(0.5)
		expect(r.arrow.position.z).toBeLessThan(5)
		r.step(D, 999.9)
		expect(r.arrow.position.z).toBeCloseTo(5, 1)
	})
	it('沒中的插在後面的地上，過一會兒收走', () => {
		const r = nocked(),
			D = beam(['dodge'])
		r.step(D, 990)
		r.step(D, 1400)
		expect(r.arrow.position.z).toBeGreaterThan(6)
		expect(r.arrow.position.y).toBeLessThan(0.8)
		r.step(D, 1500, 5000)
		expect(r.arrow.position.y).toBeLessThan(-10)
	})
})

const scene = (over = {}) => ({
	at: { x: 0, z: 0 },
	facing: 0,
	floor: () => 0.35,
	rest: { x: -1, y: 0.6, z: 0 },
	aim: { x: 0, z: 6 },
	shape: () => ({ type: 'disc', x: 0, z: 2.1, r: 1.5 }),
	...over,
})

describe('鏈頭怎麼走', () => {
	it('Swing 是抽象的', () => {
		expect(() => new (Swing as any)()).toThrow()
	})
	it('甩鏈：每一段命中時都正好掃過前方，中間不跳格', () => {
		const s = scene({ shape: () => ({ type: 'ring', from: 0, to: 3 }) }),
			o = new Orbit(),
			hits = [1200, 2480]
		for (const h of hits) {
			const p = o.place(h, hits, s)!
			expect(p.x).toBeCloseTo(0, 1)
			expect(p.z).toBeGreaterThan(1.5)
		}
		let last = o.place(500, hits, s)!
		for (let t = 510; t < 2700; t += 10) {
			const p = o.place(t, hits, s)!
			expect(Math.hypot(p.x - last.x, p.z - last.z), `${t}`).toBeLessThan(0.5)
			last = p
		}
	})
	it('砸地：從頭頂落下來，準時砸在圈子中間', () => {
		const o = new Overhead(),
			s = scene()
		expect(o.place(1050, [1300], s)!.y).toBeGreaterThan(2)
		const p = o.place(1300, [1300], s)!
		expect(p.z).toBeCloseTo(2.1)
		expect(p.y).toBeLessThan(0.7)
	})
	it('拖人：甩到人身上，再拖回自己面前', () => {
		const o = new Cast(),
			s = scene()
		expect(o.place(1500, [1500], s)!.z).toBeCloseTo(6)
		expect(o.place(1500 + 600, [1500], s)!.z).toBeLessThan(2)
	})
})

describe('鏈子', () => {
	const chained = () => {
		const actor: any = {
			at: { x: 0, z: 0 },
			facing: 0,
			env: env(),
			group: new THREE.Group(),
			shake() {},
		}
		const model = new THREE.Group()
		for (const [n, x] of [
			['HandR', -0.4],
			['HandL', 0.4],
			['Weight', 0],
		] as const) {
			const b = new THREE.Bone()
			b.name = n
			b.position.set(x, 1.2, 0.2)
			model.add(b)
		}
		actor.group.add(model)
		const lash: any = new Lash(actor, {
			hand: { bone: 'HandR', at: [0, 0, 0] },
			off: { bone: 'HandL', at: [0, 0, 0] },
			head: 'Weight',
			ring: 0.3,
			long: 2.1,
			swings: { smash: new Overhead() },
		} as any)
		lash.dress(model)
		return { actor, model, lash }
	}
	const idle = { dv: 16, phase: 0, down: false, strike: null, el: 0 }
	it('平常落在地上，不貼進身體；人走開就被拖著走', () => {
		const { actor, model, lash } = chained()
		for (let i = 0; i < 90; i++) lash.step(idle)
		expect(lash.pos.y).toBeCloseTo(0.35 + lash.half, 1)
		expect(Math.hypot(lash.pos.x, lash.pos.z)).toBeGreaterThan(0.9)
		actor.at.z = 6
		model.position.z = 6
		for (let i = 0; i < 30; i++) lash.step(idle)
		expect(lash.pos.distanceTo(lash.ends[0].now)).toBeLessThan(2.2)
		expect(lash.chain.count).toBeGreaterThan(10)
		expect(lash.chain.count).toBeLessThanOrEqual(Lash.MOST)
	})
	it('鏈頭的骨頭跟著算出來的位置，出招時準時砸到', () => {
		const { model, lash } = chained()
		lash.step(idle)
		const strike = {
			id: 'smash',
			hits: [1300],
			aim: { x: 0, z: 2 },
			shapes: [{ type: 'disc', x: 0, z: 2.1, r: 1.5 }],
		}
		for (let el = 0; el <= 1300; el += 20) lash.step({ ...idle, strike, el })
		const w = model.getObjectByName('Weight').getWorldPosition(new THREE.Vector3())
		expect(w.z).toBeCloseTo(2.1, 1)
		expect(w.y).toBeLessThan(0.8)
	})
})
