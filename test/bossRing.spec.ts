// 法師、弓手、聖騎士的胸口朝向：'角色 招式' → 毫秒 → 度，由 __BOSS_CINE__.facing() 實機量得，動作改了要重量
import partyFacing from './fixtures/boss-party-facing.json'
import { describe, expect, it } from 'vitest'
import { BossCine } from '../client/game/core.js'
import { BossRing } from '../client/game/ring.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const [Cine, Ring]: any[] = [BossCine, BossRing]
const SCREENS = [
	['desktop', 1134, 631],
	['desktop wide', 1920, 1080],
	['desktop 4:3', 1024, 768],
	['tablet', 800, 560],
	['phone 390', 344, 523],
	['phone 360', 316, 484],
] as const
/** 橋上各處：左、中、右，前與後 */
const SPOTS = [
	['left', -2.4, 1.6],
	['middle', 0, 1.6],
	['right', 2.4, 1.6],
	['middle back', 0, 4],
	['front', 0, -1],
	['wall', 4.7, 7],
	['high', -4.7, 6.6],
] as const
/** 一根石柱：x 在那條線上、離前緣兩步 */
const post = (x: number) => ({ x, z: 0.4 })
const ITEMS = [
	...['left', 'stay', 'right'].map((id) => ({ id, cat: 'basic' })),
	...['power', 'smash'].map((id) => ({ id, cat: 'phys' })),
	...['guard', 'rally'].map((id) => ({ id, cat: 'skill' })),
	...['topple', 'rescue'].map((id) => ({ id, cat: 'field' })),
]

/** 選單鏡頭下的位置（px） */
function frame(w: number, h: number, home: { x: number; z: number }) {
	const cam = Cine.menuCam(home, w / h)
	const at = (x: number, y: number, z: number) => {
		const p = Cine.project(cam, { x, y, z }, w / h)
		// 右側場邊是鏡像構圖，翻回來比
		return { x: ((p.x * cam.dir + 1) / 2) * w, y: ((1 - p.y) / 2) * h, w: p.w }
	}
	return {
		cam,
		pivot: at(home.x, 1.35, home.z),
		tall: at(home.x, 0.35, home.z).y - at(home.x, 2.35, home.z).y,
		head: at(Cine.HEAD.x, Cine.HEAD.y, Cine.HEAD.z),
	}
}

describe('boss menu framing', () => {
	const cases: [string, number, number, string, number, number][] = []
	for (const [name, w, h] of SCREENS)
		for (const [spot, x, z] of SPOTS) {
			// 只做電腦版：小螢幕只顧橋面三個基本位置
			if (w < 1000 && !['left', 'middle', 'right'].includes(spot)) continue
			cases.push([name, w, h, spot, x, z])
		}

	it.each(cases)('%s %dx%d %s', (_n, w, h, _spot, x, z) => {
		{
			const { cam, pivot, tall, head } = frame(w, h, { x, z })
			// 英雄在左、霸王連頭在右，血條（上方 60px）不蓋住臉
			expect(pivot.w).toBeGreaterThan(1.5)
			expect(pivot.x / w).toBeLessThan(0.35)
			expect(head.x - pivot.x).toBeGreaterThan(w * 0.12)
			expect(head.x / w).toBeLessThan(0.86)
			expect(head.y).toBeGreaterThan(70)
			expect(Math.abs(cam.pos.x)).toBeLessThan(Math.max(5, Math.abs(x) + 2.6))
			for (const kind of [0, 1, 2, 3]) {
				const m = Ring.metrics(w, h, kind)
				// 弧離開身體：最近處在英雄身高三分之一以外
				expect(m.r1).toBeGreaterThan(tall * 0.36)
				// 四字招式名（含選中放大）放得進畫面，也不被底部橫條蓋住
				const floor = m.compact ? h - 132 : h
				for (const i of [0, 1, 2]) {
					const s = Ring.spot(m, 2, i, 3, 1)
					expect(pivot.x + s.x + m.f2 * 1.2 * 4 + 8).toBeLessThan(w)
					expect(pivot.y - s.y + m.f2).toBeLessThan(floor)
				}
				expect(pivot.y - Ring.spot(m, 1, 3, 4, 1).y + m.f1).toBeLessThan(floor)
			}
		}
	})
})

describe('boss ring menu', () => {
	it.each(SCREENS)(
		'%s: labels readable, targets big enough, neighbours do not overlap',
		(_n, w, h) => {
			for (const kind of [0, 1, 2, 3]) {
				const m = Ring.metrics(w, h, kind)
				expect(m.f1).toBeGreaterThanOrEqual(12)
				expect(m.f2).toBeGreaterThanOrEqual(13)
				expect(m.sub).toBeGreaterThanOrEqual(12)
				const cats = [0, 1, 2, 3].map((i) => Ring.spot(m, 1, i, 4, 1))
				const moves = [0, 1, 2].map((i) => Ring.spot(m, 2, i, 3, 1))
				for (let i = 1; i < 4; i++) expect(cats[i - 1].y - cats[i].y).toBeGreaterThan(m.f1 * 1.7)
				for (let i = 1; i < 3; i++)
					expect(moves[i - 1].y - moves[i].y).toBeGreaterThan(m.f2 * 1.1 + m.sub * 1.3)
				// 內排的字不壓到外排的弧
				for (const c of cats) {
					const right = c.x + m.f1 * 2.3 + (m.compact ? 5 : 10)
					expect(right).toBeLessThan(Math.sqrt(m.r2 ** 2 - c.y ** 2))
				}
				expect(Ring.spot(m, 2, 0, 3, -1).x).toBeCloseTo(-moves[0].x)
			}
		},
	)

	it('rolls through every item in order, across categories, and stops at the ends', () => {
		let id = 'left'
		const seen = [id]
		for (let i = 0; i < 12; i++) {
			id = Ring.roll(ITEMS, id, 1)
			if (seen[seen.length - 1] !== id) seen.push(id)
		}
		expect(seen).toEqual(ITEMS.map((x) => x.id))
		expect(Ring.roll(ITEMS, 'left', -1)).toBe('left')
		expect(Ring.target(ITEMS, 'rally')).toMatchObject({ cat: 2, idx: 1 })
		// 沒有地形行動時，類別環不留空格
		expect(Ring.target(ITEMS.slice(0, 7), 'power').cats).toHaveLength(3)
	})

	it('unfolds only when the menu comes back, never on first sight', () => {
		const f = Ring.createFlow()
		expect(f.step(true, 0, false)).toBe(null)
		expect(f.pose(0).open).toBe(1)
		expect(f.step(true, 100, false)).toBe(null)
		expect(f.step(false, 200, true)).toBe('cast')
		expect(f.pose(200 + Ring.CAST_MS)).toMatchObject({ visible: false })
		expect(f.step(true, 900, false)).toBe('deal')
		expect(f.pose(900).open).toBe(0)
		expect(f.pose(900 + Ring.OPEN_MS).open).toBe(1)
		expect(Ring.CAST_MS).toBeLessThanOrEqual(300)
	})
})

describe('attack storyboard', () => {
	const HOME = { x: 0, z: 1.6 }
	const CARDS = ['power', 'smash', 'guard', 'rally', 'topple']
	const camAt = (hero: number, card: string, t: number, impactT: number | null, x = 0) => {
		const p = {
			id: 1,
			hero,
			own: true,
			card,
			style: Cine.styleFor(hero, card),
			t,
			impactT,
			grade: impactT === null ? null : 'good',
		}
		const home = { ...HOME, x }
		return {
			c: Cine.attackCam(p, home, Cine.heroPose(p, home).pos, false, null),
			hero: Cine.heroPose(p, home).pos,
		}
	}

	// 騎士胸口朝向（度，0＝朝霸王，正值＝朝 +x），由 __BOSS_CINE__.facing() 在實機逐格量得；動作改了要重量
	const CHEST: Record<string, Record<number, number>> = {
		topple: {
			50: 50,
			100: 53,
			150: 57,
			200: 61,
			250: 64,
			300: 66,
			1110: 82,
			1150: 80,
			1200: 76,
			1250: 71,
			1300: 66,
			1350: 60,
			1400: 56,
		},
	}
	const seen = (yaw: number, chest: number) => Math.abs(((yaw - chest + 540) % 360) - 180)
	/** 連續看得到胸口（夾角小於 70 度）最久幾毫秒 */
	const frontal = (
		table: Record<number, number>,
		shot: string,
		cam: (t: number) => { shot: string; yaw: number },
	) => {
		let from = -1
		let best = 0
		for (const [k, chest] of Object.entries(table)) {
			const c = cam(+k)
			if (c.shot === shot && seen(c.yaw, chest) < 70) {
				if (from < 0) from = +k
				best = Math.max(best, +k - from)
			} else from = -1
		}
		return best
	}

	it('the knight pushing a pillar is seen from the chest side in the wind-up and the follow-through', () => {
		for (const x of [-2.4, 0, 2.4])
			for (const pillar of [null, post(-2.4), post(0), post(2.4)]) {
				const home = { ...HOME, x }
				for (const card of ['topple']) {
					// 推石柱只會發生在石柱所在的那一路
					if (pillar === null || Math.abs(pillar.x - x) > 1) continue
					const cam = (t: number) => {
						const p = {
							id: 1,
							hero: 0,
							own: true,
							card,
							style: Cine.styleFor(0, card),
							t,
							impactT: t > 750 ? 750 : null,
							grade: null,
						}
						return Cine.attackCam(p, home, Cine.heroPose(p, home).pos, false, pillar)
					}
					for (const shot of ['a', 'c'])
						expect(
							frontal(CHEST[card], shot, cam),
							[card, shot, x, pillar].join(' '),
						).toBeGreaterThanOrEqual(150)
				}
			}
	})

	it('stays continuous inside a shot and never cuts close to the hit', () => {
		for (const hero of [0, 1, 2, 3])
			for (const card of CARDS.filter((c) => !Cine.takesOf(hero, c))) {
				let last = 0
				let prev = camAt(hero, card, 0, null)
				for (let t = 10; t < 760; t += 10) {
					const now = camAt(hero, card, t, null)
					if (now.c.shot !== prev.c.shot) last = t
					else
						expect(Math.hypot(now.c.pos.x - prev.c.pos.x, now.c.pos.z - prev.c.pos.z)).toBeLessThan(
							0.35,
						)
					prev = now
				}
				expect(last).toBeLessThan(480)
			}
	})

	it('cameras stay out of the boss robe and inside the arena in every lane', () => {
		for (const x of [-2.4, 0, 2.4])
			for (const card of CARDS) {
				for (let t = 0; t < 760; t += 20) check(camAt(0, card, t, null, x).c)
				for (let t = 760; t < 1500; t += 20) check(camAt(0, card, t, 760, x).c)
			}
		function check(c: { pos: { x: number; y: number; z: number } }) {
			expect(c.pos.z).toBeGreaterThan(-4.4)
			expect(Math.abs(c.pos.x)).toBeLessThan(5)
			expect(c.pos.y).toBeGreaterThan(0.3)
		}
	})
})

describe('storyboarded takes', () => {
	const run = (
		hero: number,
		x: number,
		aspect: number,
		pillar: { x: number; z: number } | null,
		released = 780,
		card = 'steady',
	) => {
		const home = { x, z: 1.6 }
		const kindPat = Cine.patternOf(hero, card)
		const hitAt = kindPat.type === 'tap' ? kindPat.beats[0] : released + kindPat.loose
		const out: {
			t: number
			hitAt: number
			c: ReturnType<typeof Cine.attackCam>
			pos: { x: number; y: number; z: number }
		}[] = []
		for (let t = 0; t < hitAt + 1300; t += 10) {
			const p = {
				id: 1,
				hero,
				own: true,
				card,
				style: Cine.styleFor(hero, card),
				t,
				loose: t >= released ? released : null,
				impactT: t >= hitAt ? hitAt : null,
			}
			const pos = Cine.heroPose(p, home).pos
			out.push({ t, hitAt, c: Cine.attackCam(p, home, pos, aspect < 1, pillar, aspect), pos })
		}
		return out
	}
	/** 有自己分鏡的招式 */
	const TAKEN: [number, string][] = Object.entries(Cine.TAKES).flatMap(([h, cards]) =>
		Object.keys(cards as object).map((c): [number, string] => [Number(h), c]),
	)
	/** 按住型在蓄滿的那一刻放開 */
	const held = (hero: number, card: string) => {
		const p = Cine.patternOf(hero, card)
		return card === 'steady'
			? 780
			: p.type === 'draw'
				? p.full
				: p.type === 'charge'
					? p.steps[2] + 100
					: 0
	}
	const at = (f: ReturnType<typeof run>[number], x: number, y: number, z: number, aspect: number) =>
		Cine.project(f.c, { x, y, z }, aspect)

	it('is continuous inside a shot, inside the arena, and never cuts close to the hit', () => {
		for (const [hero, card] of TAKEN)
			for (const x of [-2.4, 0, 2.4])
				for (const aspect of [1.8, 0.66])
					for (const pillar of [null, post(0)]) {
						const f = run(hero, x, aspect, pillar, held(hero, card), card)
						for (let i = 1; i < f.length; i++) {
							const [a, b] = [f[i - 1].c, f[i].c]
							const tag = [hero, card, x, aspect, pillar, f[i].t].join(' ')
							if (a.shot !== b.shot) expect(f[i].hitAt - f[i].t, tag).toBeGreaterThanOrEqual(300)
							else
								expect(
									Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y, a.pos.z - b.pos.z),
									tag,
								).toBeLessThan(0.35)
							expect(Math.abs(b.pos.x), tag).toBeLessThanOrEqual(4.55)
							expect(b.pos.z, tag).toBeGreaterThan(-3.95)
							expect(b.pos.y, tag).toBeGreaterThan(0.36)
							// 場邊矮牆（x≈±4）會擋住貼地機位
							if (Math.abs(b.pos.x) > 4) expect(b.pos.y, tag).toBeGreaterThan(1.1)
						}
					}
	})

	it('keeps the hero left and the boss right on the blow, and the body in frame', () => {
		for (const [hero, card] of TAKEN)
			for (const x of [-2.4, 0, 2.4])
				for (const aspect of [1.8, 0.66]) {
					const f = run(hero, x, aspect, null, held(hero, card), card).find((k) => k.t >= k.hitAt)!
					const chest = at(f, f.pos.x, 1.5, f.pos.z, aspect)
					const boss = at(f, 0, 2.6, -4.6, aspect)
					const tag = [hero, card, x, aspect].join(' ')
					expect(chest.w, tag).toBeGreaterThan(1)
					expect(Math.abs(chest.x), tag).toBeLessThan(0.75)
					// 鐵壁與戰吼拍的是隊伍，不拍霸王
					if (Cine.styleFor(hero, card) !== 'support' || card === 'steady')
						expect(boss.x, tag).toBeGreaterThan(chest.x + 0.2)
				}
	})

	// 胸口朝向（度，0＝朝霸王，正值＝朝 +x）：騎士、法師、弓手、聖騎士，按住型在 780 放開。
	// 由 __BOSS_CINE__.facing() 實機逐格量得，動作改了要重量
	const FACING: Record<number, number>[] = [
		{
			50: 50,
			100: 55,
			150: 64,
			200: 73,
			250: 80,
			300: 84,
			350: 86,
			400: 86,
			450: 86,
			500: 84,
			550: 84,
			600: 84,
			650: 81,
			700: 51,
			750: -3,
			800: -65,
			850: -74,
			900: -77,
			950: -70,
			1000: -27,
			1050: 52,
			1100: 73,
			1150: 80,
			1200: 81,
			1250: 61,
			1270: 51,
			1280: 51,
			1330: 52,
			1380: 53,
			1430: 53,
			1480: 53,
			1530: 53,
			1580: 52,
			1630: 52,
			1680: 52,
			1730: 51,
			1780: 51,
			1830: 51,
			1880: 50,
		},
		{
			50: 42,
			100: 45,
			150: 52,
			200: 60,
			250: 67,
			300: 73,
			350: 77,
			400: 79,
			450: 80,
			500: 80,
			550: 80,
			600: 78,
			650: 78,
			700: 78,
			750: 78,
			800: 72,
			850: 45,
			900: -31,
			930: -37,
			980: -31,
			1030: -30,
			1080: -22,
			1130: -6,
			1180: 22,
			1230: 52,
			1280: 56,
			1330: 54,
			1380: 52,
			1430: 49,
			1480: 47,
			1530: 45,
			1580: 43,
			1630: 42,
			1680: 38,
			1730: 35,
			1780: 33,
			1830: 31,
			1880: 31,
		},
		{
			50: 54,
			100: 57,
			150: 62,
			200: 69,
			250: 76,
			300: 82,
			350: 86,
			400: 88,
			450: 89,
			500: 90,
			550: 90,
			600: 90,
			650: 90,
			700: 90,
			750: 90,
			800: 90,
			830: 88,
			880: 85,
			930: 84,
			980: 77,
			1030: 64,
			1080: 55,
			1130: 54,
			1180: 54,
			1230: 54,
			1280: 54,
			1330: 54,
			1380: 54,
			1430: 54,
			1480: 54,
			1530: 54,
			1580: 53,
			1630: 49,
			1680: 46,
			1730: 44,
			1780: 43,
			1830: 42,
			1880: 41,
		},
		{
			50: 44,
			100: 50,
			150: 60,
			200: 70,
			250: 78,
			300: 82,
			350: 84,
			400: 85,
			450: 85,
			500: 83,
			550: 83,
			600: 83,
			650: 79,
			700: 55,
			750: 4,
			800: -65,
			850: -73,
			900: -73,
			950: -68,
			1000: -62,
			1050: -54,
			1100: -27,
			1150: 38,
			1170: 64,
			1180: 63,
			1230: 62,
			1280: 61,
			1330: 59,
			1380: 59,
			1430: 58,
			1480: 57,
			1530: 56,
			1580: 54,
			1630: 52,
			1680: 50,
			1730: 48,
			1780: 46,
			1830: 45,
			1880: 44,
		},
	]

	it('shows the chest in the wind-up and again after the first blow, never only a back', () => {
		for (const hero of [0, 1, 2, 3])
			for (const x of [-2.4, 0])
				for (const aspect of [1.8, 0.66]) {
					const frames = run(hero, x, aspect, null)
					const longest = (from: number, to: number, limit: number) => {
						let start = -1
						let best = 0
						for (const [k, beta] of Object.entries(FACING[hero])) {
							const f = frames[Math.round(+k / 10)]
							if (!f || +k < from || +k > to) continue
							const see = Math.abs(((f.c.yaw - beta + 540) % 360) - 180)
							if (see < limit) {
								if (start < 0) start = +k
								best = Math.max(best, +k - start)
							} else start = -1
						}
						return best
					}
					const tag = [hero, x, aspect].join(' ')
					expect(longest(0, frames[0].hitAt, 80), tag + ' wind-up').toBeGreaterThanOrEqual(300)
					expect(longest(frames[0].hitAt, 1900, 90), tag + ' after').toBeGreaterThanOrEqual(150)
				}
		// 騎士三刀打完要看得到正面
		const k = run(0, 0, 1.8, null)
		for (const t of [1280, 1480, 1680])
			expect(Math.abs(k[t / 10].c.yaw - FACING[0][t]), String(t)).toBeLessThan(70)
	})

	// 騎士四招的胸口朝向，量法同上（斷空斬在 720、戰吼在 700 放開）
	const MOVE_FACING: Record<string, Record<number, number>> = {
		power: {
			50: 42,
			100: 42,
			150: 42,
			200: 42,
			250: 41,
			300: 40,
			350: 38,
			400: 36,
			450: 36,
			500: 36,
			550: 36,
			600: 36,
			650: 36,
			700: 36,
			750: 30,
			800: 11,
			830: 10,
			880: 49,
			930: 55,
			980: 55,
			1030: 54,
			1080: 53,
			1130: 53,
			1180: 52,
			1230: 52,
			1280: 52,
			1330: 52,
			1380: 52,
			1430: 51,
			1480: 50,
			1530: 50,
			1580: 49,
			1630: 49,
			1680: 47,
			1730: 45,
			1780: 43,
			1830: 41,
			1880: 40,
		},
		smash: {
			50: 64,
			100: 66,
			150: 70,
			200: 73,
			250: 75,
			300: 77,
			350: 80,
			400: 83,
			450: 83,
			500: 82,
			550: 82,
			600: 82,
			650: 82,
			700: 66,
			750: 19,
			800: -79,
			850: -95,
			900: -137,
			950: 169,
			1000: 113,
			1050: 49,
			1100: 34,
			1150: 27,
			1200: 12,
			1250: 32,
			1280: 47,
			1330: 53,
			1380: 53,
			1430: 53,
			1480: 53,
			1530: 54,
			1580: 54,
			1630: 55,
			1680: 55,
			1730: 56,
			1780: 55,
			1830: 54,
			1880: 53,
		},
		guard: {
			50: 50,
			100: 48,
			150: 44,
			200: 40,
			250: 37,
			300: 35,
			350: 34,
			400: 34,
			450: 34,
			500: 34,
			550: 34,
			600: 34,
			650: 34,
			700: 38,
			750: 20,
			770: 10,
			820: 8,
			870: 8,
			920: 8,
			970: 8,
			1020: 8,
			1070: 8,
			1120: 8,
			1170: 8,
			1220: 8,
			1270: 8,
			1320: 8,
			1370: 8,
			1420: 8,
			1470: 8,
			1520: 7,
			1570: 7,
			1620: 6,
			1670: 6,
			1720: 6,
			1770: 6,
			1820: 6,
			1870: 6,
		},
		rally: {
			50: 24,
			100: 27,
			150: 31,
			200: 36,
			250: 39,
			300: 41,
			350: 42,
			400: 42,
			450: 41,
			500: 41,
			550: 41,
			600: 41,
			650: 41,
			700: 41,
			750: 35,
			800: 23,
			820: 8,
			830: 8,
			880: 8,
			930: 8,
			980: 8,
			1030: 8,
			1080: 8,
			1130: 8,
			1180: 8,
			1230: 8,
			1280: 8,
			1330: 8,
			1380: 8,
			1430: 8,
			1480: 8,
			1530: 8,
			1580: 8,
			1630: 7,
			1680: 6,
			1730: 6,
			1780: 7,
			1830: 13,
			1880: 16,
		},
	}

	it('every knight move shows the chest before and after the blow, in every lane', () => {
		for (const [card, table] of Object.entries(MOVE_FACING))
			for (const x of [-2.4, 0, 2.4])
				for (const aspect of [1.8, 0.66])
					for (const pillar of [null, post(x)]) {
						const f = run(0, x, aspect, pillar, held(0, card), card)
						const longest = (from: number, to: number) => {
							let start = -1
							let best = 0
							for (const [k, beta] of Object.entries(table)) {
								if (+k < from || +k > to) continue
								const yaw = f[Math.round(+k / 10)].c.yaw
								if (Math.abs(((yaw - beta + 540) % 360) - 180) < 75) {
									if (start < 0) start = +k
									best = Math.max(best, +k - start)
								} else start = -1
							}
							return best
						}
						const tag = [card, x, aspect, pillar].join(' ')
						expect(longest(0, 700), tag + ' wind-up').toBeGreaterThanOrEqual(250)
						expect(longest(f[0].hitAt, 1850), tag + ' after').toBeGreaterThanOrEqual(300)
					}
	})

	it('mage, archer and paladin show the chest before and after the blow, in every lane', () => {
		for (const [key, table] of Object.entries(partyFacing)) {
			const hero = +key[0]
			const card = key.slice(2)
			for (const x of [-2.4, 0, 2.4])
				for (const aspect of [1.8, 0.66]) {
					const f = run(hero, x, aspect, null, held(hero, card), card)
					const longest = (from: number, to: number) => {
						let start = -1
						let best = 0
						for (const [k, beta] of Object.entries(table)) {
							if (+k < from || +k > to || !f[Math.round(+k / 10)]) continue
							const yaw = f[Math.round(+k / 10)].c.yaw
							if (Math.abs(((yaw - beta + 540) % 360) - 180) < 75) {
								if (start < 0) start = +k
								best = Math.max(best, +k - start)
							} else start = -1
						}
						return best
					}
					const tag = [key, x, aspect].join(' ')
					expect(longest(0, 760), tag + ' wind-up').toBeGreaterThanOrEqual(200)
					expect(longest(f[0].hitAt, f[0].hitAt + 1200), tag + ' after').toBeGreaterThanOrEqual(300)
				}
		}
	})

	it('guard and rally bring the party into frame only once they land', () => {
		for (const hero of [0, 1, 2, 3])
			for (const card of ['guard', 'rally']) {
				const f = run(hero, 0, 1.8, null, held(hero, card), card)
				expect(f.filter((k) => k.c.party).map((k) => k.t >= k.hitAt)).not.toContain(false)
				expect(f.filter((k) => k.c.party).length).toBeGreaterThan(50)
			}
		expect(run(0, 0, 1.8, null, 720, 'power').some((k) => k.c.party)).toBe(false)
	})

	it('cuts away from a frontal ending instead of blending through the hero', () => {
		for (const hero of [0, 1, 2, 3])
			for (const card of ['steady', 'power', 'smash', 'guard', 'rally'])
				for (const x of [-2.4, 0, 2.4])
					for (const { c, t } of run(hero, x, 1.8, null, held(hero, card), card))
						if (c.w > 0 && c.w < 1)
							expect(Math.abs(c.yaw), [hero, card, x, t].join(' ')).toBeGreaterThan(80)
	})

	it('every hero is shot and timed differently', () => {
		const hit = [0, 1, 2, 3].map((h) => run(h, 0, 1.8, null).find((k) => k.t >= k.hitAt)!.c)
		const open = [0, 1, 2, 3].map((h) => run(h, 0, 1.8, null)[0].c)
		for (let a = 0; a < 4; a++)
			for (let b = a + 1; b < 4; b++) {
				const far = (p: typeof hit) =>
					Math.hypot(p[a].pos.x - p[b].pos.x, p[a].pos.y - p[b].pos.y, p[a].pos.z - p[b].pos.z) +
					Math.abs(p[a].fov - p[b].fov) / 10
				expect(far(hit) + far(open), a + '-' + b).toBeGreaterThan(0.8)
				expect(Cine.patternOf(a, 'steady')).not.toEqual(Cine.patternOf(b, 'steady'))
			}
	})
})

describe('counter takes', () => {
	const LANES = [-2.4, 0, 2.4]
	const ASPECTS = [1.8, 0.66]
	const cam = (kind: number, seat: number, x: number, aspect: number, t: number) =>
		Cine.counterCam(t, { x, z: 1.6 }, aspect < 1.05, seat, kind, aspect)
	const each = (
		fn: (kind: number, seat: number, x: number, aspect: number, tag: string) => void,
	) => {
		for (const kind of [0, 1, 2, 3])
			for (const seat of [0])
				// 畫面主角一律用 0 號落點，與座位無關
				for (const x of LANES)
					for (const aspect of ASPECTS)
						fn(kind, seat, x, aspect, 'hero ' + kind + ' seat ' + seat + ' x ' + x + ' @' + aspect)
	}

	// 反擊時的胸口朝向（度，0＝朝霸王，正值＝朝 +x），由 __BOSS_CINE__.facing() 實機逐格量得，動作改了要重量
	const CHEST: Record<number, number>[] = [
		{
			100: 37,
			200: -14,
			300: -57,
			400: -68,
			500: -69,
			550: -68,
			1500: 75,
			1600: 83,
			1700: 82,
			1800: 82,
			1900: 82,
			2000: 83,
		},
		{
			100: 46,
			200: 44,
			300: 29,
			400: 10,
			500: -5,
			550: -9,
			1500: -11,
			1600: -8,
			1700: 6,
			1800: 26,
			1900: 42,
			2000: 50,
		},
		{
			100: 51,
			200: 46,
			300: 53,
			400: 62,
			500: 64,
			550: 67,
			1500: 85,
			1600: 70,
			1700: 61,
			1800: 53,
			1900: 50,
			2000: 47,
		},
		{
			100: 39,
			200: 41,
			300: 43,
			400: 45,
			500: 45,
			550: 45,
			1500: 45,
			1600: 66,
			1700: 65,
			1800: 64,
			1900: 63,
			2000: 62,
		},
	]

	it('shows every hero from the chest side while crouching and when holding the finish', () => {
		each((kind, seat, x, aspect, tag) => {
			// 右路機位被岩壁限制，收招時只求側面
			const limit = aspect < 1 ? 82 : 72
			for (const [t, chest] of Object.entries(CHEST[kind])) {
				const c = cam(kind, seat, x, aspect, +t)
				const off = Math.abs(((c.yaw - chest + 540) % 360) - 180)
				if (+t < 600 || +t >= 1900) expect(off, tag + ' t ' + t).toBeLessThan(limit)
			}
		})
	})

	it('cuts once, well before the blow, and glides in between, inside the arena', () => {
		each((kind, seat, x, aspect, tag) => {
			let prev = cam(kind, seat, x, aspect, 0)
			const cuts: number[] = []
			for (let t = 10; t <= 2460; t += 10) {
				const c = cam(kind, seat, x, aspect, t)
				if (c.id !== prev.id) cuts.push(t)
				else {
					const step = Math.hypot(c.pos.x - prev.pos.x, c.pos.y - prev.pos.y, c.pos.z - prev.pos.z)
					expect(step, tag + ' t ' + t).toBeLessThan(0.3)
				}
				// 衝到場中央的收得更緊；站在原地的只要不出兩側岩壁
				expect(c.pos.x, tag).toBeLessThanOrEqual(Cine.COUNTERS[kind].stage.rushes ? 3.41 : 4.56)
				expect(c.pos.x, tag).toBeGreaterThanOrEqual(-4.56)
				expect(c.pos.z, tag).toBeGreaterThan(-4.4)
				expect(c.pos.y, tag).toBeGreaterThan(0.3)
				prev = c
			}
			expect(cuts.length, tag).toBe(1)
			expect(cuts[0], tag).toBeLessThan(Cine.T.COUNTER_IMPACT - 300)
		})
	})

	it('keeps the hero left, the boss right and both in frame from the leap to the last blow', () => {
		each((kind, seat, x, aspect, tag) => {
			for (let t = 800; t <= Cine.T.COUNTER_IMPACT + 300; t += 40) {
				const c = cam(kind, seat, x, aspect, t)
				const h = Cine.counterHero(t, { x, z: 1.6 }, seat, kind).pos
				const chest = Cine.project(c, { x: h.x, y: h.y + 1.6, z: h.z }, aspect)
				const boss = Cine.project(c, { x: 0, y: 3.6, z: -5 }, aspect)
				expect(chest.w, tag).toBeGreaterThan(1)
				expect(Math.abs(chest.x), tag + ' t ' + t).toBeLessThan(0.85)
				expect(Math.abs(chest.y), tag + ' t ' + t).toBeLessThan(0.75)
				expect(boss.x, tag + ' t ' + t).toBeGreaterThan(chest.x + 0.15)
				expect(boss.x, tag + ' t ' + t).toBeLessThan(1)
			}
		})
	})

	it('keeps the whole head in the opening portrait, even when a wall limits the camera', () => {
		each((kind, seat, x, aspect, tag) => {
			for (let t = 0; t <= 600; t += 50) {
				const c = cam(kind, seat, x, aspect, t)
				const h = Cine.counterHero(t, { x, z: 1.6 }, seat, kind).pos
				const top = Cine.project(c, { x: h.x, y: h.y + 2.05, z: h.z }, aspect)
				expect(top.y, tag + ' t ' + t).toBeLessThan(t >= 500 ? 0.8 : 0.98) // 後段有上黑邊
				expect(Math.abs(top.x), tag + ' t ' + t).toBeLessThan(0.8)
			}
		})
	})

	it('stands on the ground for the second blow, holds the finish, and is home by the end', () => {
		each((kind, seat, x, _aspect, tag) => {
			const home = { x, z: 1.6 }
			const at = (t: number) => Cine.counterHero(t, home, seat, kind).pos
			const { beats } = Cine.COUNTERS[kind]
			expect(beats[0]).toBe(0)
			expect(at(Cine.T.COUNTER_IMPACT + beats[1]).y, tag).toBeLessThan(0.02)
			const finish = at(Cine.T.COUNTER_IMPACT + 300)
			expect(at(Cine.T.COUNTER_IMPACT + 800)).toEqual(finish)
			const end = at(Cine.T.COUNTER_END)
			expect(Math.hypot(end.x - home.x, end.z - home.z), tag).toBeLessThan(0.01)
			let prev = at(0)
			for (let t = 10; t <= Cine.T.COUNTER_END; t += 10) {
				const p = at(t)
				expect(Math.hypot(p.x - prev.x, p.y - prev.y, p.z - prev.z), tag + ' t ' + t).toBeLessThan(
					0.45,
				)
				prev = p
			}
		})
	})

	it('every hero gets a different counter', () => {
		for (let k = 0; k < 4; k++)
			for (let n = k + 1; n < 4; n++) {
				const [p, q] = [cam(k, 0, 0, 1.8, 1180), cam(n, 0, 0, 1.8, 1180)]
				const [r, s] = [cam(k, 0, 0, 1.8, 560), cam(n, 0, 0, 1.8, 560)]
				const far = (u: typeof p, v: typeof p) =>
					Math.hypot(u.pos.x - v.pos.x, u.pos.y - v.pos.y, u.pos.z - v.pos.z) +
					Math.abs(u.fov - v.fov) / 10
				expect(far(p, q) + far(r, s), k + '-' + n).toBeGreaterThan(0.8)
			}
	})
})

describe('guard camera', () => {
	const shots: [number, number, number][] = []
	for (const kind of [0, 1, 2, 3])
		for (const x of [-2.4, 0, 2.4])
			for (const aspect of [1.8, 1.43, 0.66]) shots.push([kind, x, aspect])

	it('never hides the tells: skull, both gleams and the hero stay in frame and apart', () => {
		for (const [kind, x, aspect] of shots) {
			const c = Cine.guardCam({ x, z: 1.6 }, aspect, kind, 0)
			const at = (p: { x: number; y: number; z: number }) => Cine.project(c, p, aspect)
			const tag = [kind, x, aspect].join(' ')
			const head = at(Cine.HEAD)
			expect(Math.abs(head.x), tag).toBeLessThan(0.85)
			expect(head.y, tag).toBeLessThan(0.86)
			for (const side of [-1.5, 1.5]) {
				const g = at({ x: side, y: 5, z: -3.6 })
				expect(Math.abs(g.x), tag + ' gleam ' + side).toBeLessThan(1.05)
				expect(Math.abs(g.y), tag + ' gleam ' + side).toBeLessThan(0.9)
			}
			const top = at({ x, y: 2.3, z: 1.6 })
			expect(Math.abs(top.x), tag).toBeLessThan(0.75)
			expect(top.y, tag).toBeGreaterThan(-0.4)
			expect((head.x - top.x) * (x > 1 ? -1 : 1), tag).toBeGreaterThan(0.2) // 右路左右鏡像
			// 岩壁內
			expect(Math.abs(c.pos.x), tag).toBeLessThanOrEqual(3.75)
			expect(c.pos.y, tag).toBeGreaterThan(0.3)
		}
	})

	it('closes in without a cut after the last parry', () => {
		for (const [kind, x, aspect] of shots) {
			let prev = Cine.guardCam({ x, z: 1.6 }, aspect, kind, 0)
			for (let k = 0.05; k <= 1.001; k += 0.05) {
				const c = Cine.guardCam({ x, z: 1.6 }, aspect, kind, k)
				expect(
					Math.hypot(c.pos.x - prev.pos.x, c.pos.y - prev.pos.y, c.pos.z - prev.pos.z),
				).toBeLessThan(0.3)
				prev = c
			}
			const chest = Cine.project(prev, { x, y: 1.6, z: 1.6 }, aspect)
			expect(Math.abs(chest.x)).toBeLessThan(0.7)
		}
	})

	it('chains reactions without a jump, even at the fastest tempo', () => {
		// void_barrage 快刀間隔 350ms，短於閃避全長
		for (const kind of [0, 1, 2, 3])
			for (const gap of [260, 350, 425]) {
				const at = Cine.dodgePose(kind, gap, 1)
				const next = Cine.dodgePose(kind, 0, -1)
				const c = Cine.carry(at, 0)
				expect(next.x + c.x).toBeCloseTo(at.x, 5)
				expect(next.y + c.y).toBeCloseTo(at.y, 5)
				expect(next.z + c.z).toBeCloseTo(at.z, 5)
				expect(Cine.carry(at, 110).x).toBeCloseTo(0, 5)
			}
		expect(Cine.carry(null, 0)).toEqual({ x: 0, y: 0, z: 0, roll: 0 })
	})

	it('dodges into open space and ends back in formation', () => {
		expect(Cine.dodgeSide(-2.4, null, 0)).toBe(1)
		expect(Cine.dodgeSide(2.4, null, 0)).toBe(-1)
		expect(Cine.dodgeSide(0, post(0.4), 1)).toBe(-1)
		expect(Cine.dodgeSide(0, post(-0.4), 0)).toBe(1)
		// 場邊的地往中間閃，不會閃到外面
		expect(Cine.dodgeSide(-5.4, null, 0)).toBe(1)
		expect(Cine.dodgeSide(-3.6, null, 0)).toBe(-1)
		expect(Cine.dodgeSide(5.4, null, 0)).toBe(-1)
		expect(Cine.dodgeSide(3.6, null, 0)).toBe(1)
		expect(Cine.dodgeSide(0, null, 0)).toBe(-Cine.dodgeSide(0, null, 1))
		const peak = [0, 1, 2, 3].map((kind) => {
			let best = 0
			for (let t = 0; t <= Cine.DODGE_MS; t += 10)
				best = Math.max(best, Cine.dodgePose(kind, t, 1).x)
			const end = Cine.dodgePose(kind, Cine.DODGE_MS, 1)
			expect(Math.abs(end.x) + Math.abs(end.y) + Math.abs(end.z) + Math.abs(end.roll)).toBeLessThan(
				0.01,
			)
			expect(end.seen).toBe(1)
			return best
		})
		expect(peak[3]).toBeLessThan(peak[0]) // 聖騎士頂著盾只退半步
	})
})
