import { readFileSync } from 'node:fs'
import { describe, expect, it, vi } from 'vitest'
import { BossCine } from '../client/game/core.js'
import { judgeDefense, tempoHits } from '../src/rules/battle.js'
import { BOT_SHOW_MS } from '../src/rules/battleBot.js'
import { HERLAN } from '../src/rules/bosses/herlan.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const Cine: any = BossCine
const CLIENT_JS = readFileSync(new URL('../client/game/client.js', import.meta.url), 'utf8')
const { T } = Cine
/** 騎士三連斬最後一刀距第一刀的時間 */
const KNIGHT_TAIL = Cine.beatsOf({ hero: 0, card: 'steady' }).at(-1)
const HOME = { x: -1.15, z: 1.6 }
const act = (uid: string, qte = 'good', card = 'steady') => ({ seq: 1, uid, roll: { card, qte } })

function director() {
	const hooks = {
		onImpact: vi.fn(),
		onCounterHit: vi.fn(),
		onCounterStart: vi.fn(),
		onIdle: vi.fn(),
	}
	const d = Cine.createDirector(hooks)
	d.enabled = true
	const run = (ms: number) => {
		for (let i = 0; i < ms; i += 10) d.step(10)
	}
	return { d, hooks, run }
}

describe('boss cinematics core', () => {
	it('clock: hit-stop pauses both clocks, slow-mo only scales visuals', () => {
		const c = Cine.createClock()
		c.freeze(75)
		c.step(100)
		expect([c.dir, c.vis]).toEqual([25, 25])
		c.slow(0.25, 100)
		c.step(200)
		expect([c.dir, c.vis]).toEqual([225, 150])
	})

	it('merges the server result into the running own attack instead of replaying it', () => {
		const { d, hooks, run } = director()
		d.beginOwn(0, 'steady')
		d.syncOwn(760)
		d.impactOwn('perfect')
		d.action(act('me', 'perfect'), 0, true)
		expect(d.perfs()).toHaveLength(1)
		expect(hooks.onImpact).toHaveBeenCalledTimes(1)
		run(T.PERFECT_FREEZE + T.POST + KNIGHT_TAIL)
		expect(d.busy()).toBe(false)
	})

	it('plays one effect per beat, and keeps running until the last beat is graded', () => {
		const { d, hooks, run } = director()
		const onBeat = vi.fn()
		Object.assign(hooks, { onBeat })
		d.beginOwn(0, 'steady')
		d.syncOwn(760)
		d.impactOwn('perfect', true)
		run(400)
		expect(d.own().t).toBe(760) // 時間只跟真實時鐘走
		d.syncOwn(1012)
		run(10)
		expect(onBeat.mock.calls.map((c) => c[1])).toEqual([1])
		d.syncOwn(1262)
		d.finishOwn('perfect')
		run(T.PERFECT_FREEZE + 20)
		expect(onBeat.mock.calls.map((c) => c[1])).toEqual([1, 2])
		expect(d.settled()).toBe(false)
	})

	it('never replays an own attack whose confirmation comes late', () => {
		const { d, hooks, run } = director()
		d.beginOwn(0, 'steady')
		d.syncOwn(760)
		d.impactOwn('good')
		run(T.POST + KNIGHT_TAIL + 1500)
		d.action(act('me'), 0, true)
		expect(hooks.onImpact).toHaveBeenCalledTimes(1)
		run(20)
		expect(d.busy()).toBe(false)
	})

	it('server auto-play during own QTE resolves the same performance', () => {
		const { d, hooks } = director()
		d.beginOwn(0, 'steady')
		d.syncOwn(300)
		d.action(act('me'), 0, true)
		expect(d.perfs()).toHaveLength(1)
		expect(hooks.onImpact).toHaveBeenCalledTimes(1)
	})

	it('teammate attack never takes the camera or freezes time during own QTE', () => {
		const { d, run } = director()
		d.beginOwn(0, 'steady')
		d.action(act('mate', 'perfect'), 1, false)
		expect(d.perfs().map((p: { cam: boolean }) => p.cam)).toEqual([true, false])
		run(T.REMOTE_WINDUP)
		expect(d.clock.frozen()).toBe(false)
	})

	it('own attack takes the camera back from a teammate performance', () => {
		const { d } = director()
		d.action(act('mate'), 1, false)
		expect(d.perfs()[0].cam).toBe(true)
		d.beginOwn(0, 'steady')
		expect(d.perfs().map((p: { cam: boolean }) => p.cam)).toEqual([false, true])
	})

	it('defence gate waits for the attack, and is capped', () => {
		const { d, hooks, run } = director()
		d.action(act('mate', 'good', 'power'), 1, false)
		d.armGate('t1', 0)
		expect(d.pollGate(100)).toBe(false)
		d.armGate('t1', 2000)
		expect(d.pollGate(T.DEFENSE_CAP - 1)).toBe(false)
		expect(d.pollGate(T.DEFENSE_CAP)).toBe(true)
		expect(d.busy()).toBe(false)
		expect(hooks.onImpact).toHaveBeenCalledTimes(1)
		// 還有人在走位也要等，一樣有上限
		d.armGate('walk', 0)
		expect(d.pollGate(T.DEFENSE_CAP - 1, true)).toBe(false)
		expect(d.pollGate(T.DEFENSE_CAP, true)).toBe(true)
		d.action(act('mate', 'good', 'power'), 1, false)
		d.armGate('t2', 0)
		run(T.REMOTE_WINDUP + T.POST + 20)
		expect(d.pollGate(1600)).toBe(true)
		expect(d.pollGate(1700)).toBe(false)
	})

	it('delayed defence always fits inside the server timeout', () => {
		for (const p of HERLAN.moves) {
			expect(T.DEFENSE_CAP + p.hitOffsetsMs.at(-1)! + 420).toBeLessThan(10000 - 1500)
		}
	})

	it('counter plays once, then releases queued teammate attacks', () => {
		const { d, hooks, run } = director()
		d.startCounter()
		d.action(act('mate'), 1, false)
		expect(d.pendingImpact()).toBe(true)
		run(T.COUNTER_END + T.COUNTER_FREEZE)
		expect(hooks.onCounterHit).toHaveBeenCalledTimes(1)
		expect(d.counter()).toBeNull()
		expect(d.perfs()).toHaveLength(1)
	})

	it('counter lands every blow of the hero once, in order', () => {
		const log: string[] = []
		const d = Cine.createDirector({
			counterBeats: () => [0, 140],
			onCounterHit: () => log.push('hit'),
			onCounterBeat: (i: number) => log.push('beat ' + i),
		})
		d.enabled = true
		d.startCounter()
		for (let i = 0; i < 400; i++) d.step(16)
		expect(log).toEqual(['hit', 'beat 1'])
		expect(d.counter()).toBeNull()
	})

	it('boss only collapses after the killing blow has landed', () => {
		const { d, run } = director()
		d.action(act('mate'), 1, false)
		expect(d.settled()).toBe(false)
		run(T.REMOTE_WINDUP + 430)
		expect(d.settled()).toBe(false) // 法師還有兩顆光點沒落地
		run(260)
		expect(d.settled()).toBe(true)
		d.startCounter()
		run(T.COUNTER_IMPACT)
		expect(d.settled()).toBe(false)
		run(T.COUNTER_FREEZE + 460)
		expect(d.settled()).toBe(true)
	})

	it('disabled director (2D fallback) applies results immediately', () => {
		const { d, hooks } = director()
		d.enabled = false
		d.action(act('mate'), 1, false)
		d.startCounter()
		expect(hooks.onImpact).toHaveBeenCalledTimes(1)
		expect(hooks.onCounterHit).toHaveBeenCalledTimes(1)
		d.armGate('t', 0)
		expect(d.pollGate(0)).toBe(true)
	})

	it('boss strike reaches its contact frame exactly at every judgement time', () => {
		for (const p of HERLAN.moves) {
			const none = p.hitOffsetsMs.map(() => null)
			p.hitOffsetsMs.forEach((at, i) => {
				const pose = Cine.bossPose(at, p.hitOffsetsMs, none, none)
				expect(pose.hit).toBe(i)
				expect(pose.clip).toBe('Strike')
				expect(pose.clipT).toBeCloseTo(0.267, 3)
				expect(Cine.waveAt(0, null).k).toBeCloseTo(1, 5)
			})
		}
	})

	it('early parry snaps the strike to contact; dodge lets the wave pass through', () => {
		const pose = Cine.bossPose(850, [950], ['parry'], [100])
		expect(pose.clipT).toBeCloseTo(0.267, 3)
		expect(Cine.waveAt(50, 'parry')).toBeNull()
		expect(Cine.waveAt(-100, 'dodge').k).toBeGreaterThan(1)
	})

	it('hero path is continuous and ends back in formation', () => {
		for (const [hero, card] of [
			[0, 'steady'],
			[1, 'steady'],
			[0, 'rally'],
		] as const) {
			const p = {
				own: true,
				style: Cine.styleFor(hero, card),
				t: 0,
				impactT: null as number | null,
			}
			let prev = Cine.heroPose(p, HOME).pos
			expect(prev.z).toBeCloseTo(HOME.z, 5)
			for (let t = 0; t <= T.QTE_TARGET + T.POST; t += 5) {
				p.t = t
				if (t === T.QTE_TARGET) p.impactT = t
				const { pos } = Cine.heroPose(p, HOME)
				expect(Math.hypot(pos.x - prev.x, pos.y - prev.y, pos.z - prev.z)).toBeLessThan(0.2)
				expect(pos.z).toBeGreaterThan(-5)
				prev = pos
			}
			expect(prev.x).toBeCloseTo(HOME.x, 3)
			expect(prev.z).toBeCloseTo(HOME.z, 3)
		}
	})
})

describe('boss terrain client contract', () => {
	it('client judgement matches the server on random input, including partial time', () => {
		let seed = 7
		const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
		for (let n = 0; n < 3000; n++) {
			const hits = [700 + rnd() * 400]
			for (let i = Math.floor(rnd() * 3); i > 0; i--) hits.push(hits.at(-1)! + 380 + rnd() * 900)
			const inputs: { at: number; mode: 'parry' | 'dodge' }[] = []
			for (let at = rnd() * 900; at < 4000; at += 40 + rnd() * 900)
				inputs.push({ at, mode: rnd() < 0.6 ? 'parry' : 'dodge' })
			const bonus = rnd() < 0.3 ? 45 : 0
			const until = rnd() < 0.5 ? Infinity : rnd() * 4000
			expect(Cine.judge(hits, inputs, bonus, until)).toEqual(
				judgeDefense(hits, inputs, bonus, until),
			)
		}
	})

	it('re-evaluating every frame never changes a hit that was already settled', () => {
		const hits = [750, 1130, 1510]
		const all = [700, 1000, 1200, 1530].map((at) => ({ at, mode: 'parry' as const }))
		const seen: (string | null)[] = [null, null, null]
		for (let t = 0; t < 2200; t += 16) {
			const r = Cine.judge(
				hits,
				all.filter((i) => i.at <= t),
				0,
				t,
			).results
			r.forEach((x: string | null, i: number) => {
				if (seen[i]) expect(x).toBe(seen[i])
				seen[i] = x
			})
		}
		expect(seen).toEqual(judgeDefense(hits, all).results)
	})

	it('shows the contact frame of every strike in every tempo', () => {
		for (const pat of HERLAN.moves)
			for (const tempo of ['quick', 'even', 'late'] as const) {
				const hits = tempoHits(pat.hitOffsetsMs, tempo)
				const none = hits.map(() => null)
				hits.forEach((h, i) => {
					for (const after of [0, 60]) {
						const pose = Cine.bossPose(h + after, hits, none, none)
						expect(pose).toMatchObject({ hit: i, clip: 'Strike' })
					}
				})
			}
	})

	it('a feint raises the arm but never swings or throws a wave', () => {
		const hits = tempoHits(HERLAN.moves.find((m) => m.id === 'slam')!.hitOffsetsMs, 'late')
		const feintAt = Math.round((hits[0] + hits[1]) / 2) - 60
		const pose = Cine.bossPose(feintAt - 40, hits, ['parry', null], [0, null], feintAt)
		expect(pose.clip).toBe('Windup')
		expect(Cine.waveAt(hits[1] - feintAt, null)).toBeNull()
	})

	it('the raw boss room is never sent to clients', () => {
		const rooms = readFileSync(new URL('../server/rooms.ts', import.meta.url), 'utf8')
		expect(rooms).toContain('publicBossView(room.boss)')
		expect(rooms).not.toMatch(/tugBoss: room\.boss\b/)
	})
})

describe('attack input patterns', () => {
	const [knight, mage, archer, paladin] = [0, 1, 2, 3].map((k) => Cine.patternOf(k, 'steady'))
	const taps = (pat: object, at: number[]) => Cine.judgeTaps(pat, at)

	it('the stage looks patterns up per move, never per hero only', () => {
		// PATTERNS[角色] 是一張招式表，直接拿來用會讓法師普攻每格都報錯
		expect(CLIENT_JS).not.toMatch(/BossCine\.PATTERNS\[/)
	})

	it('pushing a pillar and rescuing keep the single tap', () => {
		for (const hero of [0, 1, 2, 3])
			for (const card of ['topple', 'rescue'])
				expect(Cine.patternOf(hero, card)).toMatchObject({ type: 'tap', beats: [760] })
		const push = Cine.patternOf(1, 'topple')
		expect(taps(push, [760 + 115])).toEqual(['perfect'])
		expect(taps(push, [760 - 230])).toEqual(['good'])
		expect(taps(push, [300])).toEqual(['miss'])
	})

	it('all four heroes play their five moves with five different gestures', () => {
		for (const hero of [0, 1, 2, 3]) {
			const gestures = ['steady', 'power', 'smash', 'guard', 'rally'].map((c) => {
				const p = Cine.patternOf(hero, c)
				return p.type + (p.beats?.length ?? '')
			})
			expect(new Set(gestures).size, String(hero)).toBe(5)
			for (const card of ['power', 'smash', 'guard', 'rally']) {
				const p = Cine.patternOf(hero, card)
				// 準確的按法一定拿得到完美，判定結束要在最後一拍的容錯之後
				if (p.type === 'tap') {
					expect(Cine.totalGrade(taps(p, p.beats)), hero + card).toBe('perfect')
					expect(p.end).toBeGreaterThanOrEqual(p.beats.at(-1) + p.good)
				} else {
					const held = p.type === 'draw' ? p.full : p.steps[2] + 50
					expect(Cine.judgeHold(p, held), hero + card).toBe('perfect')
					expect(p.end).toBeGreaterThan(p.type === 'draw' ? p.full + p.good : p.over)
				}
			}
		}
	})

	it('every knight move is played with a different gesture', () => {
		const pats = ['steady', 'power', 'smash', 'guard', 'rally'].map((c) => Cine.patternOf(0, c))
		const gesture = (p: { type: string; beats?: number[] }) => p.type + (p.beats?.length ?? '')
		expect(new Set(pats.map(gesture)).size).toBe(5)
		const [, power, smash, guard, rally] = pats
		expect([300, 560, 720, 800, 1000].map((t) => Cine.judgeHold(power, t))).toEqual([
			'miss',
			'good',
			'perfect',
			'perfect',
			'miss',
		])
		expect(taps(smash, [770, 1230])).toEqual(['perfect', 'perfect'])
		expect(taps(smash, [770])).toEqual(['perfect', null])
		// 效果不看按得準不準，判定要比攻擊寬
		expect(guard.perfect).toBeGreaterThan(Cine.patternOf(0, 'topple').perfect)
		expect([300, 450, 700, 1450].map((t) => Cine.judgeHold(rally, t))).toEqual([
			'miss',
			'good',
			'perfect',
			'perfect',
		])
	})

	it('nobody slides while a pose is held, and everyone returns to formation', () => {
		// 定格結束的動作時間（秒），與 scripts/knight_moves.py、party_moves.py 一致
		for (const [hero, card, holdEnd] of [
			[0, 'guard', 1.2],
			[0, 'rally', 1.0],
			[1, 'power', 0.9],
			[1, 'smash', 1.4],
			[1, 'guard', 1.12],
			[1, 'rally', 1.36],
			[2, 'power', 1.0],
			[2, 'smash', 1.45],
			[2, 'guard', 1.14],
			[2, 'rally', 1.36],
			[3, 'guard', 1.15],
			[3, 'rally', 1.46],
		] as const) {
			const m = Cine.moveOf(hero, card)
			const style = Cine.styleFor(hero, card)
			const last = Cine.lastBeat({ hero, card })
			const at = (q: number) =>
				Cine.heroPose({ hero, own: true, card, style, t: 760 + q, impactT: 760, loose: 640 }, HOME)
					.pos
			const spot = { z: HOME.z - (style === 'support' ? 1 : 0.55) }
			for (let q = 80; q <= (holdEnd - m.contact) * 1000; q += 20)
				expect(at(q).z, [hero, card, q].join(' ')).toBeCloseTo(spot.z, 5)
			expect(at(last + T.POST).z).toBeCloseTo(HOME.z, 5)
		}
	})

	it('a held move waits at the raised pose until it is released', () => {
		for (const card of ['power', 'rally']) {
			const m = Cine.moveOf(0, card)
			const p = {
				hero: 0,
				own: true,
				card,
				style: Cine.styleFor(0, card),
				impactT: null,
				loose: null as number | null,
				t: 1100,
			}
			expect(Cine.heroPose(p, HOME).clipT).toBeCloseTo(m.raise, 3)
			p.loose = 1100
			p.t = 1100 + Cine.patternOf(0, card).loose
			expect(Cine.heroPose(p, HOME).clipT).toBeCloseTo(m.contact - 0.015, 3)
		}
	})

	it('grades every press against its nearest beat, once', () => {
		expect(taps(knight, [770, 1000, 1300])).toEqual(['perfect', 'perfect', 'perfect'])
		expect(taps(knight, [660, 760, 1010])).toEqual(['good', 'perfect', null])
		// 亂按的第一下離拍子太遠，不佔掉那一拍
		expect(taps(knight, [200, 760])).toEqual(['perfect', null, null])
		expect(taps(paladin, [780, 1240])).toEqual(['perfect', 'perfect'])
	})

	it('combines beats into the one grade the server takes', () => {
		expect(Cine.totalGrade(['perfect', 'perfect', 'good'])).toBe('perfect')
		expect(Cine.totalGrade(['perfect', 'good', 'good'])).toBe('good')
		expect(Cine.totalGrade(['good', 'miss', 'miss'])).toBe('miss')
		expect(Cine.totalGrade(['perfect', 'good'])).toBe('good')
	})

	it('mage holds until three motes are lit; archer must let go at full draw', () => {
		expect([300, 600, 800, 1200, 1500].map((t) => Cine.judgeHold(mage, t))).toEqual([
			'miss',
			'good',
			'perfect',
			'perfect',
			'good',
		])
		expect([500, 660, 820, 890, 1000, 1150].map((t) => Cine.judgeHold(archer, t))).toEqual([
			'miss',
			'good',
			'perfect',
			'perfect',
			'good',
			'miss',
		])
	})

	it('mage motes count down smoothly from release to impact, own and remote', () => {
		const own = { hero: 1, own: true, card: 'steady', impactT: null, t: 900 }
		expect(Cine.moteLeft({ ...own, loose: null }, 0)).toBe(Infinity)
		const beats = Cine.beatsOf(own)
		for (const i of [0, 1, 2]) {
			expect(Cine.moteLeft({ ...own, loose: 900 }, i)).toBe(mage.loose + beats[i])
			expect(Cine.moteLeft({ ...own, loose: 900, t: 900 + mage.loose }, i)).toBe(beats[i])
			expect(Cine.moteLeft({ ...own, own: false, t: 100 }, i)).toBe(
				T.REMOTE_WINDUP - 100 + beats[i],
			)
			expect(Cine.moteLeft({ ...own, impactT: 1020, t: 1020 + beats[i] }, i)).toBe(0)
		}
	})

	it('beats on screen line up with the blows of the clip and the last press', () => {
		for (const [kind, card] of [
			[0, 'steady'],
			[0, 'smash'],
			[1, 'smash'],
			[1, 'rally'],
			[2, 'smash'],
			[2, 'rally'],
			[3, 'steady'],
			[3, 'rally'],
		] as const) {
			const pat = Cine.patternOf(kind, card)
			const beats = Cine.beatsOf({ hero: kind, card })
			expect(pat.beats.map((b: number) => b - pat.beats[0])).toEqual(beats)
			const m = Cine.moveOf(kind, card)
			expect(m.contact * 1000 + beats.at(-1)).toBeLessThan(m.end * 1000 - 300)
		}
	})
})

describe('hero move table', () => {
	function gltfOf(file: string) {
		const buf = readFileSync(new URL('../assets/models/' + file, import.meta.url))
		const gltf = JSON.parse(buf.subarray(20, 20 + buf.readUInt32LE(12)).toString('utf8'))
		return { gltf, node: (i: number): string => gltf.nodes[i].name }
	}
	/** GLB 內每個動作的名稱與長度（秒） */
	function clipsOf(file: string): Record<string, number> {
		const { gltf } = gltfOf(file)
		return Object.fromEntries(
			gltf.animations.map((a: { name: string; samplers: { input: number }[] }) => [
				a.name,
				Math.max(...a.samplers.map((x) => gltf.accessors[x.input].max[0])),
			]),
		)
	}
	const FILES = ['hero_knight.glb', 'hero_mage.glb', 'hero_archer.glb', 'hero_paladin.glb']
	const ACTS = ['steady', 'power', 'smash', 'guard', 'rally', 'topple', 'rescue', 'counter']

	it.each(FILES.map((f, i) => [f, i] as const))(
		'%s has every move and its key times fit',
		(file, hero) => {
			const clips = clipsOf(file)
			for (const act of ACTS) {
				const m = Cine.moveOf(hero, act)
				expect(clips[m.clip], m.clip).toBeGreaterThanOrEqual(m.end - 0.05)
				expect(m.raise).toBeLessThan(m.contact)
				expect(m.contact).toBeLessThan(m.end)
			}
			const { stance, parry } = Cine.MOVES[hero]
			for (const n of [...Object.values(stance), ...parry, 'Down', 'Hit', 'Dodge', 'Idle'])
				expect(clips, String(n)).toHaveProperty(String(n))
		},
	)

	it('the archer hides the nocked arrow in every clip, otherwise it floats at rest size', () => {
		const { gltf, node } = gltfOf('hero_archer.glb')
		for (const a of gltf.animations)
			expect(
				a.channels.some(
					(c: { target: { path: string; node: number } }) =>
						c.target.path === 'scale' && node(c.target.node) === 'Arrow',
				),
				a.name,
			).toBe(true)
	})

	it('ranged shots start at a bone the model really has', () => {
		for (const hero of [1, 2]) {
			const { gltf } = gltfOf(FILES[hero])
			const names = gltf.nodes.map((n: { name: string }) => n.name)
			expect(names).toContain(Cine.moveOf(hero, 'tip')[0])
		}
	})

	it('AI teammates leave enough time for the longest performance', () => {
		for (const hero of [0, 1, 2, 3])
			for (const card of ACTS.slice(0, 7))
				expect(T.REMOTE_WINDUP + Cine.lastBeat({ hero, card }) + T.POST, hero + card).toBeLessThan(
					BOT_SHOW_MS,
				)
	})

	it('every hero resolves every action to a clip its own model has', () => {
		FILES.forEach((file, hero) => {
			const clips = clipsOf(file)
			for (const card of ACTS.slice(0, 7)) {
				const p = { hero, own: true, card, style: Cine.styleFor(hero, card), t: 300, impactT: null }
				const { clip } = Cine.heroPose(p, HOME)
				expect(clips[clip] ?? clips[Cine.CLIP_FALLBACK[clip]], file + card).toBeGreaterThan(0)
			}
			const { clip } = Cine.counterHero(700, HOME, hero)
			expect(clips).toHaveProperty(clip)
		})
	})

	it('swing reaches the contact frame exactly when the QTE lands, early or on time', () => {
		for (const act of ACTS.slice(0, 7)) {
			const m = Cine.moveOf(0, act)
			for (const pressed of [420, T.QTE_TARGET]) {
				const p = {
					hero: 0,
					own: true,
					card: act,
					style: Cine.styleFor(0, act),
					t: pressed,
					impactT: pressed,
				}
				expect(Cine.heroPose(p, HOME)).toMatchObject({ clip: m.clip, clipT: m.contact, snap: true })
			}
			let prev = 0
			for (let k = 0; k <= 1; k += 0.02) {
				const t = Cine.swingT(m, k)
				expect(t).toBeGreaterThanOrEqual(prev)
				prev = t
			}
			expect(prev).toBeLessThan(m.contact)
		}
	})
})

describe('hit weight', () => {
	const steps = (p: object, end: number) =>
		Array.from({ length: end / 5 }, (_, i) => Cine.heldAt(p, i * 5))

	it('holds the pose on contact without moving any beat or the end of the move', () => {
		for (let kind = 0; kind < 4; kind++)
			for (const card of ['steady', 'power', 'smash'])
				for (const grade of ['good', 'perfect']) {
					const p = { kind, hero: kind, card, grade, style: 'melee' }
					const at = steps(p, 1500)
					for (let i = 1; i < at.length; i++) expect(at[i]).toBeGreaterThanOrEqual(at[i - 1]!)
					Cine.beatsOf(p).forEach((b: number, i: number) => {
						expect(Cine.stopOf(p, i)).toBeGreaterThan(0)
						expect(Cine.heldAt(p, b)).toBeCloseTo(b, 5)
						expect(Cine.heldAt(p, b + 12)).toBeLessThan(b + 3)
					})
					expect(Cine.heldAt(p, 1300)).toBe(1300)
				}
	})

	it('gives a hammer more weight than an arrow, and a whiff none', () => {
		const of = (kind: number, card: string, grade = 'good') =>
			Cine.heftOf({ kind, hero: kind, card, grade, style: 'melee' }, 0)
		expect(of(3, 'smash')).toBeGreaterThan(of(0, 'power'))
		expect(of(0, 'power')).toBeGreaterThan(of(2, 'steady'))
		expect(of(3, 'smash', 'miss')).toBe(0)
	})

	it('judges each beat on its own and never rewinds when a late press lands', () => {
		const p = { kind: 0, hero: 0, card: 'steady', style: 'melee', grade: 'perfect' }
		const tapped = { ...p, grades: ['perfect', null, null] }
		expect([0, 1, 2].map((i) => Cine.gradeAt(tapped, i))).toEqual(['perfect', 'good', 'good'])

		const { d, run } = director()
		const own = d.beginOwn(0, 'steady')
		d.syncOwn(760)
		d.impactOwn('good', true)
		d.syncOwn(1012)
		run(10)
		d.gradeOwn(['good', null, null])
		const before = Cine.heldAt(own, 280)
		d.gradeOwn(['good', 'perfect', null])
		expect(Cine.heldAt(own, 280)).toBe(before)
		expect(Cine.gradeAt(own, 1)).toBe('good')
	})

	it('counts the full-screen freeze as part of a perfect stop', () => {
		const { d } = director()
		const own = d.beginOwn(3, 'smash')
		own.kind = 3
		d.syncOwn(1000)
		d.impactOwn('perfect')
		expect(d.clock.frozen()).toBe(true)
		expect(Cine.holdOf(own, 0) + T.PERFECT_FREEZE).toBeCloseTo(Cine.stopOf(own, 0), 5)
	})

	it('sounds every swing once, ahead of its hit', () => {
		const log: string[] = []
		const d = Cine.createDirector({
			kind: () => 0,
			onSwing: (_p: object, i: number) => log.push('swing' + i),
			onImpact: () => log.push('hit0'),
			onBeat: (_p: object, i: number) => log.push('hit' + i),
		})
		d.enabled = true
		d.action({ roll: { card: 'steady', qte: 'good' } }, 1, false)
		for (let i = 0; i < 200; i++) d.step(10)
		expect(log).toEqual(['swing0', 'hit0', 'swing1', 'hit1', 'swing2', 'hit2'])
	})

	it('never freezes the view for a teammate while I am choosing', () => {
		for (const busy of [true, false]) {
			const d = Cine.createDirector({ kind: () => 0, busy: () => busy })
			d.enabled = true
			d.action({ roll: { card: 'power', qte: 'perfect' } }, 1, false)
			let froze = false
			for (let i = 0; i < 80; i++) {
				d.step(10)
				froze ||= d.clock.frozen()
			}
			expect(froze).toBe(!busy)
		}
	})
})
