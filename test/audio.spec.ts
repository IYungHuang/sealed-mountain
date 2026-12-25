import { existsSync, readFileSync, statSync } from 'node:fs'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
	BufferBank,
	createAmbience,
	createVoice,
	FoeSounds,
	hasAmbience,
	hasVoice,
	L,
	LayeredAmbience,
	registerAmbienceSpec,
	registeredAmbienceIds,
	registeredVoiceIds,
	registerVoiceSpec,
	StageAudio,
	VoicePool,
} from '../client/game/audio/index.js'
import { RECIPES, SAMPLES } from '../client/game/sound.js'
import { ENCOUNTERS } from '../src/rules/battle.js'
import { EVE } from '../src/rules/bosses/eve.js'
import { WALLED_UP } from '../src/rules/bosses/timekeeper.js'

interface MockSource {
	url: string
	loop: boolean
	startedAt: number
	stopped: boolean
	disconnected: boolean
	playbackRate: { value: number }
	gainNode: MockGain | null
	panNode: MockPanner | null
	onended: (() => void) | null
	stop(): void
}

interface MockGain {
	disconnected: boolean
	gain: {
		value: number
		ramps: { to: number; at: number }[]
		setValueAtTime(v: number): void
		linearRampToValueAtTime(v: number, t: number): void
		setTargetAtTime(v: number): void
		cancelScheduledValues(): void
	}
}

interface MockFilter {
	disconnected: boolean
	type: BiquadFilterType
	frequency: {
		value: number
		setTargetAtTime(v: number): void
		cancelScheduledValues(): void
	}
	Q: { value: number }
}

interface MockPanner {
	disconnected: boolean
	pan: { value: number }
}

function makeHarness(
	opts: { suspended?: boolean; maxVoices?: number; random?: () => number } = {},
) {
	let now = 0
	let enabled = true
	let state = opts.suspended ? 'suspended' : 'running'
	const fetched: string[] = []
	const sources: MockSource[] = []
	const gains: MockGain[] = []
	const filters: MockFilter[] = []
	const panners: MockPanner[] = []
	const listeners: Record<string, (() => void)[]> = {}

	const doc = {
		hidden: false,
		addEventListener(type: string, fn: () => void) {
			;(listeners[type] ??= []).push(fn)
		},
		removeEventListener(type: string, fn: () => void) {
			listeners[type] = (listeners[type] ?? []).filter((f) => f !== fn)
		},
	}

	const ctx = {
		get currentTime() {
			return now
		},
		get state() {
			return state
		},
		destination: { kind: 'dest' },
		async resume() {
			state = 'running'
		},
		createGain() {
			const g: MockGain & { connect(d: unknown): unknown; disconnect(): void } = {
				disconnected: false,
				gain: {
					value: 1,
					ramps: [],
					setValueAtTime(v: number) {
						this.value = v
					},
					linearRampToValueAtTime(v: number, t: number) {
						this.value = v
						this.ramps.push({ to: v, at: t })
					},
					setTargetAtTime(v: number) {
						this.value = v
					},
					cancelScheduledValues() {},
				},
				connect: (d) => d,
				disconnect() {
					this.disconnected = true
				},
			}
			gains.push(g)
			return g
		},
		createBiquadFilter() {
			const f: MockFilter & { connect(d: unknown): unknown; disconnect(): void } = {
				disconnected: false,
				type: 'lowpass',
				frequency: {
					value: 2000,
					setTargetAtTime(v: number) {
						this.value = v
					},
					cancelScheduledValues() {},
				},
				Q: { value: 0.7 },
				connect: (d) => d,
				disconnect() {
					this.disconnected = true
				},
			}
			filters.push(f)
			return f
		},
		createStereoPanner() {
			const p: MockPanner & { connect(d: unknown): unknown; disconnect(): void } = {
				disconnected: false,
				pan: { value: 0 },
				connect: (d) => d,
				disconnect() {
					this.disconnected = true
				},
			}
			panners.push(p)
			return p
		},
		createDynamicsCompressor() {
			return {
				connect: (d: unknown) => d,
				disconnect() {},
			}
		},
		createBufferSource() {
			const s: MockSource & {
				buffer: { duration: number; url?: string } | null
				connect(d: unknown): unknown
				disconnect(): void
				start(when?: number): void
			} = {
				url: '',
				buffer: null,
				loop: false,
				startedAt: 0,
				stopped: false,
				disconnected: false,
				playbackRate: { value: 1 },
				gainNode: null,
				panNode: null,
				onended: null,
				connect(dest: unknown) {
					if (dest && typeof dest === 'object' && 'gain' in dest) s.gainNode = dest as MockGain
					if (dest && typeof dest === 'object' && 'pan' in dest) s.panNode = dest as MockPanner
					return dest
				},
				disconnect() {
					s.disconnected = true
				},
				start(when = now) {
					s.url = s.buffer?.url ?? ''
					s.startedAt = when
					sources.push(s)
				},
				stop() {
					s.stopped = true
				},
			}
			return s
		},
		async decodeAudioData(buf: ArrayBuffer) {
			const url = new TextDecoder().decode(buf)
			return {
				url,
				duration: url.endsWith('.m4a') ? 16 : 0.6,
			}
		},
	}

	const env = {
		getCtx: () => ctx,
		enabled: () => enabled,
		fetch: async (url: string) => {
			fetched.push(url)
			return {
				ok: true,
				arrayBuffer: async () => new TextEncoder().encode(url).buffer,
			}
		},
		doc,
		random: opts.random ?? (() => 0.25),
		maxVoices: opts.maxVoices,
	}

	return {
		env,
		ctx,
		doc,
		fetched,
		sources,
		gains,
		filters,
		panners,
		advance(sec: number) {
			now += sec
		},
		setEnabled(v: boolean) {
			enabled = v
		},
		fireDoc(type: string) {
			for (const fn of listeners[type] ?? []) fn()
		},
	}
}

const assetPath = (webUrl: string) => new URL(`../assets${webUrl}`, import.meta.url)

describe('audio architecture & core purity', () => {
	it('keeps core audio modules free of any stage or boss names', () => {
		const forbidden =
			/\b(hall|quarters|shaft|cradle|sealed|brann|gaffer|miner|horse|blackwing|eve|herlan|timekeeper|mason)\b/i
		for (const file of ['types.ts', 'ambience.ts', 'voice.ts', 'director.ts']) {
			const code = readFileSync(new URL(`../client/game/audio/${file}`, import.meta.url), 'utf8')
			expect(code, file).not.toMatch(forbidden)
		}
	})

	it('covers every encounter with an Ambience and every boss move with a Voice or explicit RECIPES fallback', () => {
		const h = makeHarness()
		const bank = new BufferBank(h.env)
		const pool = new VoicePool(h.env, bank)

		for (const enc of [...Object.values(ENCOUNTERS), WALLED_UP]) {
			expect(hasAmbience(enc.id), `Ambience missing for encounter ${enc.id}`).toBe(true)
			const amb = createAmbience(enc.id, h.env, bank, pool)
			expect(amb).not.toBeNull()
			expect(amb!.files().some((f) => f.endsWith('.m4a'))).toBe(true)
			amb!.dispose()

			for (const { foe } of enc.foes) {
				expect(hasVoice(foe.id), `Voice missing for foe ${foe.id}`).toBe(true)
				const voice = createVoice(foe.id, h.env, bank, pool)
				for (const mv of foe.moves) {
					for (const phase of ['charge', 'release', 'land'] as const) {
						const res = voice.resolveMove(mv.id, phase)
						expect(res.layers.length, `${foe.id}.${mv.id}.${phase}`).toBeGreaterThan(0)
						if (res.mode === 'fallback') {
							expect(res.recipe && res.recipe in RECIPES).toBe(true)
						}
					}
				}
				for (const ev of ['hurt', 'phase', 'down'] as const) {
					const res = voice.resolveEvent(ev)
					expect(res.layers.length, `${foe.id}.${ev}`).toBeGreaterThan(0)
					if (res.mode === 'fallback') {
						expect(res.recipe && res.recipe in RECIPES).toBe(true)
					}
				}
				voice.dispose()
			}
		}

		// 指定四組新魔王皆擁有專屬自訂招式音效
		for (const id of [
			'brann',
			'gaffer',
			'miner',
			'horse',
			'blackwing',
			'eve',
			'timekeeper',
			'mason',
		]) {
			const v = createVoice(id, h.env, bank, pool)
			expect(v.customFiles().length, id).toBeGreaterThan(0)
			v.dispose()
		}
	})

	it('allows registering a new data-only stage and boss without modifying core', async () => {
		registerAmbienceSpec({
			id: 'test_cavern',
			label: '測試洞窟',
			bedUrl: '/sfx/amb_hall.m4a',
			cues: [{ id: 'drop', label: '滴落', layers: [L('grit', 2, 0.2)], every: [2, 3] }],
		})
		registerVoiceSpec({
			id: 'test_golem',
			label: '測試石魔',
			moves: {
				smash: {
					release: { layers: [L('shield', 2, 0.5)] },
				},
			},
		})
		const h = makeHarness()
		const stage = new StageAudio(h.env)
		await stage.enter({ stageId: 'test_cavern', foeIds: ['test_golem'] })
		const v = stage.voiceOf('test_golem')!
		expect(v.resolveMove('smash', 'release').mode).toBe('custom')
		expect(v.resolveMove('smash', 'charge').mode).toBe('fallback')
		expect(v.release('smash')).toBe(true)
		expect(v.charge('smash')).toBe(true)
		stage.dispose()
	})
})

describe('assets, formats, budgets & attribution', () => {
	const baseSampleSet = new Set(SAMPLES.map((n) => `/sfx/${n}.wav`))

	it('verifies every referenced audio file exists on disk, is mono 44.1kHz WAV (for short sfx), and is listed in ATTRIBUTION.md', () => {
		const h = makeHarness()
		const bank = new BufferBank(h.env)
		const pool = new VoicePool(h.env, bank)
		const attribution = readFileSync(new URL('../assets/ATTRIBUTION.md', import.meta.url), 'utf8')

		const allFiles = new Set<string>()
		for (const id of registeredAmbienceIds()) {
			if (id.startsWith('test_')) continue
			const a = createAmbience(id, h.env, bank, pool)!
			for (const f of a.files()) allFiles.add(f)
			a.dispose()
		}
		for (const id of registeredVoiceIds()) {
			if (id.startsWith('test_')) continue
			const v = createVoice(id, h.env, bank, pool)
			for (const f of v.files()) allFiles.add(f)
			v.dispose()
		}

		for (const url of allFiles) {
			const p = assetPath(url)
			expect(existsSync(p), `Missing asset ${url}`).toBe(true)
			const baseName = url.replace('/sfx/', '')
			if (!baseSampleSet.has(url)) {
				expect(attribution.includes(baseName), `Unattributed file ${baseName}`).toBe(true)
				if (url.endsWith('.wav')) {
					const buf = readFileSync(p)
					const channels = buf.readUInt16LE(22)
					const sampleRate = buf.readUInt32LE(24)
					expect(channels, `${baseName} channels`).toBe(1)
					expect(sampleRate, `${baseName} sampleRate`).toBe(44100)
				}
			}
		}
	})

	it('keeps new audio files per encounter well under the 2 MB budget and loads lazily per stage', async () => {
		const h = makeHarness()
		const bank = new BufferBank(h.env)
		const pool = new VoicePool(h.env, bank)
		const MAX_BYTES = 2 * 1024 * 1024

		for (const enc of Object.values(ENCOUNTERS)) {
			const stageFiles = new Set<string>()
			const amb = createAmbience(enc.id, h.env, bank, pool)!
			for (const f of amb.files()) stageFiles.add(f)
			amb.dispose()
			for (const { foe } of enc.foes) {
				const v = createVoice(foe.id, h.env, bank, pool)
				for (const f of v.files()) stageFiles.add(f)
				v.dispose()
			}
			let newBytes = 0
			for (const f of stageFiles) {
				if (!baseSampleSet.has(f)) newBytes += statSync(assetPath(f)).size
			}
			expect(newBytes, `${enc.id} new bytes`).toBeLessThanOrEqual(MAX_BYTES)
		}

		// 驗證選定場景後才載入該場景音檔，不預先下載其他關卡
		const lazy = makeHarness()
		const audio = new StageAudio(lazy.env)
		expect(lazy.fetched).toHaveLength(0)
		await audio.enter({ stageId: 'hall', foeIds: ['brann'] })
		expect(lazy.fetched).toContain('/sfx/amb_hall.m4a')
		expect(lazy.fetched).toContain('/sfx/shield_1.wav')
		expect(lazy.fetched).not.toContain('/sfx/amb_quarters.m4a')
		expect(lazy.fetched).not.toContain('/sfx/amb_shaft.m4a')
		expect(lazy.fetched).not.toContain('/sfx/amb_cradle.m4a')
		expect(lazy.fetched).not.toContain('/sfx/hush_1.wav')
		audio.dispose()
	})
})

describe('ambience & boss voice behaviours', () => {
	afterEach(() => vi.useRealTimers())

	it('crossfades two overlapping bed segments without file loop=true', async () => {
		const h = makeHarness()
		const audio = new StageAudio(h.env)
		await audio.enter({ stageId: 'hall', foeIds: ['brann'] })
		const amb = audio.currentAmbience as LayeredAmbience
		expect(amb.activeBedSegments).toBe(1)
		const firstBed = h.sources.find((s) => s.url === '/sfx/amb_hall.m4a')!
		expect(firstBed.loop).toBe(false)

		// 推進到接近尾端交疊區（16s - 2.6s = 13.4s），應自動排入第二段重疊淡入
		h.advance(12.5)
		audio.currentAmbience?.step(0.5)
		expect(amb.activeBedSegments).toBe(2)
		const beds = h.sources.filter((s) => s.url === '/sfx/amb_hall.m4a')
		expect(beds).toHaveLength(2)
		expect(beds[1]!.loop).toBe(false)
		expect(beds[1]!.gainNode!.gain.ramps.length).toBeGreaterThan(0)
		audio.dispose()
	})

	it('modulates wind shaft ambience by wind force and quiets cradle ambience on dim layout', async () => {
		const h = makeHarness()
		const audio = new StageAudio(h.env)
		await audio.enter({ stageId: 'shaft', foeIds: ['blackwing'], initialSignals: { wind: 0 } })
		const shaft = audio.currentAmbience as LayeredAmbience
		const lowFilterHz = shaft.currentLowpassHz
		const lowBedGain = shaft.currentBedGain
		audio.setSignal({ wind: 3.2 })
		expect(shaft.currentLowpassHz).toBeGreaterThan(lowFilterHz)
		expect(shaft.currentBedGain).toBeGreaterThan(lowBedGain)

		await audio.enter({ stageId: 'cradle', foeIds: ['eve'], initialSignals: { stage: 'lit' } })
		const cradle = audio.currentAmbience as LayeredAmbience
		const litGain = cradle.currentBedGain
		audio.setStage('dim')
		expect(cradle.currentBedGain).toBeLessThan(litGain)
		audio.dispose()
	})

	it('aligns Eve knock with hitOffsetsMs, vacuums ambience on hush, and never leaks real vs decoy via stereo or volume', async () => {
		vi.useFakeTimers()
		const h = makeHarness({ random: () => 0.2 })
		const audio = new StageAudio(h.env)
		await audio.enter({ stageId: 'cradle', foeIds: ['eve'] })
		const eve = audio.voiceOf('eve')!
		const knockMove = EVE.moves.find((m) => m.id === 'knock')!

		const beforeCount = h.sources.length
		eve.release('knock', {
			hitOffsetsMs: knockMove.hitOffsetsMs,
			fromMoveZero: true,
			shade: 'real',
			pan: -0.9,
			distanceGain: 1.0,
		})
		const realHits = h.sources.slice(beforeCount)
		// 主敲擊層起點精確對齊 hitOffsetsMs: [900, 1500, 2100] -> [0.9s, 1.5s, 2.1s]
		const realPrimary = realHits.filter((s) => !s.url.includes('far'))
		expect(realPrimary.map((s) => Number(s.startedAt.toFixed(2)))).toEqual([0.9, 1.5, 2.1])

		// 推進時間後改以分身（極右 pan=+0.95、遠距衰減 0.25）播放，聲道與音量必須與本尊完全一致且置中
		h.advance(5)
		const beforeDecoy = h.sources.length
		eve.release('knock', {
			hitOffsetsMs: knockMove.hitOffsetsMs,
			fromMoveZero: false,
			shade: 'decoy',
			echo: 'eve',
			pan: 0.95,
			distanceGain: 0.25,
		})
		const decoyHits = h.sources.slice(beforeDecoy)
		const decoyPrimary = decoyHits.filter((s) => !s.url.includes('far'))
		expect(decoyPrimary.map((s) => Number((s.startedAt - 5).toFixed(2)))).toEqual([0, 0.6, 1.2])
		for (let i = 0; i < realHits.length; i++) {
			expect(decoyHits[i]!.panNode).toBeNull()
			expect(realHits[i]!.panNode).toBeNull()
			expect(decoyHits[i]!.gainNode!.gain.value).toBeCloseTo(realHits[i]!.gainNode!.gain.value, 6)
		}

		// hush 出手後抽空環境聲
		h.advance(5)
		const duckBus = h.gains[1]!
		expect(duckBus.gain.value).toBeCloseTo(1, 3)
		eve.release('hush', { hitOffsetsMs: [1500] })
		vi.advanceTimersByTime(600)
		expect(duckBus.gain.value).toBeLessThan(0.01)
		audio.dispose()
	})
})

describe('lifecycle cleanup, browser unlock, mute & polyphony limit', () => {
	it('stops old sounds and disconnects nodes when switching stages or leaving a room', async () => {
		const h = makeHarness()
		const audio = new StageAudio(h.env)
		await audio.enter({ stageId: 'hall', foeIds: ['brann'] })
		audio.currentAmbience!.triggerCue('grit')
		audio.voiceOf('brann')!.charge('bash')
		const hallSources = [...h.sources]
		const hallGains = [...h.gains]
		expect(hallSources.length).toBeGreaterThan(0)

		// 切換場景到風井：山門與布倫的所有發聲源必須停止並斷開
		await audio.enter({ stageId: 'shaft', foeIds: ['blackwing'] })
		for (const s of hallSources) {
			expect(s.stopped).toBe(true)
			expect(s.disconnected).toBe(true)
		}
		for (const g of hallGains) {
			// 共用壓縮輸出以外的環境與魔王節點皆已斷開
			expect(g.disconnected).toBe(true)
		}

		// 離開房間：風井環境聲與節點也全部停止釋放
		const shaftSources = h.sources.slice(hallSources.length)
		audio.leave()
		expect(audio.pool.activeCount).toBe(0)
		expect(audio.currentAmbience).toBeNull()
		for (const s of shaftSources) {
			expect(s.stopped).toBe(true)
			expect(s.disconnected).toBe(true)
		}
		audio.dispose()
	})

	it('waits quietly while browser audio is suspended, unlocks on first user gesture, and mutes cleanly', async () => {
		const h = makeHarness({ suspended: true })
		const audio = new StageAudio(h.env)
		await audio.enter({ stageId: 'quarters', foeIds: ['gaffer', 'miner', 'horse'] })
		// 尚未點擊前不啟動任何無聲空跑的 source
		expect(h.sources).toHaveLength(0)

		// 玩家第一次點擊畫面：自動 resume 並啟動環境底層
		h.fireDoc('pointerdown')
		await Promise.resolve()
		expect(h.ctx.state).toBe('running')
		expect(h.sources.some((s) => s.url === '/sfx/amb_quarters.m4a')).toBe(true)

		// 關閉音效時全部靜音
		audio.setMuted(true)
		expect(audio.pool.activeCount).toBe(0)
		const countWhileMuted = h.sources.length
		audio.voiceOf('horse')!.release('gallop')
		expect(h.sources.length).toBe(countWhileMuted)
		audio.dispose()
	})

	it('enforces simultaneous voice polyphony cap', async () => {
		const h = makeHarness({ maxVoices: 6 })
		const audio = new StageAudio(h.env)
		await audio.enter({ stageId: 'quarters', foeIds: ['gaffer', 'miner', 'horse'] })
		const horse = audio.voiceOf('horse')!
		const gaffer = audio.voiceOf('gaffer')!

		for (let i = 0; i < 12; i++) {
			h.advance(0.05)
			horse.release('gallop')
			gaffer.release('drag')
			expect(audio.pool.activeCount).toBeLessThanOrEqual(6)
		}
		audio.dispose()
	})
})

describe('把招式的時間軸接到敵人的聲音', () => {
	const strike = { foe: 'left', id: 'knock', hits: [900, 1500, 2100] }
	async function enter(kind: string) {
		const h = makeHarness()
		const audio = new StageAudio(h.env)
		await audio.enter({ stageId: 'none', foeIds: [kind] })
		return { h, foes: new FoeSounds(audio, (id) => (id === 'left' ? kind : undefined)) }
	}

	it('有專屬音的播自己的，每段抬手只響一次', async () => {
		const { h, foes } = await enter('eve')
		expect(foes.charge(strike)).toBe(true)
		h.sources.length = 0
		expect(foes.release(strike, 1)).toBe(true)
		expect(h.sources).toHaveLength(2)
		expect(h.sources.every((s) => s.startedAt < 0.1)).toBe(true)
	})

	it('打在自己身上的那一段讓開格擋聲', async () => {
		const { h, foes } = await enter('eve')
		foes.land(strike, 0, false)
		const full = h.sources[0].gainNode!.gain.value
		foes.land(strike, 1, true)
		expect(h.sources[2].gainNode!.gain.value).toBeLessThan(full)
	})

	it('倒數聲越等越密，第三幕一聲都沒有，換幕停下來再從頭數', async () => {
		const { h, foes } = await enter('timekeeper')
		const count = (stage: number, burn: number) => {
			h.sources.length = 0
			foes.step(0, [])
			for (let ms = 0; ms < 5000; ms += 20) {
				h.advance(0.02)
				foes.step(20, [{ foe: 'left', stage, burn }])
			}
			return new Set(h.sources.map((s) => s.startedAt)).size
		}
		const calm = count(0, 0)
		expect(calm).toBe(5)
		expect(count(1, 1)).toBeGreaterThan(calm * 2)
		expect(count(2, 1)).toBe(0)
	})

	it('身上沒有節拍的敵人不會多出聲音', async () => {
		const { h, foes } = await enter('eve')
		for (let i = 0; i < 50; i++) foes.step(100, [{ foe: 'left', stage: 0, burn: 0.5 }])
		expect(h.sources).toHaveLength(0)
	})

	it('沒有專屬音的敵人一聲都不多，由原本的共用音負責', async () => {
		const { h, foes } = await enter('guard')
		expect(foes.charge(strike)).toBe(false)
		expect(foes.release(strike, 0)).toBe(false)
		expect(foes.land(strike, 0, false)).toBe(false)
		expect(foes.event('left', 'hurt')).toBe(false)
		expect(foes.event('nobody', 'down')).toBe(false)
		expect(h.sources).toHaveLength(0)
	})
})

it('切到別的分頁環境聲就停，回來再繼續', async () => {
	const h = makeHarness()
	const audio = new StageAudio(h.env)
	await audio.enter({ stageId: 'cradle', foeIds: [] })
	const beds = () => h.sources.filter((s) => s.url.endsWith('.m4a') && !s.stopped).length
	expect(beds()).toBe(1)
	h.doc.hidden = true
	h.fireDoc('visibilitychange')
	audio.currentAmbience!.step(0.25)
	expect(beds()).toBe(0)
	h.doc.hidden = false
	h.fireDoc('visibilitychange')
	expect(beds()).toBe(1)
	audio.dispose()
})
