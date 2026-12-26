// 伊芙：好幾個她一起敲牆，只有一個打得到人；照得到光的分身嚇不了人，散掉的過一回合再出來
import { describe, expect, it } from 'vitest'
import { dist } from '../src/rules/arena.js'
import {
	bossTick,
	type BossRoomState,
	defOf,
	discerns,
	joinBossRoom,
	leadFoe,
	newBossRoom,
	startBossMatch,
	submitBossBeat,
} from '../src/rules/battle.js'
import { CHILDREN } from '../src/rules/bosses/eve.js'
import { litAt } from '../src/rules/echoes.js'

function playing(seed = 7) {
	const r = newBossRoom('cradle')
	joinBossRoom(r, { uid: 'a', name: 'a' })
	startBossMatch(r, { uid: 'a', name: 'a' }, 0)
	r.seed = seed
	return r
}
/** 結束回合，跑到下一回合；步調照規則走 */
function pass(r: BossRoomState, from = 0) {
	const turn = r.turnNo
	submitBossBeat(r, 'a', { kind: 'end' }, from)
	let now = from
	while (r.turnNo === turn && now < from + 60_000) bossTick(r, (now += 250))
	return now
}

describe('伊芙與她的分身', () => {
	it('一起預告同一招，各從自己站的地方發出來', () => {
		const { foes } = playing()
		expect(foes.map((f) => f.echo)).toEqual([undefined, 'eve', 'eve'])
		expect(new Set(foes.map((f) => f.move)).size).toBe(1)
		for (const f of foes) expect(f.candidates).toHaveLength(foes[0].candidates!.length)
	})
	it('每回合換位置，本尊不會老是站在同一個地方，也不重疊', () => {
		const seen = new Set<string>()
		for (let seed = 1; seed <= 8; seed++) {
			const r = playing(seed)
			r.players.a.hp = r.players.a.maxHp
			pass(r)
			const at = leadFoe(r)
			seen.add(`${at.x},${at.z}`)
			for (const [i, a] of r.foes.entries())
				for (const b of r.foes.slice(i + 1)) expect(dist(a, b)).toBeGreaterThan(1)
		}
		expect(seen.size).toBeGreaterThan(2)
	})
	it('燈旁邊與火旁邊看得出影子，暗處看不出', () => {
		const r = playing(),
			foe = r.foes[1],
			[lamp] = defOf(r).lamps!
		r.surfaces = []
		Object.assign(foe, { x: lamp.x, z: lamp.z })
		expect(discerns(r, foe)).toBe(true)
		Object.assign(foe, { x: 2.6, z: 3 })
		expect(discerns(r, foe)).toBe(false)
		expect(litAt(foe, { surfaces: [{ kind: 'fire', x: 2.6, z: 3, r: 1 } as never] })).toBe(true)
	})
	it('站在暗處的分身範圍裡會痛一下；看穿了就沒事', () => {
		const hurt = (lit: boolean) => {
			const r = playing(),
				[real, one, two] = r.foes,
				p = r.players.a
			// 本尊與另一個分身的範圍都碰不到人，只剩眼前這個
			real.candidates = [[], []]
			two.candidates = [[], []]
			Object.assign(one, { x: p.x, z: p.z - 2 })
			const under = [{ type: 'disc' as const, x: p.x, z: p.z, r: 2 }]
			one.candidates = [under, under]
			r.surfaces = lit ? [{ kind: 'fire', x: one.x, z: one.z - 3, r: 2, left: 3 } as never] : []
			real.holding = false
			const before = p.hp
			pass(r)
			return before - p.hp
		}
		expect(hurt(false)).toBeGreaterThan(0)
		expect(hurt(true)).toBe(0)
	})
	it('分身一碰就散，隔一回合又出來', () => {
		const r = playing()
		Object.assign(r.foes[1], { hp: 0, fading: 2 })
		const now = pass(r)
		expect(r.foes[1].hp).toBe(0)
		pass(r, now)
		expect(r.foes[1].hp).toBe(1)
	})
})

describe('三個階段', () => {
	const eve = CHILDREN.foes[0].foe
	it('越後面越不肯等，血線一段比一段低', () => {
		const { phases } = eve
		expect(phases).toHaveLength(3)
		for (const [i, p] of phases.slice(1).entries()) {
			expect(p.below).toBeLessThan(phases[i].below)
			expect(p.patience!).toBeLessThan(phases[i].patience!)
		}
	})
	it('「別走」只在最後一段用，而且一進去就先用', () => {
		const uses = (i: number) => eve.phases[i].moves.includes('cling')
		expect([0, 1, 2].map(uses)).toEqual([false, false, true])
		expect(eve.phases[2].opener).toBe('cling')
	})
	it('「別走」先停很久，後面一下接一下', () => {
		const [first, second] = eve.moves.find((m) => m.id === 'cling')!.hitOffsetsMs
		expect(first).toBeGreaterThan(1500)
		expect(second - first).toBeLessThan(700)
	})
	it('打到最後一段，分身也跟著換階段的樣子，燈仍是暗的', () => {
		const r = playing()
		const me = leadFoe(r)
		me.hp = me.maxHp * 0.2
		me.stage = 2
		r.players.a.hp = r.players.a.maxHp
		pass(r)
		expect(leadFoe(r).stage).toBe(2)
		expect(new Set(r.foes.map((f) => f.move)).size).toBe(1)
	})
})
