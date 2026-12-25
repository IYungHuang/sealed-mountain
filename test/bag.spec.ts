// 自己帶來的道具：加在關卡發的上面，先用掉發的；開打後不能再塞
import { expect, it } from 'vitest'
import {
	carryBossBag,
	joinBossRoom,
	newBossRoom,
	startBossMatch,
	submitBossBeat,
} from '../src/rules/battle.js'

it('先用掉關卡發的，用完才動到自己的', () => {
	const r = newBossRoom('hall')
	joinBossRoom(r, { uid: 'a', name: 'a' })
	expect(carryBossBag(r, 'a', { salve: 1, moss: 1 })).toBe(true)
	startBossMatch(r, { uid: 'a', name: 'a' }, 0)
	const p = r.players.a
	expect(p.items).toMatchObject({ salve: 2, moss: 1 })
	expect(carryBossBag(r, 'a', { salve: 9 })).toBe(false)
	const use = (item: string) => {
		p.hp = 10
		p.ap = 3
		expect(submitBossBeat(r, 'a', { kind: 'item', item }, 0).accepted).toBe(true)
	}
	use('salve')
	expect(p.bag).toEqual({ salve: 1, moss: 1 })
	use('salve')
	expect(p.bag).toEqual({ salve: 0, moss: 1 })
})
