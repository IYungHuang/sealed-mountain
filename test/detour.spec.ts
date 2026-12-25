// 走到一半停下來打一場：打贏回到原地、輸了重打、斷線與中途加入都不會卡住
import { describe, expect, it, vi } from 'vitest'
import { act, type Client, enter, exit, type Room } from '../server/rooms.js'
import {
	bearerOf,
	bossTick,
	chargeOf,
	damageFrom,
	ENCOUNTERS,
	hurtShare,
	hurtShareAt,
	newBossRoom,
	joinBossRoom,
	startBossMatch,
	submitBossBeat,
} from '../src/rules/battle.js'
import { lightAt } from '../src/rules/echoes.js'
import { ACT_ONE } from '../src/rules/journey.js'
import { Ambush, AREAS } from '../src/rules/walk/index.js'

const person = (uid: string) => {
	const got: any[] = []
	return { uid, name: uid, got, send: (m: string) => void got.push(JSON.parse(m)) }
}
type Person = ReturnType<typeof person>
const { dimming } = AREAS

/** 直接站到某處旁邊，再走一小步過去 */
function stepTo(room: Room, me: Client, x: number, z: number, now = 5000) {
	Object.assign(room.walk!.people[me.uid], { x, z: z + 0.3, at: now - 1000 })
	return act(room, me, 'step', { x, z, turn: 0 }, now)
}
function party(id: string, n = 1): { room: Room; all: Person[] } {
	const all = Array.from({ length: n }, (_, i) => person(`${id}-${i}`)),
		room = enter(id, all[0], 'dimming')!
	for (const p of all) {
		enter(id, p)
		act(room, p, 'join', {}, 0)
	}
	return { room, all }
}
const win = (room: Room) => Object.assign(room.boss, { status: 'finished', winner: 'village' })
const lose = (room: Room) => Object.assign(room.boss, { status: 'finished', winner: 'boss' })

describe('路上的遭遇戰', () => {
	it('每一處攔路的都登記過，不在往上爬的順序裡，也沒有戰利品可以重複拿', () => {
		for (const area of Object.values(AREAS))
			for (const t of area.def.triggers)
				if (t instanceof Ambush) {
					expect(ENCOUNTERS).toHaveProperty(t.stage)
					expect(ENCOUNTERS[t.stage].loot).toBeUndefined()
					expect(ACT_ONE.stops.some((s) => s.stage === t.stage)).toBe(false)
				}
	})
	it('踏進去就開打：隊伍原班人馬，畫面切到戰場', () => {
		const { room, all } = party('detour-go', 2)
		act(room, all[0], 'bots', { count: 1 }, 0)
		const seats = [...room.boss.seatOrder]
		expect(stepTo(room, all[1], 0, -24).ok).toBe(true)
		expect(room.boss).toMatchObject({ bossId: 'queue', status: 'playing' })
		expect(room.boss.seatOrder).toEqual(seats)
		for (const p of all) expect(p.got.at(-1)).toMatchObject({ walk: null, detour: 'dimming' })
		// 打到一半誰都不能走、不能撿
		expect(act(room, all[0], 'step', { x: 0, z: -1, turn: 0 }, 9000).ok).toBe(false)
		expect(act(room, all[0], 'touch', { id: 'quill' }, 9000).ok).toBe(false)
		expect(act(room, all[0], 'climb', {}, 9000).ok).toBe(false)
	})
	it('打贏了回到原地，不會再遇上一次，走得到出口接上伊芙', () => {
		const { room, all } = party('detour-win')
		stepTo(room, all[0], 0, -24)
		win(room)
		expect(act(room, all[0], 'climb', {}, 6000).ok).toBe(true)
		expect(room.boss).toMatchObject({ bossId: 'cradle', status: 'lobby' })
		const told = all[0].got.at(-1)
		expect(told).toMatchObject({ detour: null, walk: { area: 'dimming' } })
		expect(told.walk.past).toContain('queue')
		expect(told.walk.people[all[0].uid]).toEqual([0, -24, 0])
		// 重按一次沒有用
		expect(act(room, all[0], 'climb', {}, 6000).ok).toBe(false)
		stepTo(room, all[0], 0, -25, 8000)
		expect(room.walk!.battle).toBeNull()
		stepTo(room, all[0], -14.6, -50.5, 12_000)
		expect(room.walk).toBeNull()
		expect(room.boss.bossId).toBe('cradle')
		expect(act(room, all[0], 'start', {}, 13_000).ok).toBe(true)
	})
	it.each(['start', 'reset'])('打贏之後按到 %s 也是繼續走，勝利不會被洗掉', (action) => {
		const { room, all } = party('detour-keep-' + action, 2)
		stepTo(room, all[0], 0, -24)
		win(room)
		expect(act(room, all[1], action, {}, 6000).ok).toBe(true)
		expect(room.boss).toMatchObject({ bossId: 'cradle', status: 'lobby' })
		expect(room.walk!.battle).toBeNull()
		expect(room.walk!.past).toContain('queue')
	})
	it('輸了回不去，重打的還是同一場，這次打贏就能走', () => {
		const { room, all } = party('detour-lose')
		stepTo(room, all[0], 0, -24)
		lose(room)
		expect(act(room, all[0], 'climb', {}, 6000).ok).toBe(false)
		expect(act(room, all[0], 'start', {}, 6000).ok).toBe(true)
		expect(room.boss).toMatchObject({ bossId: 'queue', status: 'playing' })
		expect(room.walk!.past).not.toContain('queue')
		win(room)
		expect(act(room, all[0], 'climb', {}, 7000).ok).toBe(true)
		expect(room.walk!.past).toContain('queue')
	})
	it('打到一半有人斷線、有人想加入：不會被送到別的地方', () => {
		vi.useFakeTimers()
		try {
			const { room, all } = party('detour-gone', 2)
			// 其中一個已經站在出口
			Object.assign(room.walk!.people[all[1].uid], { x: -14.6, z: -51 })
			stepTo(room, all[0], 0, -24)
			const late = person('detour-late')
			enter('detour-gone', late)
			expect(act(room, late, 'join', {}, 6000).ok).toBe(false)
			exit('detour-gone', room, all[0], 1000)
			vi.advanceTimersByTime(1500)
			expect(room.boss).toMatchObject({ bossId: 'queue', status: 'playing' })
			expect(room.walk?.battle).not.toBeNull()
			// 剩下的人打贏：他本來就在出口，直接接到下一場
			win(room)
			expect(act(room, all[1], 'climb', {}, 9000).ok).toBe(true)
			expect(room.walk).toBeNull()
			expect(room.boss).toMatchObject({ bossId: 'cradle', status: 'lobby' })
		} finally {
			vi.useRealTimers()
		}
	})
	it('敵人等每個人都載入好才開始蓄力；一直沒載好的，等到上限為止', () => {
		const { room, all } = party('detour-load', 2),
			[a, b] = all,
			foe = () => room.boss.foes[0]
		stepTo(room, a, 0, -24, 5000)
		// 切換頁面會先斷線，那不算離開
		submitBossBeat(room.boss, b.uid, { kind: 'pace', pace: 'away' }, 5100)
		expect(room.boss.paces[b.uid].as).toBe('load')
		expect(chargeOf(room.boss, foe(), 9000)).toBe(0)
		// 一個好了、一個還沒：鐘還是停著，慢的人不會一進來就挨打
		submitBossBeat(room.boss, a.uid, { kind: 'pace', pace: 'think' }, 9000)
		for (let t = 9000; t <= 34_800; t += 200) bossTick(room.boss, t)
		expect(chargeOf(room.boss, foe(), 34_800)).toBe(0)
		expect(room.boss.phase).toBe('player_turn')
		for (let t = 35_000; t <= 70_000; t += 200) bossTick(room.boss, t)
		expect(room.boss.swung.length + room.boss.turnNo).toBeGreaterThan(1)
		// 他再也沒回來：後面的回合不會每次都重等三十秒
		expect(room.boss.paces[b.uid]).toEqual({ as: 'load', since: 5000 })
	})
	it('旁觀的人不能替隊伍決定繼續走', () => {
		const { room, all } = party('detour-watch')
		stepTo(room, all[0], 0, -24)
		win(room)
		const other = person('detour-other')
		enter('detour-watch', other)
		expect(act(room, other, 'climb', {}, 6000).ok).toBe(false)
	})
})

describe('暗處', () => {
	const room = () => {
		const r = newBossRoom('queue')
		joinBossRoom(r, { uid: 'a', name: 'a' })
		startBossMatch(r, { uid: 'a', name: 'a' }, 0)
		// 提燈的人走到哪亮到哪，請他站遠一點
		Object.assign(bearerOf(r)!, { x: -4.6, z: 5 })
		return r
	}
	it('亮度是連續的：燈下全亮，走遠慢慢變暗', () => {
		const from = { lamps: [{ x: 0, z: 0, r: 3 }], surfaces: [] },
			at = [0, 2.4, 3, 3.6, 4.3].map((x) => lightAt({ x, z: 0 }, from))
		expect(at[0]).toBe(1)
		expect(at.at(-1)).toBe(0)
		for (let i = 1; i < at.length; i++) expect(at[i]).toBeLessThanOrEqual(at[i - 1])
		expect(at[2]).toBeGreaterThan(0)
		expect(at[2]).toBeLessThan(1)
	})
	it('敵人在暗處打起來比較輕；在牠腳邊點火就看得清楚', () => {
		const r = room(),
			foe = r.foes[0],
			p = r.players.a
		Object.assign(foe, { x: 0, z: 0 })
		Object.assign(p, { x: 0, z: 1.6 })
		const dark = damageFrom(r, 'a', 'steady', p, foe)
		r.surfaces.push({ id: 1, kind: 'fire', x: 0.9, z: 0, r: 1, left: 2, high: false, by: 'a' })
		const lit = damageFrom(r, 'a', 'steady', p, foe)
		expect(dark).toBeGreaterThan(0)
		expect(dark / lit).toBeCloseTo(0.65)
	})
	it('隊伍站在暗處，挨打也比較輕；其他場地不受影響', () => {
		const r = room(),
			p = r.players.a
		const dark = hurtShareAt(r, p, { x: 0, z: 0 }),
			lit = hurtShareAt(r, p, { x: 4.6, z: 4.4 })
		expect(lit).toBeCloseTo(hurtShare(p))
		expect(dark / lit).toBeCloseTo(0.65)
		const other = newBossRoom('herlan')
		joinBossRoom(other, { uid: 'a', name: 'a' })
		const q = other.players.a
		expect(hurtShareAt(other, q, { x: 0, z: 0 })).toBe(hurtShare(q))
	})
	it('走路與戰鬥是同一間矮廳', () => {
		const { floor } = ENCOUNTERS.queue
		for (const f of floor)
			for (const x of [f.x0 + 0.5, f.x1 - 0.5])
				for (const z of [f.z0 + 0.5, f.z1 - 0.5])
					expect(dimming.open({ x, z: z - 27 }, 0.1), `${x},${z}`).toBe(true)
	})
})
