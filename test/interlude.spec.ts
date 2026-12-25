import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { COMBO_LOOKS } from '../client/game/comboLooks.js'
import { lookOf } from '../client/game/bosses.js'
import { Interlude, InterludePlayer, risenIn } from '../client/game/interlude.js'
import { interludeOf, INTERLUDES } from '../client/game/interludes.js'
import { RECIPES } from '../client/game/sound.js'
import { curtainOf } from '../src/rules/acts.js'
import { WALLED_UP } from '../src/rules/bosses/timekeeper.js'
import { COMBOS } from '../src/rules/combos.js'

const [, rewound, unwound] = WALLED_UP.acts!
const was = [
	{ id: 'timekeeper', x: 0, z: -3, hp: 20, stage: 0 },
	{ id: 'mason', x: 0, z: -8, hp: 0, stage: 0, absent: true },
]
const UNTIL = 100_000

describe('換幕演出', () => {
	let log: string[], ready: boolean, player: InterludePlayer
	beforeEach(() => {
		log = []
		ready = true
		player = new InterludePlayer({
			ready: () => ready,
			perform: (id: string, clip: string | null) => log.push(`${id}:${clip}`),
			stand: () => {},
			shift: () => log.push('shift'),
			look: () => {},
			sound: () => {},
			quake: () => {},
		})
	})
	const start = (act = rewound, script: Interlude | null = interludeOf('sealed', act.id)) => {
		player.begin(act, script, was, UNTIL)
		return UNTIL - curtainOf(act)
	}

	it('揭開之前還是倒著的舊樣子，沒來過的還是不在；揭開才換成新的', () => {
		const t0 = start()
		const now = { id: 'timekeeper', x: 0, z: 0.2, hp: 99, stage: 1 }
		player.step(t0 + 1000)
		expect(player.mask(now)).toMatchObject({ z: -3, hp: 0, stage: 0 })
		expect(player.mask({ id: 'mason', hp: 340 })).toMatchObject({ absent: true, hp: 0 })
		expect(player.shifted).toBe(false)
		player.step(t0 + 5000)
		expect(player.shifted).toBe(true)
		expect(player.hides('mason')).toBe(false)
		expect(player.hides('timekeeper')).toBe(true)
		player.step(t0 + 10_700)
		expect(player.mask(now)).toBe(now)
	})
	it('致命的那一下還沒演完就先等，不搶戲', () => {
		const t0 = start()
		ready = false
		player.step(t0 + 5000)
		expect(log).toEqual([])
		ready = true
		player.step(t0 + 5000)
		expect(log).toEqual(['timekeeper:feignDown', 'shift', 'mason:burst'])
	})
	it('時間到了，該換的一定全部換完', () => {
		start()
		ready = false
		player.step(UNTIL)
		expect(player.on).toBe(false)
		expect(player.shifted).toBe(true)
		expect(player.before.size).toBe(0)
		expect(log).toEqual(['shift', 'mason:burst', 'timekeeper:wound'])
	})
	it('沒寫劇本的也會換場地、把人叫起來', () => {
		const t0 = start(unwound, null)
		player.step(t0 + curtainOf(unwound) - 1)
		expect(log).toEqual(['shift', 'timekeeper:null'])
	})
	it('上發條：兩尊同時開始、站在手握得到絞柄的位置，並在落幕前演完', () => {
		const cues = INTERLUDES.sealed.rewound.cues as any[]
		const of = (id: string, clip: string) => cues.find((c) => c.id === id && c.clip === clip)
		const [winds, wound] = [of('mason', 'rewind'), of('timekeeper', 'wound')]
		expect(winds.at).toBe(wound.at)
		const spot = (id: string) =>
			cues.filter((c) => c.id === id && c.mark && c.at <= wound.at).at(-1).mark
		const [a, b] = [spot('mason'), spot('timekeeper')]
		// 跟 mason.spec 量手與絞柄距離時用的站位一樣
		expect(a.x - b.x).toBeCloseTo(1.95)
		expect(a.z - b.z).toBeCloseTo(-4.1)
		expect([a.facing, b.facing]).toEqual([0, 0])
		const { length } = (lookOf('timekeeper') as any).transitions.wound
		expect(wound.at + length * 1000).toBeLessThanOrEqual(curtainOf(rewound))
	})
	it('每一份劇本都在落幕前演完，並揭開那一幕換了樣子的每一個敵人', () => {
		for (const [id, scripts] of Object.entries({ sealed: INTERLUDES.sealed })) {
			expect(WALLED_UP.id).toBe(id)
			for (const [name, script] of Object.entries(scripts)) {
				const act = WALLED_UP.acts!.find((a) => a.id === name)!
				expect(script.cues.at(-1)!.at).toBeLessThan(curtainOf(act))
				expect(script.cues.flatMap((c) => c.reveals ?? []).sort()).toEqual(risenIn(act).sort())
				expect(script.cues.filter((c) => c.shifts)).toHaveLength(1)
			}
		}
	})
})

it('每一種連續技都有自己的畫面與聲音', () => {
	expect(Object.keys(COMBO_LOOKS).sort()).toEqual(COMBOS.map((c) => c.id).sort())
	const stage = readFileSync('client/game/stage.js', 'utf8')
	for (const look of Object.values(COMBO_LOOKS)) {
		expect(Object.keys(RECIPES)).toContain(look.sound)
		// 用到的特效，舞台都真的有給
		const used = new Set<string>()
		const fx = new Proxy({}, { get: (_, name: string) => () => used.add(name) })
		look.burst({ x: 0, y: 1, z: 0 }, { x: 0, y: 0, z: 0 }, fx as Parameters<typeof look.burst>[2])
		expect(used.size).toBeGreaterThan(1)
		for (const name of used) expect(stage).toMatch(new RegExp(`^\\t\\t${name}(,|: star,)$`, 'm'))
	}
})
