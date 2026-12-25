// 用走的一段路：站得住的地方、撿東西、劇情、出口；以及伺服器怎麼把它接在兩場之間
import { describe, expect, it, vi } from 'vitest'
import { act, type Client, enter, exit, vault } from '../server/rooms.js'
import { TOWER } from '../src/rules/journey.js'
import { AREAS, areaOf, Exit, Find, inBox, RUN, type Spot, Walk } from '../src/rules/walk/index.js'

/** 從一點走到另一點：在格子上找路。找不到是 null */
function route(
	area: (typeof AREAS)[string],
	from: Spot,
	goal: (p: Spot) => boolean,
): Spot[] | null {
	const key = (p: Spot) => `${Math.round(p.x * 2)},${Math.round(p.z * 2)}`
	const snap = { x: Math.round(from.x * 2) / 2, z: Math.round(from.z * 2) / 2 }
	const back = new Map<string, Spot | null>([[key(snap), null]])
	const queue = [snap]
	for (const p of queue) {
		if (goal(p)) {
			const out: Spot[] = []
			for (let q: Spot | null = p; q; q = back.get(key(q))!) out.unshift(q)
			return out
		}
		for (const [dx, dz] of [
			[0.5, 0],
			[-0.5, 0],
			[0, 0.5],
			[0, -0.5],
		]) {
			const q = { x: p.x + dx, z: p.z + dz }
			if (back.has(key(q)) || !area.clear(p, q)) continue
			back.set(key(q), p)
			queue.push(q)
		}
	}
	return null
}
const person = (uid: string) => {
	const got: any[] = []
	return { uid, name: uid, got, send: (m: string) => void got.push(JSON.parse(m)) }
}

describe('每一段路', () => {
	for (const area of Object.values(AREAS)) {
		const { entry, triggers, leads, grounds } = area.def
		it(`${area.def.name}：站得住、走得到每一處、接得到下一場`, () => {
			expect(TOWER.stops.find((s) => s.stage === leads)?.way).toBe(area.id)
			for (const s of entry.spots) expect(area.stands(s)).toBe(true)
			for (const t of triggers)
				expect(
					route(area, entry.spots[0], (p) => t.reaches(p)),
					t.id,
				).not.toBeNull()
			expect(triggers.some((t) => t instanceof Exit)).toBe(true)
			expect(new Set(triggers.map((t) => t.id)).size).toBe(triggers.length)
			// 接縫沒有落差：每一步高低差都跨得過去
			for (const g of grounds)
				for (let x = g.box.x0; x <= g.box.x1; x += 0.4)
					for (const z of [g.box.z0, g.box.z1])
						expect(
							Math.abs(area.height({ x, z: z - 0.05 }) - area.height({ x, z: z + 0.05 })) < 0.2 ||
								!area.stands({ x, z }, 0.1),
						).toBe(true)
		})
	}
	it('路上登記的段落都存在，而且接到同一場', () => {
		for (const s of TOWER.stops) if (s.way) expect(areaOf(s.way)?.def.leads, s.stage).toBe(s.stage)
	})
	it('牆與桌子擋得住，貼著牆會滑過去', () => {
		const { passage } = AREAS
		expect(passage.stands({ x: 0, z: -15 })).toBe(true)
		expect(passage.stands({ x: 2.1, z: -15 })).toBe(false)
		expect(passage.stands({ x: -13, z: -27.5 })).toBe(false)
		const at = passage.slide({ x: 1.7, z: -12 }, { x: 2, z: -12.3 })
		expect(at).toEqual({ x: 1.7, z: -12.3 })
	})
})

describe('井邊的棧道', () => {
	const { flue } = AREAS
	it('鏡頭可以懸在井上，腳不行', () => {
		const over = { x: 5, z: -36.5 }
		expect(flue.open(over, 0.3)).toBe(true)
		expect(flue.stands(over)).toBe(false)
		expect(flue.clear({ x: 5, z: -26.5 }, { x: 5, z: -31 })).toBe(false)
	})
	it('前面那一場還沒做好，走到底也不離開', () => {
		const end = flue.trigger('in')!.zone,
			at = { x: 1, z: (end.z0 + end.z1) / 2, turn: 0, at: 0 }
		for (const ready of [true, false]) {
			const w = new Walk(flue, () => true, ready)
			w.join('a', 0)
			w.people.a = at
			w.move('a', { ...at, x: 1.2 }, 1000)
			expect(w.over).toBe(ready)
		}
	})
})

describe('走路', () => {
	const open = (collect = () => true) => {
		const w = new Walk(AREAS.passage, collect)
		w.join('a', 0)
		return w
	}
	it('太快、穿牆、亂填的座標都不算', () => {
		const w = open()
		expect(w.move('a', { x: 0, z: -4, turn: 0 }, 1000)).toBe(true)
		expect(w.move('a', { x: 0, z: -20, turn: 0 }, 2000)).toBe(false)
		expect(w.move('a', { x: 5, z: -4, turn: 0 }, 9000)).toBe(false)
		expect(w.move('a', { x: 'x', z: NaN, turn: 0 }, 9000)).toBe(false)
		expect(w.move('nobody', { x: 0, z: -4, turn: 0 }, 9000)).toBe(false)
		expect(w.people.a).toMatchObject({ x: 0, z: -4 })
	})
	it('搆不到就拿不了；劇情只發生一次', () => {
		const w = open()
		expect(w.touch('a', 'salve')).toBe(false)
		w.move('a', { x: 0, z: -5, turn: 0 }, 2000)
		w.move('a', { x: 0, z: -5.4, turn: 0 }, 3000)
		expect(w.past).toEqual(['shut'])
		w.people.a = { ...w.people.a, x: 1.2, z: -15 }
		expect(w.touch('a', 'salve')).toBe(true)
		// 劇情不能用伸手觸發
		expect(w.touch('a', 'shut')).toBe(false)
	})
	it('真人到齊才走；沒到的人離開了，剩下的就可以走', () => {
		const w = open()
		w.join('b', 0)
		const up = AREAS.passage.trigger('up')!.zone
		w.people.a = { ...w.people.a, x: -14.8, z: up.z1 + 0.2 }
		expect(w.move('a', { x: -14.8, z: up.z1 - 0.4, turn: 0 }, 2000)).toBe(true)
		expect(w.over).toBe(false)
		w.drop('b')
		expect(w.over).toBe(true)
	})
})

describe('接在兩場之間', () => {
	it('打贏第 5 層 → 走路 → 撿東西、換裝 → 到第 6 層大廳', () => {
		const me = person('walk-me') as Client & { got: any[] },
			room = enter('walk-room', me, 'hall')!
		act(room, me, 'join', {}, 0)
		act(room, me, 'bots', { count: 2 }, 0)
		Object.assign(room.boss, { status: 'finished', winner: 'village' })
		expect(act(room, me, 'climb', {}, 0).ok).toBe(true)
		expect(room.boss.bossId).toBe('quarters')
		expect(me.got.at(-1).walk).toMatchObject({ area: 'passage', past: [] })
		// 還在路上不能開打
		expect(act(room, me, 'start', {}, 0).ok).toBe(false)

		let now = 0
		const go = (goal: (p: Spot) => boolean) => {
			const p = room.walk!.people[me.uid]
			for (const q of route(AREAS.passage, p, goal)!)
				if (room.walk) {
					now += (0.5 / RUN) * 1000
					act(room, me, 'step', { ...q, turn: 0 }, now)
				}
		}
		const near = (id: string) => (p: Spot) => {
			const t = AREAS.passage.trigger(id)
			return t instanceof Find && Math.hypot(p.x - t.at.x, p.z - t.at.z) < 1.2
		}
		go(near('chalk'))
		expect(me.got.at(-1).type).toBe('steps')
		expect(act(room, me, 'touch', { id: 'chalk' }, now).ok).toBe(true)
		expect(act(room, me, 'touch', { id: 'chalk' }, now).ok).toBe(false)
		expect(vault.all(me.uid).map((o) => o.def)).toContain('chalkStub')
		expect(me.got.at(-1).found).toContain('passage/chalk')
		expect(act(room, me, 'wear', { gear: 'chalkStub' }, now).ok).toBe(true)

		go((p) => inBox(AREAS.passage.trigger('up')!.zone, p))
		expect(room.walk).toBeNull()
		expect(me.got.at(-1).walk).toBeNull()
		expect(room.boss.players[me.uid].gear?.map((o) => o.def)).toEqual(['chalkStub'])
		expect(act(room, me, 'start', {}, now).ok).toBe(true)
	})
	it('走到一半重新整理：人還在原地', () => {
		const me = person('walk-back'),
			room = enter('walk-two', me, 'passage')!
		act(room, me, 'join', {}, 0)
		act(room, me, 'step', { x: 0, z: -3, turn: 1 }, 1000)
		room.clients.delete(me)
		const again = person('walk-back'),
			same = enter('walk-two', again, 'hall')!
		expect(same).toBe(room)
		act(same, again, 'join', {}, 2000)
		expect(again.got.at(-1).walk.people['walk-back']).toEqual([0, -3, 1])
	})
})

describe('隊友直接關掉視窗', () => {
	it.each([
		['隊員', 'host'],
		['房主', 'mate'],
	])('%s 斷線：寬限過後不再等他，剩下的人走得出去', (_who, stays) => {
		vi.useFakeTimers()
		try {
			const id = `gone-${stays}`,
				both = { host: person(`${id}-a`), mate: person(`${id}-b`) },
				left = both[stays as 'host' | 'mate'],
				lost = both[stays === 'host' ? 'mate' : 'host']
			const room = enter(id, both.host, 'passage')!
			enter(id, both.mate)
			act(room, both.host, 'join', {}, 0)
			act(room, both.mate, 'join', {}, 0)
			// 剩下的人已經站在出口
			Object.assign(room.walk!.people[left.uid], { x: -14.8, z: -45.5 })
			act(room, left, 'step', { x: -14.8, z: -45.6, turn: 0 }, 1000)
			expect(room.walk).not.toBeNull()
			exit(id, room, lost, 5000)
			vi.advanceTimersByTime(4000)
			expect(room.walk).not.toBeNull()
			vi.advanceTimersByTime(2000)
			expect(room.walk).toBeNull()
			expect(room.boss.players).not.toHaveProperty(lost.uid)
			expect(room.boss.hostUid).toBe(left.uid)
			expect(room.boss).toMatchObject({ bossId: 'quarters', status: 'lobby' })
		} finally {
			vi.useRealTimers()
		}
	})
})
