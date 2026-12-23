import { existsSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import * as sound from '../client/game/sound.js'

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const { createMusic, createSampler, MOODS, RECIPES, SAMPLES } = sound as any
const settle = () => new Promise((r) => setTimeout(r, 0))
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
		expect(existsSync(new URL('../assets/bgm/boss.m4a', import.meta.url))).toBe(true)
		expect(RECIPES.windup).toBeUndefined()
		expect(RECIPES.gleam).toBeUndefined()
	})
})

describe('music', () => {
	function harness() {
		const on: Record<string, () => void> = {}
		const doc = { hidden: false, addEventListener: (t: string, fn: () => void) => (on[t] = fn) }
		const audio = {
			paused: true,
			loop: false,
			src: '',
			play: async () => void (audio.paused = false),
			pause: () => void (audio.paused = true),
		}
		const levels: number[] = []
		const music = createMusic({
			ctx: {
				currentTime: 0,
				destination: {},
				createGain: () => ({
					connect: () => {},
					gain: { value: 1, setTargetAtTime: (v: number) => levels.push(v) },
				}),
				createMediaElementSource: node,
			},
			doc,
			makeAudio: () => audio,
			fetch: async () => ({ ok: true, blob: async () => 'blob' }),
			toUrl: (b: string) => b,
		})
		return { music, audio, doc, on, levels }
	}

	it('loops once loaded, and stops when switched off or hidden', async () => {
		const h = harness()
		await h.music.load('/bgm/boss.m4a')
		await settle()
		expect([h.audio.loop, h.audio.paused]).toEqual([true, false])
		h.doc.hidden = true
		h.on.visibilitychange!()
		expect(h.audio.paused).toBe(true)
		h.doc.hidden = false
		h.music.setOn(false)
		h.on.pointerdown!()
		expect(h.audio.paused).toBe(true)
		h.music.setOn(true)
		expect(h.audio.paused).toBe(false)
	})

	it('drops under the parry cues and only moves when the mood changes', () => {
		const h = harness()
		for (const m of ['fight', 'fight', 'defend']) h.music.setMood(m)
		expect(h.levels).toEqual([MOODS.fight, MOODS.defend])
		expect(MOODS.defend).toBeLessThan(MOODS.fight)
	})
})
