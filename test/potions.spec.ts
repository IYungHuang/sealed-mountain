// 後來加的藥水、丟在敵人身上的粉、耳鳴與手抖
import { describe, expect, it } from 'vitest'
import {
	canUse,
	damageFrom,
	hurtShare,
	joinBossRoom,
	newBossRoom,
	startBossMatch,
	strideOf,
	submitBossBeat,
} from '../src/rules/battle.js'
import {
	addStatus,
	dealtWith,
	hasStatus,
	shatter,
	slackWith,
	tickStatuses,
} from '../src/rules/status.js'

function fight(stage = 'hall') {
	const r = newBossRoom(stage)
	joinBossRoom(r, { uid: 'a', name: 'a' })
	startBossMatch(r, { uid: 'a', name: 'a' }, 0)
	const p = r.players.a
	p.items = { quill: 2, crust: 2, tea: 2, mortar: 2, lime: 2 }
	const use = (item: string, target?: string) => {
		p.ap = 4
		return submitBossBeat(r, 'a', { kind: 'item', item, target }, 0).accepted
	}
	return { r, p, use }
}

describe('喝下去的', () => {
	it('羽粉走得遠，灰漿挨得住但走不遠；一次只有一種在身上', () => {
		const { p, use } = fight()
		const plain = strideOf(p)
		expect(use('quill')).toBe(true)
		expect(strideOf(p)).toBeGreaterThan(plain * 1.3)
		expect(use('mortar')).toBe(true)
		expect(strideOf(p)).toBeLessThan(plain)
		expect(hurtShare(p)).toBeCloseTo(0.8)
		expect(hasStatus(p, 'fleet')).toBe(false)
	})
	it('鹽殼挨過一下就碎', () => {
		const { p, use } = fight()
		use('crust')
		tickStatuses(p)
		tickStatuses(p)
		expect(hurtShare(p)).toBeCloseTo(0.5)
		expect(use('crust')).toBe(false)
		shatter(p)
		expect(hurtShare(p)).toBe(1)
	})
	it('濃茶把耳鳴與手抖都壓下去，格擋比平常寬', () => {
		const { p, use } = fight()
		addStatus(p, 'rattled')
		addStatus(p, 'daunted')
		expect(slackWith(p)).toBeLessThan(0)
		expect(dealtWith(p)).toBeLessThan(1)
		expect(use('tea')).toBe(true)
		expect(slackWith(p)).toBeGreaterThan(0)
		expect(dealtWith(p)).toBe(1)
		// 已經醒著，又沒有不舒服：不讓人浪費
		expect(use('tea')).toBe(false)
	})
})

describe('石灰粉', () => {
	it('只能丟敵人，搆不到不行；全隊打他都更痛，兩回合後掉光', () => {
		const { r, p, use } = fight()
		const foe = r.foes[0]
		Object.assign(p, { x: foe.x + 1, z: foe.z + 2 })
		const before = damageFrom(r, 'a', 'steady', p, foe)
		expect(canUse(r, 'a', 'lime')).toBeNull()
		expect(use('lime', foe.id)).toBe(true)
		expect(p.items.lime).toBe(1)
		expect(damageFrom(r, 'a', 'steady', p, foe)).toBeCloseTo(before * 1.2)
		expect(r.lastAction).toMatchObject({ card: 'item', item: 'lime', foe: foe.id })
		tickStatuses(foe)
		expect(hasStatus(foe, 'dusted')).toBe(true)
		tickStatuses(foe)
		expect(hasStatus(foe, 'dusted')).toBe(false)
		Object.assign(foe, { x: 40, z: 40 })
		expect(use('lime', foe.id)).toBe(false)
	})
})
