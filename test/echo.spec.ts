// 分身與魔力抗性：分身不出手、不算輸贏、蓄力照本尊；魔力抗性只減輕靠魔力的出招
import { describe, expect, it } from 'vitest'
import {
	bossTick,
	chargeOf,
	damageFrom,
	joinBossRoom,
	kindOf,
	leadFoe,
	newBossRoom,
	startBossMatch,
	submitBossBeat,
	trueSelf,
} from '../src/rules/battle.js'
import { DEFEAT_ALL } from '../src/rules/goals.js'
import type { Resists } from '../src/rules/resist.js'

function playing(hero = 0) {
	const r = newBossRoom('quarters')
	joinBossRoom(r, { uid: 'a', name: 'a' })
	r.players.a.hero = hero
	startBossMatch(r, { uid: 'a', name: 'a' }, 0)
	return r
}

describe('分身', () => {
	it('只有本尊出手，分身不佔回合', () => {
		const room = playing()
		const real = leadFoe(room)
		for (const f of room.foes) if (f !== real) f.echo = real.id
		real.holding = false
		const struck = new Set<string>()
		submitBossBeat(room, 'a', { kind: 'end' }, 0)
		for (let now = 0; now < 60_000 && room.turnNo === 1; now += 500) {
			if (room.strike) struck.add(room.strike.foe)
			bossTick(room, now)
		}
		expect([...struck]).toEqual([real.id])
		expect(room.turnNo).toBe(2)
	})
	it('蓄力顯示本尊的進度，不露餡', () => {
		const room = playing()
		const real = leadFoe(room),
			fake = room.foes[1]
		fake.echo = real.id
		real.holding = false
		expect(trueSelf(room, fake)).toBe(real)
		expect(trueSelf(room, real)).toBe(real)
		real.charge = real.patience! / 2
		expect(chargeOf(room, real, room.clockAt)).toBeCloseTo(0.5)
		expect(chargeOf(room, fake, room.clockAt)).toBe(chargeOf(room, real, room.clockAt))
	})
	it('分身還在也算打贏', () => {
		const { foes } = playing()
		for (const f of foes.slice(1)) f.echo = foes[0].id
		expect(DEFEAT_ALL.met(foes)).toBe(false)
		foes[0].hp = 0
		expect(DEFEAT_ALL.met(foes)).toBe(true)
	})
})

describe('魔力抗性', () => {
	const dealt = (hero: number, resists: Resists) => {
		const room = playing(hero),
			foe = leadFoe(room),
			def = kindOf(room, foe) as { resists?: Resists },
			was = def.resists
		Object.assign(room.players.a, { x: foe.x, z: foe.z + 2 })
		try {
			def.resists = resists
			return damageFrom(room, 'a', 'steady', room.players.a, foe)
		} finally {
			def.resists = was
		}
	}
	it('法師的出招照比例減輕或加重', () => {
		const plain = dealt(1, {})
		expect(plain).toBeGreaterThan(0)
		expect(dealt(1, { magic: 0.4 })).toBeCloseTo(plain * 0.6)
		expect(dealt(1, { magic: -0.2 })).toBeCloseTo(plain * 1.2)
	})
	it('刀劍與弓箭不受影響', () => {
		for (const hero of [0, 2, 3]) expect(dealt(hero, { magic: 0.5 })).toBeCloseTo(dealt(hero, {}))
	})
})
