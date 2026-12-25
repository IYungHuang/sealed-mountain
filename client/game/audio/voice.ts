// 魔王聲音抽象類別與資料驅動實作：每招蓄力／出手／落地，以及受擊／換階段／倒下；未定義者明確退回 RECIPES。
import { RECIPES } from '../sound.js'
import {
	type AudioEnv,
	type AudioNodeLike,
	type BufferBank,
	filesOfLayers,
	type GainNodeLike,
	type LayerSpec,
	type VoicePool,
} from './types.js'

export type MovePhase = 'charge' | 'release' | 'land'
export type BossLifeEvent = 'hurt' | 'phase' | 'down'
export type RecipeName = keyof typeof RECIPES & string

/** 招式對環境聲產生的連動效果（純資料宣告，核心不寫死特定魔王或招名） */
export interface AmbienceSideEffect {
	readonly vacuum?: {
		readonly holdMs: number
		readonly recoverMs: number
		/** 在哪個時機觸發抽空；預設 release 尾端或 land */
		readonly on?: MovePhase
		readonly delayMs?: number
	}
}

/** 單一時機的聲音規格：自訂分層，或退回現有 RECIPES 的鍵名 */
export interface CueEntry {
	readonly layers?: readonly LayerSpec[]
	readonly fallback?: RecipeName
	/** 多段招式是否依 hitOffsetsMs 逐拍發聲（例如三下敲牆、群鳥連撲） */
	readonly perHit?: boolean
}

export interface BossMoveVoiceSpec {
	readonly charge?: CueEntry
	readonly release?: CueEntry
	readonly land?: CueEntry
	readonly effect?: AmbienceSideEffect
}

/** 等著出手時身上一直在響的節拍；時間燒得越多越密 */
export interface PulseSpec {
	/** 一下一下輪著響，例如滴、答 */
	readonly beats: readonly [readonly LayerSpec[], ...(readonly LayerSpec[])[]]
	/** 兩下隔多久（毫秒）：[剛開始, 快到時] */
	readonly every: readonly [number, number]
	/** 第幾階段才有；沒寫就是一直都有。安靜下來也是一種演出 */
	readonly stages?: readonly number[]
}

export interface SampledVoiceSpec {
	readonly id: string
	readonly label: string
	/**
	 * 是否允許左右聲道與距離衰減。
	 * 設為 false 時，任何分身／本尊／位置傳入皆強制置中（pan=0）且等音量（distanceGain=1），絕不洩漏真身。
	 */
	readonly spatial?: boolean
	readonly moves?: Readonly<Record<string, BossMoveVoiceSpec>>
	readonly events?: Partial<Record<BossLifeEvent, CueEntry>>
	readonly pulse?: PulseSpec
	readonly defaultFallbacks?: Partial<Record<MovePhase | BossLifeEvent, RecipeName>>
}

/** 呼叫端傳入的上下文（含分身標記、空間方位、多段 hitOffsetsMs） */
export interface VoicePlayOptions {
	readonly hitOffsetsMs?: readonly number[]
	/** 指定第幾段（戰鬥逐幀推進時傳入）；未傳且 cue.perHit 為 true 時，依 hitOffsetsMs 間隔一次排齊全段 */
	readonly hitIndex?: number
	/** 整招從 t=0 起算（true 則在 hitOffsetsMs[i] 響；false 則以 hitOffsetsMs[0] 為 0 依相對間隔響） */
	readonly fromMoveZero?: boolean
	readonly gain?: number
	readonly rate?: number
	readonly pan?: number
	readonly distanceGain?: number
	readonly shade?: string
	readonly echo?: string
	/** 強制使用現有 RECIPES 退回版本（供試聽頁 A/B 切換比較） */
	readonly useFallback?: boolean
}

export interface ResolvedCue {
	readonly mode: 'custom' | 'fallback'
	readonly recipe?: RecipeName
	readonly layers: readonly LayerSpec[]
	readonly perHit: boolean
	readonly effect?: AmbienceSideEffect
}

const DEFAULT_FALLBACKS: Readonly<Record<MovePhase | BossLifeEvent, RecipeName>> = {
	charge: 'roar',
	release: 'swoosh',
	land: 'slam',
	hurt: 'hurt',
	phase: 'roar',
	down: 'collapse',
}

const DEDUP_GAP_SEC = 0.04

/** 一隻魔王的聲音抽象類別 */
export abstract class Voice {
	abstract readonly id: string
	abstract readonly label: string
	/** false 時鎖死置中與等音量，分身與本尊完全一致 */
	abstract readonly spatial: boolean

	protected onAmbienceEffect: ((eff: AmbienceSideEffect) => void) | null = null

	protected constructor(
		protected readonly env: AudioEnv,
		protected readonly bank: BufferBank,
		protected readonly pool: VoicePool,
	) {}

	/** 綁定環境聲連動回呼（由 StageAudio 注入） */
	bindAmbienceEffect(fn: ((eff: AmbienceSideEffect) => void) | null): void {
		this.onAmbienceEffect = fn
	}

	/** 此魔王專屬新增或用到的所有 WAV 路徑（含退回取樣，選定後才依需載入） */
	abstract files(): readonly string[]

	/** 此魔王定義自訂音效的檔案（不含共用 RECIPES 退回） */
	abstract customFiles(): readonly string[]

	/** 解析某招某時機的實際分層（自訂或明確退回 RECIPES） */
	abstract resolveMove(moveId: string, phase: MovePhase, forceFallback?: boolean): ResolvedCue

	/** 解析受擊／換階段／倒下的實際分層（自訂或明確退回 RECIPES） */
	abstract resolveEvent(event: BossLifeEvent, forceFallback?: boolean): ResolvedCue

	/** 這個階段身上的節拍；大多數敵人沒有 */
	pulseAt(_stage: number): PulseSpec | null {
		return null
	}

	/** 響第 n 下 */
	playPulse(_n: number, _opts?: VoicePlayOptions): boolean {
		return false
	}

	load(): Promise<void> {
		return this.bank.load(this.files())
	}

	charge(moveId: string, opts?: VoicePlayOptions): boolean {
		return this.playMovePhase(moveId, 'charge', opts)
	}

	release(moveId: string, opts?: VoicePlayOptions): boolean {
		return this.playMovePhase(moveId, 'release', opts)
	}

	land(moveId: string, opts?: VoicePlayOptions): boolean {
		return this.playMovePhase(moveId, 'land', opts)
	}

	hurt(opts?: VoicePlayOptions): boolean {
		return this.playEvent('hurt', opts)
	}

	phase(opts?: VoicePlayOptions): boolean {
		return this.playEvent('phase', opts)
	}

	down(opts?: VoicePlayOptions): boolean {
		return this.playEvent('down', opts)
	}

	abstract playMovePhase(moveId: string, phase: MovePhase, opts?: VoicePlayOptions): boolean
	abstract playEvent(event: BossLifeEvent, opts?: VoicePlayOptions): boolean
	abstract stop(): void
	abstract dispose(): void
}

/** 資料驅動的魔王聲音：支援多段 hitOffsetsMs 同步、分身無差別保護、環境聲抽空連動與 RECIPES 退回 */
export class SampledVoice extends Voice {
	readonly id: string
	readonly label: string
	readonly spatial: boolean

	private bus: GainNodeLike | null = null
	private comp: AudioNodeLike | null = null
	private readonly lastVariant = new Map<string, number>()
	private readonly lastPlayedAt = new Map<string, number>()
	private readonly timers = new Set<ReturnType<typeof setTimeout>>()
	private disposed = false

	constructor(
		env: AudioEnv,
		bank: BufferBank,
		pool: VoicePool,
		protected readonly spec: SampledVoiceSpec,
	) {
		super(env, bank, pool)
		this.id = spec.id
		this.label = spec.label
		this.spatial = spec.spatial ?? true
	}

	customFiles(): readonly string[] {
		const out = new Set<string>()
		for (const mv of Object.values(this.spec.moves ?? {})) {
			for (const entry of [mv.charge, mv.release, mv.land]) {
				if (entry?.layers) for (const f of filesOfLayers(entry.layers)) out.add(f)
			}
		}
		for (const entry of Object.values(this.spec.events ?? {})) {
			if (entry?.layers) for (const f of filesOfLayers(entry.layers)) out.add(f)
		}
		for (const beat of this.spec.pulse?.beats ?? []) for (const f of filesOfLayers(beat)) out.add(f)
		return [...out]
	}

	files(): readonly string[] {
		const out = new Set<string>(this.customFiles())
		const fallbacks = new Set<RecipeName>()
		const events: readonly BossLifeEvent[] = ['hurt', 'phase', 'down']
		for (const ev of events) {
			const entry = this.spec.events?.[ev]
			if (!entry?.layers?.length) {
				fallbacks.add(entry?.fallback ?? this.spec.defaultFallbacks?.[ev] ?? DEFAULT_FALLBACKS[ev])
			}
		}
		const phases: readonly MovePhase[] = ['charge', 'release', 'land']
		const moves = Object.values(this.spec.moves ?? {})
		if (!moves.length) {
			for (const p of phases) {
				fallbacks.add(this.spec.defaultFallbacks?.[p] ?? DEFAULT_FALLBACKS[p])
			}
		} else {
			for (const mv of moves) {
				for (const p of phases) {
					const entry = mv[p]
					if (!entry?.layers?.length) {
						fallbacks.add(
							entry?.fallback ?? this.spec.defaultFallbacks?.[p] ?? DEFAULT_FALLBACKS[p],
						)
					}
				}
			}
		}
		for (const name of fallbacks) {
			const recipe = (RECIPES as Record<string, readonly LayerSpec[]>)[name]
			if (recipe) for (const f of filesOfLayers(recipe)) out.add(f)
		}
		return [...out]
	}

	/** 供試聽頁比較現有 RECIPES 退回音時載入預設退回取樣 */
	loadFallbackRecipes(): Promise<void> {
		const out = new Set<string>()
		for (const name of Object.values(DEFAULT_FALLBACKS)) {
			const recipe = (RECIPES as Record<string, readonly LayerSpec[]>)[name]
			if (recipe) for (const f of filesOfLayers(recipe)) out.add(f)
		}
		return this.bank.load([...out])
	}

	resolveMove(moveId: string, phase: MovePhase, forceFallback = false): ResolvedCue {
		const mv = this.spec.moves?.[moveId]
		const entry = mv?.[phase]
		const defaultRecipe = this.spec.defaultFallbacks?.[phase] ?? DEFAULT_FALLBACKS[phase]
		if (!forceFallback && entry?.layers && entry.layers.length > 0) {
			return {
				mode: 'custom',
				layers: entry.layers,
				perHit: !!entry.perHit,
				effect: mv?.effect,
			}
		}
		const recipeName = entry?.fallback ?? defaultRecipe
		const layers = (RECIPES as Record<string, readonly LayerSpec[]>)[recipeName] ?? []
		return {
			mode: 'fallback',
			recipe: recipeName,
			layers,
			perHit: false,
			effect: forceFallback ? undefined : mv?.effect,
		}
	}

	resolveEvent(event: BossLifeEvent, forceFallback = false): ResolvedCue {
		const entry = this.spec.events?.[event]
		const defaultRecipe = this.spec.defaultFallbacks?.[event] ?? DEFAULT_FALLBACKS[event]
		if (!forceFallback && entry?.layers && entry.layers.length > 0) {
			return { mode: 'custom', layers: entry.layers, perHit: false }
		}
		const recipeName = entry?.fallback ?? defaultRecipe
		const layers = (RECIPES as Record<string, readonly LayerSpec[]>)[recipeName] ?? []
		return { mode: 'fallback', recipe: recipeName, layers, perHit: false }
	}

	playMovePhase(moveId: string, phase: MovePhase, opts: VoicePlayOptions = {}): boolean {
		if (this.disposed) return false
		const cue = this.resolveMove(moveId, phase, opts.useFallback)
		const offsetsSec = this.computeBeatOffsetsSec(cue, opts)
		const ok = this.emitCue(`${this.id}:${moveId}:${phase}`, cue.layers, offsetsSec, opts)
		if (cue.effect?.vacuum) {
			const triggerPhase = cue.effect.vacuum.on ?? 'release'
			if (triggerPhase === phase && this.env.enabled()) {
				const waitMs =
					(cue.effect.vacuum.delayMs ?? 0) +
					(offsetsSec.length ? Math.round(offsetsSec[offsetsSec.length - 1] * 1000) : 0)
				if (waitMs <= 0) {
					this.onAmbienceEffect?.(cue.effect)
				} else {
					const t = setTimeout(() => {
						this.timers.delete(t)
						if (!this.disposed) this.onAmbienceEffect?.(cue.effect!)
					}, waitMs)
					;(t as { unref?: () => void }).unref?.()
					this.timers.add(t)
				}
			}
		}
		return ok
	}

	playEvent(event: BossLifeEvent, opts: VoicePlayOptions = {}): boolean {
		if (this.disposed) return false
		const cue = this.resolveEvent(event, opts.useFallback)
		return this.emitCue(`${this.id}:ev:${event}`, cue.layers, [0], opts)
	}

	override pulseAt(stage: number): PulseSpec | null {
		const { pulse } = this.spec
		return pulse && (pulse.stages?.includes(stage) ?? true) ? pulse : null
	}

	override playPulse(n: number, opts: VoicePlayOptions = {}): boolean {
		const { pulse } = this.spec
		if (this.disposed || !pulse) return false
		const i = n % pulse.beats.length
		return this.emitCue(`${this.id}:pulse:${i}`, pulse.beats[i], [0], opts)
	}

	/** 供試聽頁整招預覽：蓄力(0ms) -> 出手(依 hitOffsetsMs) -> 落地(依 hitOffsetsMs) */
	playFullMove(moveId: string, hitOffsetsMs: readonly number[], useFallback = false): void {
		if (this.disposed) return
		this.charge(moveId, { hitOffsetsMs, useFallback })
		const releaseCue = this.resolveMove(moveId, 'release', useFallback)
		const hits = hitOffsetsMs.length ? hitOffsetsMs : [900]
		if (releaseCue.perHit) {
			this.release(moveId, { hitOffsetsMs: hits, fromMoveZero: true, useFallback })
		} else {
			const leadMs = Math.max(0, hits[0] - 240)
			const t = setTimeout(() => {
				this.timers.delete(t)
				if (!this.disposed) this.release(moveId, { hitOffsetsMs: hits, hitIndex: 0, useFallback })
			}, leadMs)
			;(t as { unref?: () => void }).unref?.()
			this.timers.add(t)
		}
		hits.forEach((ms, idx) => {
			const t = setTimeout(() => {
				this.timers.delete(t)
				if (!this.disposed) this.land(moveId, { hitOffsetsMs: hits, hitIndex: idx, useFallback })
			}, ms)
			;(t as { unref?: () => void }).unref?.()
			this.timers.add(t)
		})
	}

	stop(): void {
		for (const t of this.timers) clearTimeout(t)
		this.timers.clear()
		this.pool.stopByTag(`voice:${this.id}`)
	}

	dispose(): void {
		if (this.disposed) return
		this.disposed = true
		this.stop()
		try {
			this.bus?.disconnect?.()
			this.comp?.disconnect?.()
		} catch {
			// 已斷開
		}
		this.bus = null
		this.comp = null
	}

	/** 計算此呼叫應在哪些相對秒數發聲：支援整招 hitOffsetsMs 對齊與單拍 hitIndex */
	private computeBeatOffsetsSec(cue: ResolvedCue, opts: VoicePlayOptions): number[] {
		if (!cue.perHit || opts.hitIndex !== undefined || !opts.hitOffsetsMs?.length) return [0]
		const base = opts.fromMoveZero ? 0 : opts.hitOffsetsMs[0]
		return opts.hitOffsetsMs.map((ms) => Math.max(0, (ms - base) / 1000))
	}

	private emitCue(
		key: string,
		layers: readonly LayerSpec[],
		beatOffsetsSec: readonly number[],
		opts: VoicePlayOptions,
	): boolean {
		if (!layers.length) return false
		if (!this.env.enabled()) return true
		const ctx = this.env.getCtx()
		if (!ctx || ctx.state === 'suspended') return false
		const dest = this.ensureOutput(ctx)

		// 非空間化魔王（例如分身與本尊同場）：忽略 shade、echo、左右 pan 與距離衰減
		const pan = this.spatial ? Math.max(-1, Math.min(1, opts.pan ?? 0)) : 0
		const distGain = this.spatial ? Math.max(0, Math.min(1.5, opts.distanceGain ?? 1)) : 1
		const gain = (opts.gain ?? 1) * distGain
		const rate = opts.rate ?? 1

		// 同一時間多個分身一起觸發同一招時，合併為單一置中發聲，不疊加也不偏移
		const dedupKey = `${key}:${opts.hitIndex ?? 'all'}`
		const now = ctx.currentTime
		const prevAt = this.lastPlayedAt.get(dedupKey)
		if (prevAt !== undefined && now - prevAt < DEDUP_GAP_SEC) return true
		this.lastPlayedAt.set(dedupKey, now)

		const rand = this.env.random ?? Math.random
		for (const beatSec of beatOffsetsSec) {
			const picks = layers.map((l, idx) => this.pickVariant(`${key}:${idx}`, l, rand))
			if (picks.some((n) => !this.bank.has(`/sfx/${n}.wav`))) return false
			layers.forEach((l, idx) => {
				this.pool.spawn({
					url: `/sfx/${picks[idx]}.wav`,
					dest,
					when: now + beatSec + (l.at ?? 0),
					gain: l.gain * gain,
					rate: (l.rate ?? 1) * rate * (0.96 + rand() * 0.08),
					pan,
					priority: 2,
					tag: `voice:${this.id}`,
				})
			})
		}
		return true
	}

	private ensureOutput(ctx: NonNullable<ReturnType<AudioEnv['getCtx']>>): AudioNodeLike {
		if (this.bus) return this.bus
		this.bus = ctx.createGain()
		this.bus.gain.value = 1.125
		if (ctx.createDynamicsCompressor) {
			this.comp = ctx.createDynamicsCompressor()
			this.bus.connect(this.comp)
			this.comp.connect(ctx.destination)
		} else {
			this.bus.connect(ctx.destination)
		}
		return this.bus
	}

	private pickVariant(key: string, l: LayerSpec, rand: () => number): string {
		let i = Math.floor(rand() * l.n)
		const prev = this.lastVariant.get(key)
		if (l.n > 1 && i === prev) i = (i + 1) % l.n
		this.lastVariant.set(key, i)
		return `${l.pick}_${i + 1}`
	}
}
