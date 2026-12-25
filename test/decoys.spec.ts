// 影灰留下的假人：敵人信幾分照魔力抗性連續變化，已經畫出來的範圍不會改，被打中才散
import { describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { FIGURES, Troupe } from '../client/game/decoys.js'
import type { Shape } from '../src/rules/arena.js'
import {
	announce,
	beliefOf,
	bossTick,
	type BossRoomState,
	joinBossRoom,
	leaveBossRoom,
	newBossRoom,
	oddsOfFirst,
	planCoat,
	resetBossToLobby,
	startBossMatch,
	submitBossBeat,
} from '../src/rules/battle.js'
import { DECOYS, type DecoyState, LIT_DOUBT, placed } from '../src/rules/decoys.js'
import { targetOf } from '../src/rules/targets.js'

const here = (x: number, z: number, r = 1): Shape[] => [{ type: 'disc', x, z, r }]
function playing(uids = ['a'], stage = 'cradle') {
	const r = newBossRoom(stage)
	for (const u of uids) joinBossRoom(r, { uid: u, name: u })
	startBossMatch(r, { uid: 'a', name: 'a' }, 0)
	r.seed = 7
	r.surfaces = []
	return r
}
/** 在暗處放一個 */
function stand(r: BossRoomState, more: Partial<DecoyState> = {}) {
	r.decoys = [
		{ id: 1, kind: 'likeness', by: 'a', hero: 0, x: 0.4, z: 3, high: false, left: 2, ...more },
	]
	return r.decoys[0]
}
function pass(r: BossRoomState, from = 0) {
	const turn = r.turnNo
	for (const u of r.seatOrder) submitBossBeat(r, u, { kind: 'end' }, from)
	let now = from
	while (r.status === 'playing' && r.turnNo === turn && now < from + 60_000)
		bossTick(r, (now += 250))
	return now
}

describe('影灰', () => {
	it('用掉一份，在原地留下自己；已經預告的範圍不變，只有機率變', () => {
		const r = playing(),
			p = r.players.a,
			[eve] = r.foes
		Object.assign(p, { x: 0.4, z: 3 })
		eve.candidates = [here(0.4, 3), here(-4, 0)]
		const told = JSON.stringify(r.foes.map((f) => f.candidates)),
			before = oddsOfFirst(r, eve)
		expect(submitBossBeat(r, 'a', { kind: 'item', item: 'shade' }, 10).accepted).toBe(true)
		expect(p.items.shade).toBe(0)
		expect(r.decoys).toMatchObject([{ by: 'a', hero: p.hero, x: 0.4, z: 3 }])
		expect(JSON.stringify(r.foes.map((f) => f.candidates))).toBe(told)
		expect(oddsOfFirst(r, eve)).toBeGreaterThan(before)
		// 站在另一邊就往另一邊推；兩邊都蓋到就沒有差別
		eve.candidates = [here(-4, 0), here(0.4, 3)]
		const other = oddsOfFirst(r, eve)
		delete r.decoys
		expect(other).toBeLessThan(oddsOfFirst(r, eve))
	})
	it('魔力抗性差一點，信的就差一點；照得到光只信一半', () => {
		const likeness = DECOYS.likeness
		expect(likeness.belief(0.35, false)).toBeCloseTo(0.65)
		expect(likeness.belief(0.36, false)).toBeLessThan(likeness.belief(0.35, false))
		expect(likeness.belief(0.35, true)).toBeCloseTo(0.65 * LIT_DOUBT)
		const r = playing(),
			d = stand(r),
			dark = beliefOf(r, r.foes[0], d)
		r.surfaces = [{ kind: 'fire', x: d.x + 1, z: d.z, r: 1.5 } as never]
		expect(beliefOf(r, r.foes[0], d)).toBeCloseTo(dark / 2)
	})
	it('下一次預告可能瞄準假人，幾成照信幾分；分身與本尊信的一樣', () => {
		// 瞄人的招：第二回合的舉燈
		let aimed = 0,
			lured = 0
		for (let seed = 1; seed <= 400; seed++) {
			const r = playing()
			Object.assign(r, { seed, turnNo: 2 })
			Object.assign(r.players.a, { x: 0, z: 4 })
			for (const f of r.foes) Object.assign(f, { x: 0, z: -3 })
			const at = () => JSON.stringify(r.foes.map((f) => f.candidates))
			announce(r)
			if (r.foes[0].move !== 'lantern') continue
			const plain = at(),
				d = stand(r, { x: -3, z: 1 })
			r.foes[0].move = 'knock'
			announce(r)
			aimed++
			if (at() !== plain) lured++
			for (const f of r.foes) expect(f.candidates).toEqual(r.foes[0].candidates)
			expect(beliefOf(r, r.foes[0], d)).toBeCloseTo(0.65)
		}
		expect(aimed).toBeGreaterThan(120)
		expect(Math.abs(lured / aimed - 0.65)).toBeLessThan(0.12)
	})
	it('被真的打中才散，分身掃過去不會散；放著不管兩回合就沒了', () => {
		const left = (real: Shape[], echo: Shape[]) => {
			const r = playing()
			stand(r)
			r.foes[0].candidates = [real, real]
			for (const f of r.foes.slice(1)) f.candidates = [echo, echo]
			const now = pass(r)
			return { r, now }
		}
		expect(left(here(0.4, 3), []).r.decoys).toBeUndefined()
		const { r, now } = left([], here(0.4, 3))
		expect(r.decoys).toHaveLength(1)
		for (const f of r.foes) f.candidates = [[], []]
		pass(r, now)
		expect(r.decoys).toBeUndefined()
	})
	it('丟在假人身上的元素由他帶著，不留在地上；打散時只放出來一次', () => {
		const r = playing(),
			d = stand(r)
		Object.assign(r.players.a, { x: -4, z: 5, flasks: { fire: 2 } })
		const at = { x: d.x, z: d.z }
		expect(targetOf(r, at)!.plan('a', 'fire')).toMatchObject({ surfaces: [], reactions: [] })
		expect(submitBossBeat(r, 'a', { kind: 'cast', element: 'fire', ...at }, 10).accepted).toBe(true)
		expect(r.decoys![0].carry).toBe('fire')
		expect(r.surfaces).toEqual([])
		// 已經帶了一種，再丟就落在地上
		expect(planCoat(r, 'oil', at)).toBeNull()
		Object.assign(r.foes[0], { x: 0.4, z: -4 })
		for (const f of r.foes) f.candidates = [[], []]
		r.foes[0].candidates = [here(0.4, 3), here(0.4, 3)]
		const seq = r.spill!.seq
		pass(r, 20)
		expect(r.surfaces.filter((s) => s.kind === 'fire')).toMatchObject([at])
		expect(r.spill!.seq).toBe(seq + 1)
		expect(r.decoys).toBeUndefined()
	})
	it('貼著假人把他打散的，自己沾上', () => {
		const r = playing()
		stand(r, { carry: 'fire' })
		for (const f of r.foes) f.candidates = [[], []]
		Object.assign(r.foes[0], { x: 0.4, z: 1.8, candidates: [here(0.4, 3), here(0.4, 3)] })
		pass(r)
		expect(r.foes[0].statuses.map((s) => s.id)).toContain('burning')
		expect(r.surfaces).toEqual([])
	})
	it('每個人只有一個；放的人離開、倒下、回大廳就沒有了', () => {
		const one = placed([], { kind: 'likeness', by: 'a', hero: 0, x: 0, z: 0, high: false })
		expect(placed(one, { ...one[0], x: 2 })).toMatchObject([{ x: 2 }])
		const r = playing(['a', 'b'])
		stand(r, { by: 'b' })
		leaveBossRoom(r, 'b', 5)
		expect(r.decoys).toBeUndefined()
		stand(r)
		resetBossToLobby(r)
		expect(r.decoys).toBeUndefined()
	})
	it('全隊倒下就是輸，假人不算人', () => {
		const r = playing()
		stand(r, { x: -4, z: 5 })
		Object.assign(r.players.a, { hp: 1, x: 0.4, z: 3 })
		r.foes[0].candidates = [here(0.4, 3), here(0.4, 3)]
		pass(r)
		expect(r).toMatchObject({ status: 'finished', winner: 'boss' })
	})
	it('腳下的地板塌了，假人跟著消失', () => {
		const r = playing(['a'], 'shaft')
		stand(r, { x: 0, z: 1 })
		r.foes[0].hp = r.foes[0].maxHp * 0.45
		r.foes[0].stage = 1
		for (const f of r.foes) f.candidates = [[], []]
		pass(r)
		expect(r.layout).toBe('broken')
		expect(r.decoys).toBeUndefined()
	})
})
describe('假人的畫面', () => {
	const seen = { smoke: 0 }
	const make = () => {
		const body = new THREE.Group()
		body.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()))
		const parent = new THREE.Group()
		const who = { group: new THREE.Group(), body }
		const fx = { sparks: () => {}, smoke: () => seen.smoke++ }
		return { parent, body, troupe: new Troupe({ parent, fx, bodyOf: () => who }) }
	}
	const one = { id: 1, kind: 'likeness', by: 'a', hero: 0, x: 1, z: 2, high: false, left: 2 }
	it('每一種規則都有對應的樣子', () => {
		for (const id in DECOYS) expect(FIGURES).toHaveProperty(id)
	})
	it('照狀態出現與消失，沒有影子，不動到本人的材質', () => {
		const { parent, body, troupe } = make()
		troupe.sync([one])
		troupe.sync([one])
		expect(parent.children).toHaveLength(1)
		for (let i = 0; i < 60; i++) troupe.step(16)
		parent.traverse((o: any) => o.isMesh && expect(o.castShadow).toBe(false))
		expect((body.children[0] as any).material.alphaHash).toBeFalsy()
		troupe.sync([])
		for (let i = 0; i < 60; i++) troupe.step(16)
		expect(parent.children).toHaveLength(0)
	})
	it('帶著火就冒火；人還沒載完就先不放', () => {
		const { troupe } = make()
		troupe.sync([{ ...one, carry: 'fire' }], true)
		seen.smoke = 0
		for (let i = 0; i < 120; i++) troupe.step(16)
		expect(seen.smoke).toBeGreaterThan(3)
		const none = new Troupe({ parent: new THREE.Group(), fx: {}, bodyOf: () => undefined })
		expect(() => none.sync([one])).not.toThrow()
	})
})
