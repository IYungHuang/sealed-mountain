import { describe, expect, it } from 'vitest'
import { douse } from '../src/rules/body.js'
import {
	eased,
	lasting,
	RESIST_MAX,
	RESIST_MIN,
	resistAll,
	resistOf,
	type Resists,
	type ResistSource,
} from '../src/rules/resist.js'
import { afflict, reactionHurt, searOf, type Soaked, soak } from '../src/rules/soak.js'
import {
	payTax,
	paceWith,
	STATUSES,
	tickStatuses,
	type StatusId,
	type StatusState,
} from '../src/rules/status.js'
import type { Element, Surface } from '../src/rules/surfaces.js'

const nature = (resists: Resists): ResistSource[] => [{ origin: 'nature', resists }]
const who = (statuses: StatusState[] = [], resists: Resists = {}): Soaked => ({
	x: 0,
	z: 0,
	build: 'boss',
	high: false,
	grounded: true,
	statuses,
	resists: nature(resists),
})
const fire = (more: Partial<Surface> = {}): Surface => ({
	id: 1,
	kind: 'fire',
	x: 0,
	z: 0,
	r: 1.5,
	high: false,
	left: 2,
	by: '',
	...more,
})
const ELEMENTS: Element[] = ['fire', 'water', 'oil', 'ice']
const IDS = Object.keys(STATUSES) as StatusId[]
const worn = (id: StatusId, left = STATUSES[id].turns): StatusState => ({ id, left })

describe('抗性加總', () => {
	const from = (origin: ResistSource['origin'], fire: number): ResistSource => ({
		origin,
		resists: { fire },
	})
	it('裝備全部相加，藥水只算最強的一瓶，減益只算最重的一個', () => {
		expect(resistOf([from('gear', 0.1), from('gear', 0.2)], 'fire')).toBeCloseTo(0.3)
		expect(resistOf([from('potion', 0.1), from('potion', 0.2)], 'fire')).toBeCloseTo(0.2)
		expect(resistOf([from('bane', -0.1), from('bane', -0.3)], 'fire')).toBeCloseTo(-0.3)
	})
	it('先後順序不影響結果', () => {
		const list = [from('nature', 0.2), from('gear', 0.3), from('potion', 0.1), from('bane', -0.25)]
		expect(resistOf([...list].reverse(), 'fire')).toBeCloseTo(resistOf(list, 'fire'))
	})
	it('疊再多也不會免疫，弱點也有底', () => {
		expect(resistOf(Array(9).fill(from('gear', 0.5)), 'fire')).toBe(RESIST_MAX)
		expect(resistOf(Array(9).fill(from('gear', -0.5)), 'fire')).toBe(RESIST_MIN)
		expect(eased(30, RESIST_MAX)).toBeGreaterThan(0)
	})
	it('只管自己那一種', () => {
		expect(resistOf([from('nature', 0.5)], 'ice')).toBe(0)
	})
	it('沒有門檻：抗性每差 1%，傷害與回合都跟著變', () => {
		for (let r = RESIST_MIN; r < RESIST_MAX; r += 0.01) {
			expect(lasting(2, r + 0.01)).toBeLessThan(lasting(2, r))
			expect(eased(30, r + 0.01)).toBeLessThan(eased(30, r))
			expect(lasting(2, r) - lasting(2, r + 0.01)).toBeLessThan(0.04)
		}
		expect(lasting(2, 0)).toBe(2)
	})
	it('牽涉兩種元素時各占一半', () => {
		expect(resistAll([from('nature', 0.4)], ['fire', 'oil'])).toBeCloseTo(0.2)
		expect(resistAll([from('nature', 0.4)], [])).toBe(0)
	})
})

describe('沾上元素', () => {
	it('沒有抗性時，和原本的反應完全一樣', () => {
		// 碰到水會被洗掉、會多撐一回合的藥與粉不算，見 eightElements.spec.ts
		const plain = IDS.filter((id) => !Object.keys(STATUSES[id].touched).length)
		const bodies = [
			[],
			...plain.map((a) => [worn(a)]),
			...plain.flatMap((a) => plain.filter((b) => b !== a).map((b) => [worn(a), worn(b)])),
			[{ id: 'burning', left: 3, fed: true }],
			[{ id: 'oiled', left: null }],
		] as StatusState[][]
		const pours = ELEMENTS.flatMap((a) => [[a], ...ELEMENTS.map((b) => [a, b])])
		for (const body of bodies)
			for (const list of pours) expect(soak(who(body), list)).toEqual(douse(body, list))
	})
	it('抗性只改新沾上的，不動本來就在身上的', () => {
		const list = [worn('oiled', 2)]
		const { statuses } = soak(who(list, { water: 0.5, oil: 0.5 }), ['water'])
		expect(statuses).toEqual([worn('oiled', 2), worn('wet', 1)])
	})
	it('怕冰的人寒得比較久', () => {
		expect(soak(who([], { ice: -0.25 }), ['ice']).statuses).toEqual([worn('chilled', 2.5)])
	})
	it('耐冰夠高就凍不住，只是變慢', () => {
		const { statuses, reactions } = soak(who([worn('wet')], { ice: 0.5, water: 0.5 }), ['ice'])
		expect(reactions).toEqual([{ type: 'freeze' }])
		expect(statuses.map((s) => s.id)).toEqual(['chilled'])
		expect(afflict(who([], { ice: 0.5 }), 'frozen')).toEqual([
			{ id: 'frozen', left: null, power: 0.75 },
		])
	})
	it('凍結扣的點數照份量算，扣不成整數的變成慢一點', () => {
		/** 4 點行動點實際走得了多少 */
		const reach = (r: number) => {
			const h = { statuses: afflict(who([], { ice: r, water: r }), 'frozen') }
			const ap = 4 - payTax(h)
			tickStatuses(h)
			return ap * paceWith(h)
		}
		expect(reach(0)).toBe(2)
		expect([-0.4, -0.2, 0, 0.2, 0.4].map(reach)).toEqual(
			[-0.4, -0.2, 0, 0.2, 0.4].map(reach).sort((a, b) => a - b),
		)
		expect(reach(0.2)).toBeGreaterThan(2)
		expect(reach(-0.2)).toBeLessThan(2)
	})
	it('最後一回合的零頭只燒零頭的份量，全程加起來剛好照比例', () => {
		const total = (r: number) => {
			const h = { statuses: soak(who([], { fire: r }), ['fire']).statuses }
			let sum = 0
			while (h.statuses.length) {
				sum += searOf(who(h.statuses), [])
				tickStatuses(h)
			}
			return sum
		}
		expect(total(0.18)).toBeCloseTo(total(0) * 0.82, 0)
		expect(total(-0.2)).toBeCloseTo(total(0) * 1.2, 0)
	})
	it('抗性不影響發生什麼反應', () => {
		for (const a of ELEMENTS)
			for (const b of ELEMENTS)
				expect(soak(who([], { [a]: 0.4, [b]: 0.4 }), [a, b]).reactions).toEqual(
					douse([], [a, b]).reactions,
				)
	})
})

describe('掉多少血', () => {
	it('身上和腳下都有火，只算最痛的一處', () => {
		const alone = searOf(who(), [fire({ fed: true })])
		expect(searOf(who([worn('burning')]), [fire(), fire({ id: 2, fed: true })])).toBe(alone)
	})
	it('踩不到地的碰不到地上的火，身上的照樣燒', () => {
		const up = { ...who(), grounded: false }
		expect(searOf(up, [fire()])).toBe(0)
		expect(searOf({ ...up, statuses: [worn('burning')] }, [])).toBeGreaterThan(0)
	})
	it('高台上下互不影響', () => {
		expect(searOf(who(), [fire({ high: true })])).toBe(0)
	})
	it('耐火的少燒，怕火的多燒；耐冰的一樣痛', () => {
		const at = (resists: Resists) => searOf(who([], resists), [fire()])
		expect(at({ fire: 0.5 })).toBeLessThan(at({}))
		expect(at({ fire: -0.5 })).toBeGreaterThan(at({}))
		expect(at({ ice: 0.5 })).toBe(at({}))
	})
	it('爆燃看火與油的抗性，體型不同傷害不同', () => {
		expect(reactionHurt(who([], { fire: 0.5 }), 'blast')).toBe(22.5)
		expect(reactionHurt(who([], { fire: 0.5, oil: 0.5 }), 'blast')).toBe(15)
		expect(reactionHurt(who(), 'blast')).toBe(30)
		expect(reactionHurt({ ...who(), build: 'hero' }, 'blast')).toBe(16)
	})
})
