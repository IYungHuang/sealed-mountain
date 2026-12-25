import { describe, expect, it } from 'vitest'
import { douse } from '../src/rules/body.js'
import { DOSE_MAX } from '../src/rules/ground.js'
import { ITEMS } from '../src/rules/items.js'
import { pour, stir } from '../src/rules/reactions.js'
import { reactionHurt, searOf, soak, type Soaked } from '../src/rules/soak.js'
import { welling } from '../src/rules/springs.js'
import { cleansed, soiled, type StatusState } from '../src/rules/status.js'
import { type Element, MAX_SURFACES, type Surface } from '../src/rules/surfaces.js'

const who = (statuses: StatusState[] = [], more: Partial<Soaked> = {}): Soaked => ({
	x: 0,
	z: 0,
	build: 'hero',
	high: false,
	grounded: true,
	statuses,
	resists: [],
	...more,
})
const venom = (stack: number, left = 3): StatusState => ({ id: 'poisoned', left, stack })
const put = (kind: Element, x: number, more: Partial<Surface> = {}) => ({
	x,
	z: 0,
	r: 1.5,
	high: false,
	left: 2,
	by: '',
	...more,
	kind,
})

describe('毒在身上', () => {
	it('一次一層往上疊，最多五層，每次都重新計時', () => {
		let { statuses } = soak(who(), ['poison'])
		expect(statuses).toEqual([venom(1)])
		statuses = soak(who([venom(1, 1)]), ['poison']).statuses
		expect(statuses).toEqual([venom(2)])
		statuses = soak(who(), Array<Element>(9).fill('poison')).statuses
		expect(statuses).toEqual([venom(DOSE_MAX)])
	})
	it('層數越多，每回合掉越多血；人和巨人一樣會中', () => {
		expect([1, 2, 5].map((n) => searOf(who([venom(n)]), []))).toEqual([3, 6, 15])
		expect(searOf(who([venom(5)], { build: 'boss' }), [])).toBe(20)
	})
	it('碰到火全部炸開，毒用光，火留在身上', () => {
		const { statuses, reactions } = douse([venom(4)], ['fire'])
		expect(reactions).toEqual([{ type: 'burst', dose: 4 }])
		expect(statuses).toEqual([{ id: 'burning', left: 2 }])
		expect(reactionHurt(who(), 'burst', 4)).toBe(24)
		expect(reactionHurt(who([], { build: 'boss' }), 'burst', 4)).toBe(52)
	})
	it('水與油沖不掉也擠不掉', () => {
		const { statuses } = douse([venom(2)], ['oil', 'water'])
		expect(statuses.map((s) => s.id).sort()).toEqual(['oiled', 'poisoned', 'wet'])
	})
	it('算是沾到身上的東西，倒下時會清掉', () => {
		const h = { statuses: [venom(1), { id: 'rallied', left: 2 } as const] }
		expect(soiled(h)).toBe(true)
		expect(cleansed(h)).toEqual([{ id: 'rallied', left: 2 }])
	})
})

describe('毒氣', () => {
	it('相連的一次炸光，照各自的濃度', () => {
		const gas = [put('poison', 0, { dose: 3 }), put('poison', 2, { dose: 1 }), put('poison', 9)]
		const list = gas.map((s, i) => ({ ...s, id: i + 1 }))
		const out = pour(list, put('fire', -1.5))
		expect(out.reactions.map((r) => [r.type, r.dose])).toEqual([
			['burst', 3],
			['burst', 1],
		])
		expect(out.list.map((s) => [s.kind, s.x])).toEqual([
			['poison', 9],
			['fire', -1.5],
		])
	})
	it('飄到火旁邊自己會炸', () => {
		const list = [put('fire', 0), put('poison', 2, { dose: 2 })].map((s, i) => ({ ...s, id: i }))
		const out = stir(list)
		expect(out.reactions).toMatchObject([{ type: 'burst', dose: 2 }])
		expect(out.list.map((s) => s.kind)).toEqual(['fire'])
		expect(stir(out.list)).toEqual({ list: out.list, reactions: [] })
	})
	it('氣口每回合鋪開、變濃，有上限；旁邊有火就積不起來', () => {
		const spots = [{ kind: 'vent', x: 0, z: 0 }] as const
		let list: Surface[] = []
		const seen: [number, number | undefined][] = []
		for (let i = 0; i < 5; i++) {
			list = welling(list, spots)
			seen.push([list[0].r, list[0].dose])
		}
		expect(seen[0]).toEqual([1.1, 1])
		expect(seen[4]).toEqual([2.1, 3])
		expect(list).toHaveLength(1)
		expect(welling([{ ...put('fire', 1), id: 1 }], spots).map((s) => s.kind)).toEqual(['fire'])
	})
	it('地底冒的不佔名額，也不會被擠掉', () => {
		let list = welling([], [{ kind: 'vent', x: 50, z: 0 }])
		for (let i = 0; i < MAX_SURFACES + 3; i++) list = pour(list, put('ice', i * 4)).list
		expect(list).toHaveLength(MAX_SURFACES + 1)
		expect(list.some((s) => s.rooted)).toBe(true)
	})
})

describe('解毒散', () => {
	it('清掉毒，之後幾回合比較不容易中', () => {
		const p = { hp: 50, maxHp: 100, downed: false, statuses: [venom(4)] }
		const did: string[] = []
		const ctx = {
			heal: () => did.push('heal'),
			give: (s: string) => did.push(s),
			cure: (e: string) => did.push('-' + e),
			soothe: () => 0,
			mimic: (k: string) => did.push(k),
			gust: () => 0,
		}
		expect(ITEMS.antidote.helps(p)).toBe(true)
		ITEMS.antidote.use(ctx, p)
		expect(did).toEqual(['-poison', 'proofed'])
		const foe = { soaks: new Set<Element>(['poison']) }
		expect(ITEMS.antidote.worth(p, foe)).toBeGreaterThan(
			ITEMS.antidote.worth({ ...p, statuses: [venom(1)] }, foe),
		)
	})
})
