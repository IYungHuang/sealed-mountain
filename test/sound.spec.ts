import { existsSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import * as sound from '../client/game/sound.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { createMusic, createSampler, MOODS, RECIPES, SAMPLES } = sound as any
const node = () => ({ connect: () => {}, gain: { value: 1 } })

function sampler(opts: { fail?: boolean } = {}) {
	let on = true
	let time = 0
	const started: string[] = []
	const ctx = {
		get currentTime() {
			return time
		},
		destination: {},
		createGain: node,
		createDynamicsCompressor: node,
		createBufferSource: () => {
			const s = {
				buffer: '',
				playbackRate: { value: 1 },
				connect: () => {},
				start: () => started.push(s.buffer),
			}
			return s
		},
		decodeAudioData: async (data: string) => data,
	}
	const bank = createSampler({
		getCtx: () => ctx,
		enabled: () => on,
		fetch: async (url: string) => ({ ok: !opts.fail, arrayBuffer: async () => url }),
		random: () => 0,
	})
	return { bank, started, mute: () => (on = false), tick: (s: number) => (time += s) }
}

describe('sampler', () => {
	it('falls back until loaded, then layers several samples', async () => {
		const h = sampler()
		expect(h.bank.play('parry')).toBe(false)
		await h.bank.load()
		expect(h.bank.play('parry')).toBe(true)
		expect(h.started).toHaveLength(RECIPES.parry.length)
	})

	it('never repeats a variant twice in a row', async () => {
		const h = sampler()
		await h.bank.load()
		h.bank.play('parry')
		const first = h.started.splice(0)
		h.tick(1)
		h.bank.play('parry')
		expect(h.started[0]).not.toBe(first[0])
	})

	it('plays a duplicate fired within 40ms only once', async () => {
		const h = sampler()
		await h.bank.load()
		h.bank.play('slam')
		h.tick(0.01)
		expect(h.bank.play('slam')).toBe(true)
		expect(h.started).toHaveLength(RECIPES.slam.length)
	})

	it('stays silent when muted, without falling back to the synth', async () => {
		const h = sampler()
		await h.bank.load()
		h.mute()
		expect(h.bank.play('parry')).toBe(true)
		expect(h.started).toHaveLength(0)
	})

	it('keeps the synth fallback when samples cannot be fetched', async () => {
		const h = sampler({ fail: true })
		await h.bank.load()
		expect(h.bank.play('parry')).toBe(false)
	})

	it('has every sample on disk and leaves the parry cues synthesised', () => {
		for (const n of SAMPLES)
			expect(existsSync(new URL(`../assets/sfx/${n}.wav`, import.meta.url)), n).toBe(true)
		for (const n of new Set(
			(Object.values(MOODS) as [string | null][]).flatMap(([name]) => name ?? []),
		))
			expect(existsSync(new URL(`../assets/bgm/${n}.m4a`, import.meta.url)), n).toBe(true)
		// 刻意的安靜：不放任何曲子
		expect(MOODS.hush).toEqual([null, 0])
		expect(RECIPES.windup).toBeUndefined()
		expect(RECIPES.gleam).toBeUndefined()
	})

	it('supports lazy extra sample loading via playLayers without altering base SAMPLES', async () => {
		const h = sampler()
		const custom = [sound.layer('shield', 2, 0.5)]
		expect(SAMPLES).not.toContain('shield_1')
		expect(h.bank.playLayers('brann_bash', custom)).toBe(false)
		await h.bank.loadSamples(['shield_1', 'shield_2'])
		expect(h.bank.playLayers('brann_bash', custom)).toBe(true)
		expect(h.started).toHaveLength(1)
		expect(h.started[0]).toMatch(/^\/sfx\/shield_[12]\.wav$/)
	})
})

describe('music', () => {
	afterEach(() => vi.useRealTimers())
	async function harness() {
		const on: Record<string, () => void> = {}
		const doc = { hidden: false, addEventListener: (t: string, fn: () => void) => (on[t] = fn) }
		const made: { paused: boolean; loop: boolean; src: string; currentTime: number }[] = []
		const levels: number[][] = []
		const music = createMusic({
			ctx: {
				currentTime: 0,
				destination: {},
				createGain: () => {
					const mine: number[] = []
					levels.push(mine)
					return {
						connect: () => {},
						gain: { value: 0, setTargetAtTime: (v: number) => mine.push(v) },
					}
				},
				createMediaElementSource: node,
			},
			doc,
			makeAudio: () => {
				const a = {
					paused: true,
					loop: false,
					src: '',
					currentTime: 9,
					play: async () => void (a.paused = false),
					pause: () => void (a.paused = true),
				}
				made.push(a)
				return a
			},
			fetch: async (url: string) => ({ ok: true, blob: async () => url }),
			toUrl: (b: string) => b,
		})
		music.setMood('lobby')
		await music.load('theme', '/bgm/theme.m4a')
		await music.load('boss', '/bgm/boss.m4a')
		return { music, theme: made[0]!, boss: made[1]!, doc, on, levels }
	}

	it('第一次操作就解開被瀏覽器鎖住的聲音，不必等音效', () => {
		const heard: Record<string, () => void> = {}
		const ctx = { state: 'suspended', resume: async () => void (ctx.state = 'running') }
		createMusic({
			ctx,
			doc: { hidden: false, addEventListener: (t: string, f: () => void) => (heard[t] = f) },
		})
		expect(ctx.state).toBe('suspended')
		heard.pointerdown()
		expect(ctx.state).toBe('running')
	})
	it('plays only the theme in the lobby, and stops when switched off or hidden', async () => {
		const h = await harness()
		expect([h.theme.loop, h.theme.paused, h.boss.paused]).toEqual([true, false, true])
		h.doc.hidden = true
		h.on.visibilitychange!()
		expect(h.theme.paused).toBe(true)
		h.doc.hidden = false
		h.music.setOn(false)
		h.on.pointerdown!()
		expect(h.theme.paused).toBe(true)
		h.music.setOn(true)
		expect(h.theme.paused).toBe(false)
	})

	it('crosses over to the battle track, then rewinds the theme', async () => {
		const h = await harness()
		vi.useFakeTimers()
		h.music.setMood('fight')
		expect([h.theme.paused, h.boss.paused]).toEqual([false, false])
		vi.advanceTimersByTime(3000)
		expect([h.theme.paused, h.theme.currentTime, h.boss.paused]).toEqual([true, 0, false])
	})

	it('keeps the theme running when the fight is left before the fade ends', async () => {
		const h = await harness()
		vi.useFakeTimers()
		h.music.setMood('fight')
		h.music.setMood('lobby')
		vi.advanceTimersByTime(3000)
		expect([h.theme.paused, h.boss.paused]).toEqual([false, true])
	})

	it('drops under the parry cues and only moves when the mood changes', async () => {
		const h = await harness()
		for (const m of ['fight', 'fight', 'defend']) h.music.setMood(m)
		expect(h.levels[1]).toEqual([MOODS.fight[1], MOODS.defend[1]])
		expect(MOODS.defend[1]).toBeLessThan(MOODS.fight[1])
	})
})
