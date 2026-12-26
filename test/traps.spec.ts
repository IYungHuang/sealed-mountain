// 牆上的弩：什麼時候射、打到誰一直看得到；預覽等於結算；不分敵我；拉過鏈子這回合就不會再射
import { describe, expect, it } from 'vitest'
import { canStand, inShape, type Vec } from '../src/rules/arena.js'
import { OLDTOWN, OLDTOWN_LAYOUTS } from '../src/rules/arenas/oldtown.js'
import {
	bossTick,
	type BossRoomState,
	joinBossRoom,
	newBossRoom,
	planDevice,
	startBossMatch,
	submitBossBeat,
	trapHurtAt,
	trapsDue,
	WHIFF_MS,
} from '../src/rules/battle.js'
import { OLDTOWN_FIGHT } from '../src/rules/bosses/goblins.js'
import { deviceOf } from '../src/rules/devices.js'
import { trapOf } from '../src/rules/traps.js'

// 模型與布景還沒做好，正式的清單裡沒有它

const FAR = { x: -1, z: 8.4 }
/** 一個人、第 turn 回合、敵人都不出手也站得遠遠的 */
function match(at: Vec, turn: number): BossRoomState {
	const r = newBossRoom('oldtown')
	joinBossRoom(r, { uid: 'a', name: 'a' })
	startBossMatch(r, { uid: 'a', name: 'a' }, 0)
	r.props = []
	r.surfaces = []
	r.turnNo = turn
	Object.assign(r.players.a, at, { from: { ...at } })
	for (const [i, f] of r.foes.entries())
		Object.assign(f, {
			x: 7,
			z: -7 + i * 0.1,
			candidates: [[], []],
			holding: i > 0,
			y: undefined,
			perched: undefined,
		})
	// 這裡只看弩線，不演開場之後的事件
	r.events = Object.fromEntries(OLDTOWN_FIGHT.events!.map(({ id }) => [id, { omen: 0, done: 0 }]))
	return r
}
function pass(r: BossRoomState): void {
	submitBossBeat(r, 'a', { kind: 'end' }, 1)
	for (let t = 20_000; r.phase !== 'player_turn' && t < 200_000; t += 10_000)
		bossTick(r, t + WHIFF_MS)
}
const foe = (r: BossRoomState, id: string) => r.foes.find((f) => f.id === id)!

describe('弩線', () => {
	it('照節拍輪流，和亂數、和誰在場上無關', () => {
		const ids = (turn: number) => trapsDue(match(FAR, turn)).map((t) => t.id)
		expect([1, 2, 3, 4].map(ids)).toEqual([['bridge'], ['west'], ['east'], ['bridge']])
	})
	it('每一條隨時都說得出再過幾回合', () => {
		const west = trapOf(OLDTOWN.traps!.find((t) => t.id === 'west')!)
		expect([1, 2, 3, 4, 5].map((t) => west.wait(t))).toEqual([1, 0, 2, 1, 0])
		for (let t = 1; t < 9; t++) expect(west.armed(t)).toBe(west.wait(t) === 0)
	})
	it('預覽說掉多少血就掉多少血', () => {
		const r = match({ x: -4.8, z: 3.6 }, 2)
		const told = trapHurtAt(r, r.players.a, r.players.a)
		expect(told).toBeGreaterThan(0)
		const { hp } = r.players.a
		pass(r)
		expect(r.players.a.hp).toBe(hp - told)
		expect(r.lastDefense!.shot).toMatchObject({ traps: ['west'], hurt: { a: told } })
	})
	it('旁邊、屋頂上、攤子後面都沒事', () => {
		const r = match(FAR, 3)
		const [east] = trapsDue(r)
		expect(east.strikes({ x: 3.3, z: 4, level: 0 }, [])).toBe(true)
		expect(east.strikes({ x: 5, z: 4, level: 0 }, [])).toBe(false)
		expect(east.strikes({ x: 3.3, z: 4, level: 1 }, [])).toBe(false)
		const stall = { kind: 'rack' as const, x: 3.3, z: 2.8, standing: true }
		expect(east.strikes({ x: 3.3, z: 4, level: 0 }, [stall])).toBe(false)
		// 箭從北邊來：站在攤子前面擋不到
		expect(east.strikes({ x: 3.3, z: 1.6, level: 0 }, [stall])).toBe(true)
	})
	it('站在線上的敵人一樣中箭', () => {
		const r = match(FAR, 2)
		Object.assign(foe(r, 'left'), { x: -4.8, z: 0 })
		const { hp, maxHp } = foe(r, 'left')
		pass(r)
		expect(r.lastDefense!.shot!.foes.left).toBe(Math.round(maxHp * 0.22))
		expect(foe(r, 'left').hp).toBeCloseTo(hp - Math.round(maxHp * 0.22), 5)
	})
})

describe('拉發的鏈子', () => {
	const chain = OLDTOWN.devices!.find((d) => d.id === 'chain-west')!
	it('現在就射，這回合結束時不再射；預覽等於結果', () => {
		const r = match(chain.at, 2)
		Object.assign(foe(r, 'left'), { x: -4.8, z: 0 })
		const plan = planDevice(r, 'a', chain.id)!
		const { hp } = foe(r, 'left')
		expect(submitBossBeat(r, 'a', { kind: 'device', device: chain.id }, 1).accepted).toBe(true)
		expect(hp - foe(r, 'left').hp).toBeCloseTo(plan.foes.left, 5)
		expect(r.lastAction!.shot!.traps).toEqual(['west'])
		expect(planDevice(r, 'a', chain.id)).toBeNull()
		pass(r)
		expect(r.lastDefense!.shot).toBeUndefined()
	})
	it('還沒輪到的那一條拉不動', () => {
		expect(planDevice(match(chain.at, 1), 'a', chain.id)).toBeNull()
	})
	it('拉鏈子的位置站得到，也不在自己那一條的範圍裡', () => {
		for (const spec of OLDTOWN.devices!.filter((d) => d.trap)) {
			expect(canStand(OLDTOWN.floor, [], [], deviceOf(spec).spec.at), spec.id).toBe(true)
			const shape = trapOf(OLDTOWN.traps!.find((t) => t.id === spec.trap)!).shape()
			expect(inShape(shape, spec.at, spec.at), spec.id).toBe(false)
		}
	})
	it('街面上那三條線兩種場地狀態都一樣，只換節拍', () => {
		const [slow, fast] = OLDTOWN_LAYOUTS.map((l) =>
			l
				.traps!.filter((t) => !t.level)
				.sort((a, b) => a.id.localeCompare(b.id))
				.map(({ id, from, to }) => ({ id, from, to })),
		)
		expect(fast).toEqual(slow)
	})
})
