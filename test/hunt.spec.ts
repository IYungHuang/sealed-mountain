// 敵人怎麼挑招、怎麼走過來：不隔著屋子出手，不穿屋子，大個子不進窄巷
import { describe, expect, it } from 'vitest'
import { dist, onFloor, type Vec } from '../src/rules/arena.js'
import {
	type BossRoomState,
	bossTick,
	defOf,
	hitsAt,
	inSight,
	joinBossRoom,
	kindOf,
	livingFoes,
	newBossRoom,
	startBossMatch,
	submitBossBeat,
} from '../src/rules/battle.js'

/** 一個人站在 at 打幾回合；each 在每次預告之後看一眼 */
function hunt(
	seed: number,
	spots: Vec[],
	each: (r: BossRoomState, from: Record<string, Vec>) => void,
) {
	const r = newBossRoom('quarters')
	joinBossRoom(r, { uid: 'a', name: 'a' })
	startBossMatch(r, { uid: 'a', name: 'a' }, 0)
	r.seed = seed
	const me = r.players.a
	me.hp = me.maxHp = 9999
	let now = 0
	for (const at of spots) {
		Object.assign(me, at)
		const from: Record<string, Vec> = {}
		submitBossBeat(r, 'a', { kind: 'end' }, (now += 100))
		const steps = Object.fromEntries(r.foes.map((f) => [f.id, f.steps ?? 0]))
		for (let i = 0; i < 40 && r.phase === 'boss_turn'; i++) {
			for (const f of r.foes) from[f.id] = { x: f.x, z: f.z }
			bossTick(r, (now += 20_000))
		}
		for (const f of r.foes) if ((f.steps ?? 0) === steps[f.id]) delete from[f.id]
		each(r, from)
	}
}
const ROUTE = [
	{ x: 0, z: 6.5 },
	{ x: -7.1, z: 7 },
	{ x: -7.1, z: 3 },
	{ x: -7.1, z: 0 },
	{ x: -4.4, z: 3.6 },
	{ x: -4.4, z: 3.6 },
	{ x: 7, z: 2 },
	{ x: 4, z: -4 },
]
const SEEDS = [3, 17, 90, 411]

describe('挑招', () => {
	it('預告了就一定有一邊打得到看得見的人；打不到的只靠過來', () => {
		let held = 0
		for (const seed of SEEDS)
			hunt(seed, ROUTE, (r) => {
				const me = r.players.a
				for (const f of livingFoes(r)) {
					if (f.holding) {
						held++
						expect(f.candidates).toBeNull()
						continue
					}
					expect(inSight(defOf(r), f, me), `${f.id} ${f.move}`).toBe(true)
					expect(
						f.candidates!.some((c) => hitsAt(r, f, c, me, 'a').inside),
						`${f.id} ${f.move}`,
					).toBe(true)
				}
			})
		expect(held).toBeGreaterThan(0)
	})
	it('全都打不到的回合照樣走得完', () => {
		hunt(5, [{ x: -7.1, z: 3 }], (r) => expect(r.phase).toBe('player_turn'))
	})
	it('貼著地的招碰不到屋頂上的人', () => {
		hunt(8, [{ x: -4.4, z: 3.6 }], (r) => {
			const horse = r.foes.find((f) => f.id === 'horse')!
			Object.assign(horse, { x: -4.4, z: 7, move: 'gallop' })
			const lane = [{ type: 'beam' as const, angle: Math.PI, half: 1.1, far: 8.5 }]
			expect(hitsAt(r, horse, lane, { x: -4.4, z: 3.6 }, 'a').inside).toBe(false)
			expect(hitsAt(r, horse, lane, { x: -4.4, z: 5.6 }, 'a').inside).toBe(true)
		})
	})
})
describe('走過來', () => {
	it('沿著街走，不穿屋子也不上屋頂；走到的地方就是站的地方', () => {
		let walked = 0
		for (const seed of SEEDS)
			hunt(seed, ROUTE, (r, from) => {
				const { floor } = defOf(r)
				for (const f of livingFoes(r)) {
					if (!from[f.id] || !f.path) continue
					walked++
					const end = f.path.at(-1)!
					expect(dist(end, f)).toBeLessThan(0.01)
					const ground = floor.filter((q) => !q.ladders)
					// 出手時可能先移動過，所以只看路線本身
					for (let i = 1; i < f.path.length; i++)
						for (let k = 0; k <= 1; k += 0.1) {
							const [a, b] = [f.path[i - 1], f.path[i]]
							const p = { x: a.x + (b.x - a.x) * k, z: a.z + (b.z - a.z) * k }
							expect(onFloor(ground, p), `${f.id} ${JSON.stringify(p)}`).toBe(true)
						}
				}
			})
		expect(walked).toBeGreaterThan(10)
	})
	it('領班不走進比他窄的巷子', () => {
		for (const seed of SEEDS)
			hunt(seed, ROUTE, (r) => {
				const g = r.foes[0]
				for (const p of g.path ?? [])
					expect(
						defOf(r).floor.some(
							(q) =>
								!q.ladders &&
								Math.min(q.x1 - q.x0, q.z1 - q.z0) >= kindOf(r, g).gait!.girth &&
								p.x >= q.x0 - 0.01 &&
								p.x <= q.x1 + 0.01 &&
								p.z >= q.z0 - 0.01 &&
								p.z <= q.z1 + 0.01,
						),
						JSON.stringify(p),
					).toBe(true)
			})
	})
})
