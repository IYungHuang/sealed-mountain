// 同一場有好幾個敵人。兩隻用同一種資料，只差位置，錯把一隻的狀態算到另一隻就會露餡
import { describe, expect, it } from 'vitest'
import { dist, type Vec } from '../src/rules/arena.js'
import {
	activeSeats,
	type BossRoomState,
	bossTick,
	chooseBossHero,
	damageFrom,
	ENCOUNTERS,
	type FoeState,
	joinBossRoom,
	livingFoes,
	MAX_AP,
	nearestFoe,
	newBossRoom,
	planPour,
	planTopple,
	setBossBots,
	startBossMatch,
	submitBossBeat,
	SWING_GAP_MS,
	WHIFF_MS,
} from '../src/rules/battle.js'
import { botAction } from '../src/rules/battleBot.js'
import type { Encounter, FoeDef } from '../src/rules/bossdata.js'
import { DefeatLeader } from '../src/rules/goals.js'
import { Leave, RaiseShield } from '../src/rules/moves.js'
import { hasStatus } from '../src/rules/status.js'
import { POLICIES, simulate } from './battleBalance.js'

const GRUNT: FoeDef = {
	id: 'grunt',
	name: '守卒',
	hp: [120, 160, 200, 240],
	power: [1, 1, 1, 1],
	turn: 0.4,
	near: 3.4,
	foot: 1.2,
	reach: 5,
	phases: [
		{ below: 1, moves: ['swipe'], reach: 0, quick: 0.3 },
		{ below: 0.5, moves: ['swipe', 'spit'], reach: 0, quick: 0.3 },
	],
	moves: [
		{
			id: 'swipe',
			name: '掃',
			hitOffsetsMs: [900, 1700],
			dmg: 8,
			aim: () => [[{ type: 'ring', from: 0, to: 40 }], [{ type: 'ring', from: 0, to: 40 }]],
		},
		{
			id: 'spit',
			name: '吐火',
			hitOffsetsMs: [900],
			dmg: 6,
			effects: [new Leave('fire'), new RaiseShield()],
			aim: ({ heroes: [h] }) => {
				const at = { type: 'disc' as const, x: h?.x ?? 0, z: h?.z ?? 5, r: 1.6 }
				return [[at], [at]]
			},
		},
	],
}
const TWINS: Encounter = {
	id: 'twins',
	name: '雙卒',
	floor: [{ x0: -8, x1: 8, z0: 0, z1: 10 }],
	zones: [],
	start: [
		{ x: -1, z: 5 },
		{ x: 1, z: 5 },
		{ x: -2.5, z: 6 },
		{ x: 2.5, z: 6 },
	],
	props: [{ kind: 'pillar', count: 1, spots: [{ x: 0, z: 3 }] }],
	foes: [
		{ id: 'left', foe: GRUNT, at: { x: -3.5, z: -1.4 } },
		{ id: 'right', foe: GRUNT, at: { x: 3.5, z: -1.4 } },
	],
}
ENCOUNTERS.twins = TWINS

function match(heroes = [0], bossId = 'twins'): BossRoomState {
	const r = newBossRoom(bossId)
	heroes.forEach((_, i) => joinBossRoom(r, { uid: `p${i}`, name: `p${i}` }))
	heroes.forEach((h, i) => chooseBossHero(r, `p${i}`, h))
	startBossMatch(r, { uid: 'p0', name: 'p0' }, 0)
	return r
}
const foe = (r: BossRoomState, id: string): FoeState => r.foes.find((f) => f.id === id)!
const put = (r: BossRoomState, uid: string, at: Vec) =>
	Object.assign(r.players[uid], at, { from: { ...at } })
const endAll = (r: BossRoomState, now = 1000) => {
	for (const u of activeSeats(r)) submitBossBeat(r, u, { kind: 'end' }, now)
}
/** 大家都照 mode 防守這一次出手；回傳結算的時刻 */
function defend(r: BossRoomState, parry = false): number {
	const last = Math.max(...r.strike!.hits)
	const now = r.phaseStartedAt + last + WHIFF_MS
	for (const u of Object.keys(r.pendingHits)) {
		const inputs = parry ? r.pendingHits[u].hits.map((at) => ({ at, mode: 'parry' })) : []
		submitBossBeat(r, u, { kind: 'defend', inputs }, now)
	}
	bossTick(r, now)
	return now
}

describe('好幾個敵人', () => {
	it('依序出手，一次一個；全部揮完才輪到我方', () => {
		const r = match()
		endAll(r)
		expect([r.strike!.foe, r.strike!.seq]).toEqual(['left', 1])
		const at = defend(r)
		expect([r.phase, r.strike!.foe, r.strike!.seq]).toEqual(['boss_turn', 'right', 2])
		expect(r.phaseStartedAt).toBe(at + SWING_GAP_MS)
		expect(r.defendedUids).toEqual([])
		expect(Object.keys(r.pendingHits)).toEqual(['p0'])
		defend(r)
		expect([r.phase, r.turnNo, r.defenseSeq]).toEqual(['player_turn', 2, 2])
	})
	it('兩隻各抽各的：節奏與選招不會永遠一樣', () => {
		let differ = 0
		for (let i = 0; i < 20; i++) {
			const r = match()
			endAll(r)
			const a = r.strike!.tempo
			defend(r)
			if (r.strike!.tempo !== a) differ++
		}
		expect(differ).toBeGreaterThan(3)
	})
	it('打一隻不影響另一隻：血量、階段、破盾、仇恨與轉向', () => {
		const r = match()
		put(r, 'p0', { x: 5, z: 1.2 })
		foe(r, 'left').shieldActive = foe(r, 'right').shieldActive = true
		foe(r, 'right').hp = 62
		submitBossBeat(r, 'p0', { kind: 'attack', card: 'smash', foe: 'right' }, 500)
		expect(r.lastAction).toMatchObject({ foe: 'right', shieldBroken: true })
		expect([foe(r, 'left').hp, foe(r, 'left').stage, foe(r, 'left').shieldActive]).toEqual([
			120,
			0,
			true,
		])
		expect([foe(r, 'right').stage, foe(r, 'right').shieldActive]).toEqual([1, false])
		expect(foe(r, 'left').threat).toEqual({})
		endAll(r)
		defend(r)
		defend(r)
		expect([foe(r, 'left').facing, foe(r, 'right').facing]).toEqual([0, 1])
	})
	it('沒指名就打最近的；近戰打不到遠的那隻', () => {
		const r = match()
		put(r, 'p0', { x: -4, z: 1.2 })
		expect(nearestFoe(r, r.players.p0).id).toBe('left')
		expect(damageFrom(r, 'p0', 'steady')).toBeGreaterThan(0)
		expect(damageFrom(r, 'p0', 'steady', r.players.p0, foe(r, 'right'))).toBe(0)
		expect(
			submitBossBeat(r, 'p0', { kind: 'attack', card: 'steady', foe: 'right' }, 500).accepted,
		).toBe(false)
	})
	it('反擊打的是出手的那一隻', () => {
		const r = match()
		endAll(r)
		defend(r, true)
		expect(foe(r, 'left').hp).toBeLessThan(120)
		expect(foe(r, 'right').hp).toBe(120)
	})
	it('晚到的防守不會算到下一個敵人頭上', () => {
		const r = match()
		endAll(r)
		const { hits } = r.pendingHits.p0
		const inputs = hits.map((at) => ({ at, mode: 'parry' }))
		for (let now = r.phaseStartedAt; r.strike!.seq === 1 && now < 60_000; now += 500)
			bossTick(r, now)
		expect(r.strike!.foe).toBe('right')
		const now = r.phaseStartedAt + 10
		const late = { kind: 'defend', strike: 1, inputs }
		expect(submitBossBeat(r, 'p0', late, now).accepted).toBe(false)
		expect(r.pendingHits.p0).toBeDefined()
		expect(r.defendedUids).toEqual([])
		expect(submitBossBeat(r, 'p0', { ...late, strike: 2 }, now).accepted).toBe(true)
	})
	it('中途倒下的不出手，下一回合也沒有預告', () => {
		const r = match()
		endAll(r)
		foe(r, 'right').hp = 0
		defend(r)
		expect([r.phase, r.turnNo]).toEqual(['player_turn', 2])
		expect(foe(r, 'right').candidates).toBeNull()
		expect(foe(r, 'left').candidates).toHaveLength(2)
	})
	it('全部倒下才算贏；也可以改成只打倒主角', () => {
		const kill = (id: string) => {
			const r = match([1], id)
			foe(r, 'left').hp = 1
			submitBossBeat(r, 'p0', { kind: 'attack', card: 'steady', foe: 'left' }, 500)
			return r
		}
		expect(kill('twins').status).toBe('playing')
		ENCOUNTERS.captain = { ...TWINS, id: 'captain', goal: new DefeatLeader('left') }
		expect(kill('captain')).toMatchObject({ status: 'finished', winner: 'village' })
	})
	it('地面、點數、替人擋刀都是一回合算一次，不是一次出手算一次', () => {
		const r = match([3, 1])
		put(r, 'p0', { x: -1, z: 6 })
		put(r, 'p1', { x: 1, z: 6 })
		const fire = {
			id: 1,
			kind: 'fire' as const,
			x: 6,
			z: 8,
			r: 1.5,
			high: false,
			left: 2,
			by: 'p0',
		}
		r.surfaces = [fire]
		for (const u of ['p0', 'p1']) r.players[u].ap = 0
		endAll(r)
		defend(r)
		expect(r.lastDefense!.warded).toHaveLength(1)
		expect(r.surfaces[0].left).toBe(2)
		defend(r)
		expect(r.lastDefense!.warded).toEqual([])
		expect(r.surfaces[0].left).toBe(1)
		expect(r.players.p1.ap).toBeLessThan(MAX_AP)
	})
	it('先出手的留下的火，這回合不燒人', () => {
		const r = match()
		for (const f of r.foes) f.move = 'spit'
		const at = { type: 'disc' as const, ...{ x: r.players.p0.x, z: r.players.p0.z }, r: 1.6 }
		for (const f of r.foes) f.candidates = [[at], [at]]
		endAll(r)
		defend(r)
		expect(r.surfaces).toEqual([])
		defend(r)
		expect(r.lastDefense!.burned).toEqual({})
		expect(r.surfaces.length).toBeGreaterThan(0)
	})
	it('一次爆燃可以同時傷到靠在一起的兩隻，凍結也各算各的', () => {
		// 會走路的才踩得到地上的東西
		const walkers = TWINS.foes.map((f) => ({ ...f, foe: { ...GRUNT, body: 0.9 } }))
		ENCOUNTERS.walkers = { ...TWINS, id: 'walkers', foes: walkers as unknown as Encounter['foes'] }
		const r = match([0], 'walkers')
		foe(r, 'left').x = -1
		foe(r, 'right').x = 1
		const at = { x: 0, z: 0.05 }
		r.players.p0.flasks = { oil: 1, fire: 1 }
		r.surfaces = planPour(r, 'p0', 'oil', at).surfaces
		const { foes } = planPour(r, 'p0', 'fire', at).reactions[0]
		expect(Object.keys(foes).sort()).toEqual(['left', 'right'])
		put(r, 'p0', { x: 0, z: 5 })
		submitBossBeat(r, 'p0', { kind: 'cast', element: 'fire', ...at }, 500)
		for (const f of r.foes) expect(f.hp).toBe(120 - foes[f.id])
		expect(r.foes.some((f) => hasStatus(f, 'frozen'))).toBe(false)
	})
	it('推倒東西可以選要砸哪一隻', () => {
		const r = match()
		put(r, 'p0', { x: 0, z: 4.2 })
		for (const f of r.foes) {
			const plan = planTopple(r, 'p0', r.players.p0, f)!
			expect(plan.foe).toBe(f.id)
			expect(dist(plan.at, f)).toBeCloseTo(GRUNT.foot + 1)
		}
		submitBossBeat(r, 'p0', { kind: 'topple', foe: 'right' }, 500)
		expect([foe(r, 'left').hp, foe(r, 'right').hp]).toEqual([120, 80])
	})
	it('AI 會指名攻擊的對象，一整場打得完', () => {
		const r = match()
		setBossBots(r, 'p0', 0)
		put(r, 'p0', { x: 4, z: 1.2 })
		const act = botAction(r, 'p0')
		if (act.kind === 'attack') expect(act.foe).toBe('right')
		let most = 0
		const named = new Set<string>()
		const { turns } = simulate(POLICIES.mixed, 0.6, {
			players: 1,
			bots: 3,
			n: 6,
			bossId: 'twins',
			watch: (q) => {
				most = Math.max(most, livingFoes(q).length)
				if (q.lastAction?.foe) named.add(q.lastAction.foe)
			},
		})
		expect(most).toBe(2)
		expect([...named].sort()).toEqual(['left', 'right'])
		expect(turns).toBeLessThan(25)
	})
})
