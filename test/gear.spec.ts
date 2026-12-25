// 裝備：只看定義與走過的演化算數值；演化不能回頭；AI、預覽與結算共用同一份
import { describe, expect, it } from 'vitest'
import {
	hurtShare,
	joinBossRoom,
	newBossRoom,
	startBossMatch,
	chooseBossHero,
	strideOf,
	travelBossRoom,
	wearBossGear,
} from '../src/rules/battle.js'
import { ENCOUNTERS } from '../src/rules/battle.js'
import { STRINGER_FIGHT } from '../src/rules/bosses/stringer.js'
import { equip, evolve, GEAR, type Owned, wearable } from '../src/rules/gear.js'
import { HEROES } from '../src/rules/heroes.js'
import { loadoutOf } from '../src/rules/loadout.js'
import { resistOf } from '../src/rules/resist.js'
import { act, enter, type Client, vault } from '../server/rooms.js'
import { GearPicker } from '../client/game/gearPick.js'

const PALADIN = 3
const own = (...path: string[]): Owned => ({ def: 'gateShield', path })
/** 每件裝備的每一種走法 */
const every = Object.values(GEAR).flatMap((g) =>
	[[], ...(g.stages[0] ?? []).map((b) => [b.id])].map((path) => ({ g, path })),
)

describe('每一件登記的裝備', () => {
	it.each(every)('$g.name $path：有人能穿，加成在合理範圍，不是全面變強', ({ g, path }) => {
		expect(g.heroes.every((id) => HEROES.some((h) => h.id === id))).toBe(true)
		const hero = HEROES.findIndex((h) => h.id === g.heroes[0])
		const bare = loadoutOf({ hero })
		const worn = loadoutOf({ hero, gear: [{ def: g.id, path }] })
		expect(worn.might / bare.might).toBeLessThanOrEqual(1.15)
		expect(worn.taken({ hops: 0, hp: 100, maxHp: 100 })).toBeGreaterThanOrEqual(0.8)
		if (!path.length) return
		// 演化要付代價
		const loses =
			worn.ward < bare.ward ||
			worn.stride < bare.stride ||
			worn.riposte < bare.riposte ||
			worn.might < bare.might
		expect(loses).toBe(true)
	})
})

describe('配件與門閂劍', () => {
	const full = { hops: 0, hp: 100, maxHp: 100 }
	const wear = (def: Owned['def'], hero = 0) => loadoutOf({ hero, gear: [{ def, path: [] }] })
	const swing = (part = {}) => ({ moved: false, flank: false, foe: { statuses: [] }, ...part })
	const ctx = () => {
		const log: string[] = []
		return {
			log,
			heal: (n: number) => void log.push('heal' + n),
			give: (s: string) => void log.push(s),
			ease: (e: string, n: number) => void log.push(e + n),
			rally: (n: number) => void log.push('rally' + n),
		}
	}
	it('四位英雄都有戴得上的配件，配件一次一件', () => {
		for (const h of HEROES)
			expect(
				Object.values(GEAR).filter((g) => g.slot === 'charm' && g.heroes.includes(h.id)).length,
			).toBeGreaterThan(3)
		const one = equip([own()], { def: 'emptyHook', path: [] })
		expect(one).toHaveLength(2)
		expect(equip(one, { def: 'ragDoll', path: [] }).map((o) => o.def)).toEqual([
			'gateShield',
			'ragDoll',
		])
	})
	it('合乎條件才更痛：黑羽要走動、筆頭要側面、門閂劍要盾沒舉著', () => {
		expect(wear('blackQuill').dealt(swing())).toBe(1)
		expect(wear('blackQuill').dealt(swing({ moved: true }))).toBeGreaterThan(1)
		expect(wear('chalkStub').dealt(swing({ flank: true }))).toBeGreaterThan(1)
		expect(wear('gateBar').dealt(swing())).toBe(1)
		const open = { statuses: [{ id: 'opened' as const, left: 1 }] }
		expect(wear('gateBar').dealt(swing({ foe: open }))).toBeGreaterThan(1)
	})
	it('整套格擋：掛鉤回血、發條多一點；輪到自己：鳥籠退一層毒', () => {
		const c = ctx()
		wear('emptyHook').onParried(c)
		wear('windingKey').onParried(c)
		wear('birdCage').onTurn(c)
		expect(c.log).toEqual(['heal8', 'rally1', 'poison1'])
	})
	it('鐵箍越傷越硬，沒有一刀切的門檻', () => {
		const at = (hp: number) => wear('foremanBand').taken({ ...full, hp })
		expect(at(100)).toBe(1)
		expect(at(60)).toBe(1)
		expect(at(30)).toBeLessThan(at(50))
		expect(at(1)).toBeGreaterThan(0.69)
	})
	it('布偶讓救起來的人多撐一會兒', () => {
		expect(wear('ragDoll').mercy).toBeGreaterThan(loadoutOf({ hero: 0 }).mercy)
	})
})

describe('演化', () => {
	it('選了就不能改，也沒有第二段可走', () => {
		const kept = evolve(own(), 'keep')!
		expect(kept.path).toEqual(['keep'])
		expect(evolve(kept, 'break')).toBeNull()
		expect(evolve(own(), 'nope')).toBeNull()
		expect(GEAR.gateShield.traitsOf(['nope', 'keep'])).toEqual(GEAR.gateShield.traits)
	})
	it('兩條路打法不同：守門護得遠、站得穩；破門反擊痛、顧不到人', () => {
		const [bare, keep, brk] = [[], [own('keep')], [own('break')]].map((gear) =>
			loadoutOf({ hero: PALADIN, gear }),
		)
		expect(keep.ward).toBeGreaterThan(bare.ward)
		expect(brk.ward).toBeLessThan(bare.ward)
		expect(brk.riposte).toBeGreaterThan(bare.riposte)
		expect(resistOf(keep.resists, 'wind')).toBeGreaterThan(resistOf(bare.resists, 'wind'))
	})
})

describe('穿在身上', () => {
	const lobby = () => {
		const r = newBossRoom('hall')
		joinBossRoom(r, { uid: 'a', name: 'a' })
		chooseBossHero(r, 'a', PALADIN)
		return r
	}
	it('拿不動的穿不上；換角色就拿下來；開打之後不能換', () => {
		const r = lobby()
		expect(wearBossGear(r, 'a', own('keep'))).toBe(true)
		chooseBossHero(r, 'a', 0)
		expect(r.players.a.gear).toBeUndefined()
		expect(wearBossGear(r, 'a', own())).toBe(false)
		chooseBossHero(r, 'a', PALADIN)
		wearBossGear(r, 'a', own('keep'))
		startBossMatch(r, { uid: 'a', name: 'a' }, 0)
		expect(r.players.a.gear).toEqual([own('keep')])
		expect(strideOf(r.players.a)).toBeCloseTo(1.75)
		expect(wearBossGear(r, 'a', null)).toBe(false)
	})
	it('盾立穩了才擋：走過就沒有', () => {
		const r = lobby()
		wearBossGear(r, 'a', own())
		expect(hurtShare(r.players.a)).toBeCloseTo(0.9)
		r.players.a.hops = 1
		expect(hurtShare(r.players.a)).toBe(1)
	})
	it('同一欄位只有一件', () => {
		expect(equip([own()], own('keep'))).toEqual([own('keep')])
	})
})

describe('收藏', () => {
	it('每一場的戰利品都登記過', () => {
		for (const e of Object.values(ENCOUNTERS))
			for (const id of e.loot ?? []) expect(GEAR[id]).toBeTruthy()
	})
	it('打贏才拿得到，再贏一次不會重複給；別人不能穿他沒有的', () => {
		const me: Client = { uid: 'gear-me', name: 'me', send() {} }
		const room = enter('gear-room', me, 'hall')!
		act(room, me, 'join', {})
		act(room, me, 'hero', { hero: PALADIN })
		expect(act(room, me, 'wear', { gear: 'gateShield' }).ok).toBe(false)
		for (let i = 0; i < 2; i++) {
			Object.assign(room.boss, { status: 'finished', winner: 'village' })
			act(room, me, 'reset', {})
			Object.assign(room.boss, { status: 'finished', winner: 'village' })
			act(room, me, 'hero', { hero: PALADIN })
		}
		expect(vault.all(me.uid).map((o) => o.def)).toEqual(ENCOUNTERS.hall.loot)
		expect(act(room, me, 'wear', { gear: 'gateShield' }).ok).toBe(true)
		expect(act(room, me, 'evolve', { gear: 'gateShield', branch: 'break' }).ok).toBe(true)
		expect(act(room, me, 'evolve', { gear: 'gateShield', branch: 'keep' }).ok).toBe(false)
		expect(room.boss.players[me.uid].gear).toEqual([own('break')])
	})
})

describe('三把新武器與橫閂大劍演化', () => {
	const swing = (part = {}) => ({ moved: false, flank: false, foe: { statuses: [] }, ...part })
	const wear = (def: Owned['def'], hero: number, path: string[] = []) =>
		loadoutOf({ hero, gear: [{ def, path }] })

	it('封門鎚隨招式份量連續加重；頂門更護隊友、楔縫抓破綻', () => {
		const maul = wear('sealMaul', 3)
		expect(maul.dealt(swing({ weight: 0.2 }))).toBeLessThan(maul.dealt(swing({ weight: 0.6 })))
		expect(maul.dealt(swing({ weight: 0.6 }))).toBeLessThan(maul.dealt(swing({ weight: 1.0 })))
		const brace = wear('sealMaul', 3, ['brace'])
		const wedge = wear('sealMaul', 3, ['wedge'])
		expect(brace.ward).toBeGreaterThan(maul.ward)
		expect(wedge.ward).toBeLessThan(maul.ward)
		const open = { statuses: [{ id: 'opened' as const, left: 1 }] }
		expect(wedge.dealt(swing({ weight: 1, foe: open }))).toBeGreaterThan(
			wedge.dealt(swing({ weight: 1 })),
		)
		expect(evolve({ def: 'sealMaul', path: ['brace'] }, 'wedge')).toBeNull()
	})

	it('絞繩弓隨走動距離與風力連續加傷；絞緊吃走位、順風吃風勢', () => {
		const bow = wear('cordBow', 2)
		expect(bow.dealt(swing({ walked: 0, wind: 0 }))).toBeLessThan(
			bow.dealt(swing({ walked: 2, wind: 0 })),
		)
		expect(bow.dealt(swing({ walked: 0, wind: 0 }))).toBeLessThan(
			bow.dealt(swing({ walked: 0, wind: 2 })),
		)
		const taut = wear('cordBow', 2, ['taut'])
		const gust = wear('cordBow', 2, ['gust'])
		expect(taut.stride).toBeLessThan(bow.stride)
		expect(taut.dealt(swing({ walked: 4 }))).toBeGreaterThan(taut.dealt(swing({ walked: 0 })))
		expect(resistOf(gust.resists, 'wind')).toBeGreaterThan(resistOf(bow.resists, 'wind'))
		expect(gust.dealt(swing({ wind: 3 }))).toBeGreaterThan(gust.dealt(swing({ wind: 0 })))
	})

	it('守弦槍隔得越遠越重，貼身比原本的弓還輕', () => {
		const gun = wear('stringGun', 2)
		const bare = loadoutOf({ hero: 2 })
		const at = (gap: number) => gun.might * gun.dealt(swing({ gap }))
		expect(at(0.5)).toBeLessThan(bare.might)
		expect(at(2)).toBeLessThan(at(5))
		expect(at(5)).toBeLessThan(at(8))
		expect(at(8) / bare.might).toBeLessThanOrEqual(1.15)
		expect(gun.stride).toBeLessThan(bare.stride)
		expect(STRINGER_FIGHT.loot).toContain('stringGun')
	})

	it('黃銅武器只在黃銅的樓層用得了：回到石頭地城就收起來，其他裝備照舊', () => {
		expect(wearable('archer', 'stringGun')).toBeNull()
		expect(wearable('archer', 'stringGun', 'brass')).toBeTruthy()
		expect(wearable('archer', 'cordBow', 'brass')).toBeTruthy()
		ENCOUNTERS.well = STRINGER_FIGHT
		const room = newBossRoom('well')
		joinBossRoom(room, { uid: 'a', name: 'a' })
		chooseBossHero(room, 'a', 2)
		for (const def of ['stringGun', 'blackQuill'] as const)
			expect(wearBossGear(room, 'a', { def, path: [] })).toBe(true)
		travelBossRoom(room, 'hall')
		expect(room.players.a.gear?.map((o) => o.def)).toEqual(['blackQuill'])
		expect(wearBossGear(room, 'a', { def: 'stringGun', path: [] })).toBe(false)
		delete ENCOUNTERS.well
	})

	it('提燈杖隨敵人沾上的元素層數連續加傷；殘灰與提鉤打法不同', () => {
		const staff = wear('lanternStaff', 1)
		const one = { statuses: [{ id: 'oiled' as const, left: 2 }] }
		const two = {
			statuses: [
				{ id: 'oiled' as const, left: 2 },
				{ id: 'burning' as const, left: 2 },
			],
		}
		expect(staff.dealt(swing())).toBeLessThan(staff.dealt(swing({ foe: one })))
		expect(staff.dealt(swing({ foe: one }))).toBeLessThan(staff.dealt(swing({ foe: two })))
		const ash = wear('lanternStaff', 1, ['ash'])
		const hook = wear('lanternStaff', 1, ['hook'])
		expect(resistOf(ash.resists, 'fire')).toBeGreaterThan(resistOf(staff.resists, 'fire'))
		expect(hook.stride).toBeGreaterThan(staff.stride)
		expect(resistOf(hook.resists, 'wind')).toBeLessThan(resistOf(staff.resists, 'wind'))
	})

	it('橫閂大劍補上一段不可逆演化（撬縫／鐵閂）且與掉落關卡對應', () => {
		const base = wear('gateBar', 0)
		const pry = wear('gateBar', 0, ['pry'])
		const bolt = wear('gateBar', 0, ['bolt'])
		expect(pry.stride).toBeLessThan(base.stride)
		expect(pry.dealt(swing({ flank: true }))).toBeGreaterThan(pry.dealt(swing({ flank: false })))
		expect(bolt.riposte).toBeGreaterThan(base.riposte)
		expect(evolve({ def: 'gateBar', path: ['pry'] }, 'bolt')).toBeNull()
		expect(ENCOUNTERS.quarters.loot).toContain('sealMaul')
		expect(ENCOUNTERS.shaft.loot).toContain('cordBow')
		expect(ENCOUNTERS.cradle.loot).toContain('lanternStaff')
	})
})

describe('大廳的裝備欄', () => {
	const button = (dataset: Record<string, string>): any => ({ dataset })
	it('只列這位英雄拿得動的；沒有就不出現', () => {
		const pick = new GearPicker()
		expect(pick.html('knight', [own()])).toBe('')
		expect(pick.html('paladin', [])).toBe('')
		const html = pick.html('paladin', [own()], [own()])
		expect(html).toContain('aria-pressed="true"')
		expect(html).toContain('gateShield/keep')
		// 走過一條路之後，不再有別條可選
		expect(pick.html('paladin', [own('keep')])).not.toContain('data-evolve')
	})
	it('按一下穿上，再按一下拿下來', () => {
		const pick = new GearPicker()
		expect(pick.press(button({ gear: 'gateShield' }), [])).toEqual(['wear', { gear: 'gateShield' }])
		expect(pick.press(button({ gear: 'gateShield' }), [own()])).toEqual(['wear', { gear: null }])
	})
	it('演化要按兩下；中間按了別的就重來', () => {
		const pick = new GearPicker(),
			keep = button({ evolve: 'gateShield/keep' }),
			smash = button({ evolve: 'gateShield/break' })
		expect(pick.press(keep)).toBeNull()
		expect(pick.press(smash)).toBeNull()
		expect(pick.press(keep)).toBeNull()
		expect(pick.press(keep)).toEqual(['evolve', { gear: 'gateShield', branch: 'keep' }])
	})
	it('收藏只送給本人', () => {
		const got: Record<string, any> = {},
			me = (uid: string): Client => ({ uid, name: uid, send: (m) => (got[uid] = JSON.parse(m)) })
		vault.grant('own-a', ['gateShield'])
		const [a, b] = [me('own-a'), me('own-b')],
			room = enter('own-test', a, 'hall')!
		enter('own-test', b)
		act(room, a, 'join', {})
		expect(got['own-a'].own).toEqual([own()])
		expect(got['own-b'].own).toEqual([])
	})
})
