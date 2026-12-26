// 魔王不等人：想太久敵人會先出手，但每回合挨打的次數不變；演出不算時間
import { describe, expect, it } from 'vitest'
import {
	ARENA_SHOW_MS,
	type BossRoomState,
	bossTick,
	chargeOf,
	foeById,
	joinBossRoom,
	newBossRoom,
	setBossBots,
	setBossCalm,
	startBossMatch,
	submitBossBeat,
} from '../src/rules/battle.js'
import { ACTING_MAX_MS } from '../src/rules/pace.js'

function open(boss = 'herlan', humans = 1): BossRoomState {
	const room = newBossRoom(boss)
	for (let i = 0; i < humans; i++) joinBossRoom(room, { uid: 'abcd'[i], name: 'a' })
	startBossMatch(room, { uid: 'a', name: 'a' }, 0)
	return room
}
const pace = (room: BossRoomState, as: string, now: number, uid = 'a') =>
	submitBossBeat(room, uid, { kind: 'pace', pace: as }, now).accepted
/** 時鐘走到 to；ok 成立就停 */
function run(room: BossRoomState, from: number, to: number, ok = (_: BossRoomState) => false) {
	let now = from
	while (now < to && !ok(room)) bossTick(room, (now += 200))
	return now
}
const swinging = (r: BossRoomState) => r.phase === 'boss_turn'

describe('魔王不等人', () => {
	it('想滿二十秒，他就先出手；打完直接換下一回合', () => {
		const room = open()
		const at = run(room, 0, 60_000, swinging)
		expect(at).toBe(20_000)
		run(room, at, at + 20_000, (r) => r.phase === 'player_turn')
		expect(room.turnNo).toBe(2)
		expect(chargeOf(room, room.foes[0], room.clockAt)).toBe(0)
	})

	it('階段越後面越沒耐心', () => {
		for (const [stage, ms] of [
			[1, 15_000],
			[2, 11_000],
		]) {
			const room = open()
			room.foes[0].stage = room.foes[0].arenaStage = stage
			submitBossBeat(room, 'a', { kind: 'end' }, 0)
			const at = run(room, 0, 30_000, (r) => r.phase === 'player_turn')
			expect(run(room, at, at + 60_000, swinging) - at).toBe(ms)
		}
	})

	it('演出時不走，選招時走一半', () => {
		const room = open()
		pace(room, 'act', 1000)
		run(room, 1000, 7000)
		pace(room, 'browse', 7000)
		run(room, 7000, 17_000)
		pace(room, 'think', 17_000)
		// 想了 1 秒、選招 10 秒算 5 秒
		expect(chargeOf(room, room.foes[0], 17_000)).toBeCloseTo(6 / 20)
		expect(run(room, 17_000, 60_000, swinging)).toBe(31_000)
	})

	it('蓄力到一半被打進下一階段，不會馬上出手', () => {
		const room = open()
		run(room, 0, 16_000)
		room.foes[0].stage = 1
		expect(chargeOf(room, room.foes[0], 16_000)).toBeCloseTo(0.8)
		expect(run(room, 16_000, 60_000, swinging)).toBe(20_000)
	})

	it('換場地的那一回合，演完才開始算', () => {
		const room = open()
		room.foes[0].stage = 1
		submitBossBeat(room, 'a', { kind: 'end' }, 0)
		const at = run(room, 0, 30_000, (r) => r.phase === 'player_turn')
		expect(run(room, at, at + 60_000, swinging) - at).toBe(15_000 + ARENA_SHOW_MS)
	})

	it('防守時的演出不吃掉下一回合的保護', () => {
		const room = open()
		submitBossBeat(room, 'a', { kind: 'end' }, 0)
		pace(room, 'act', 0)
		const at = run(room, 0, 30_000, (r) => r.phase === 'player_turn')
		run(room, at, at + ACTING_MAX_MS - 400)
		expect(chargeOf(room, room.foes[0], at + ACTING_MAX_MS - 400)).toBe(0)
	})

	it('一直說自己在演出，也只擋得了一陣子', () => {
		const room = open()
		pace(room, 'act', 0)
		const at = run(room, 0, 90_000, swinging)
		expect(at).toBeGreaterThan(20_000)
		expect(at).toBeLessThanOrEqual(ACTING_MAX_MS + 20_000)
	})

	it('一個人切走視窗會等他；有同伴在想就照走', () => {
		const solo = open()
		pace(solo, 'away', 0)
		run(solo, 0, 120_000)
		expect(solo.phase).toBe('player_turn')
		const two = open('herlan', 2)
		pace(two, 'away', 0)
		expect(run(two, 0, 60_000, swinging)).toBe(20_000)
	})

	it('隊友正在出招時，滿了也等他打完', () => {
		const room = open('herlan', 2)
		run(room, 0, 18_000)
		pace(room, 'act', 18_000, 'b')
		run(room, 18_000, 22_000)
		expect(room.phase).toBe('player_turn')
		pace(room, 'think', 22_000, 'b')
		expect(run(room, 22_000, 30_000, swinging)).toBe(22_200)
	})

	it('只剩 AI 還沒走完，不催牠們', () => {
		const room = newBossRoom()
		joinBossRoom(room, { uid: 'a', name: 'a' })
		setBossBots(room, 'a', 1)
		startBossMatch(room, { uid: 'a', name: 'a' }, 0)
		submitBossBeat(room, 'a', { kind: 'end' }, 0)
		run(room, 0, 60_000)
		expect(room.phase).toBe('player_turn')
	})

	it('全部的敵人都打不到人、只在走位，時間到了一樣換回合', () => {
		const room = open('oldtown', 2)
		run(room, 0, 200)
		for (const f of room.foes) Object.assign(f, { holding: true, candidates: null })
		run(room, 200, 60_000, (r) => r.turnNo > 1)
		expect(room.turnNo).toBe(2)
		// 走位的不會憑空揮一下
		expect(room.players.a.hp).toBe(room.players.a.maxHp)
	})
	it('從容：一直等；只有房主能改', () => {
		const room = open('herlan', 1)
		expect(setBossCalm(room, 'x', true, 0)).toBe(false)
		expect(setBossCalm(room, 'a', true, 0)).toBe(true)
		run(room, 0, 120_000)
		expect(room.phase).toBe('player_turn')
	})

	it('教學不催人', () => {
		const room = open('sentinel')
		run(room, 0, 60_000)
		expect(room.strike).toBeNull()
	})
})

describe('好幾個敵人各自蓄力', () => {
	const back = (r: BossRoomState) => r.phase === 'player_turn'

	it('赫蘭先等不及；打完接回同一回合，點數與已經做的事都在', () => {
		const room = open('court')
		room.players.a.ap = 3
		room.players.a.casts = 1
		const at = run(room, 0, 60_000, swinging)
		expect(at).toBe(20_000)
		expect(room.strike?.foe).toBe('king')
		run(room, at, at + 20_000, back)
		expect(room.turnNo).toBe(1)
		expect(room.players.a.ap).toBe(3)
		expect(room.players.a.casts).toBe(1)
		expect(foeById(room, 'king')!.candidates).toBeNull()
		expect(foeById(room, 'left')!.candidates).not.toBeNull()
	})

	it('同一回合每個敵人只出手一次', () => {
		const room = open('court')
		for (const f of room.foes) f.hp = f.maxHp = 9999
		const seen: string[] = []
		let seq = 0
		for (let now = 0; now < 200_000 && room.turnNo === 1; now += 200) {
			room.players.a.hp = room.players.a.maxHp
			bossTick(room, now)
			if (room.strike && room.strike.seq !== seq) {
				seq = room.strike.seq
				seen.push(room.strike.foe)
			}
		}
		expect(seen).toEqual(['king', 'left', 'right'])
		expect(room.turnNo).toBe(2)
	})

	it('赫蘭打完後按結束，剩下的石衛接著出手', () => {
		const room = open('court')
		let now = run(room, 0, 60_000, swinging)
		now = run(room, now, now + 20_000, back)
		submitBossBeat(room, 'a', { kind: 'end' }, now)
		expect(room.phase).toBe('boss_turn')
		expect(room.strike?.foe).toBe('left')
		expect(room.queue).toEqual(['right'])
	})

	it('還沒出手的都倒了，按結束就收尾', () => {
		const room = open('court')
		let now = run(room, 0, 60_000, swinging)
		now = run(room, now, now + 20_000, back)
		for (const id of ['left', 'right']) foeById(room, id)!.hp = 0
		submitBossBeat(room, 'a', { kind: 'end' }, now)
		expect(room.turnNo).toBe(2)
		expect(room.phase).toBe('player_turn')
	})
})
