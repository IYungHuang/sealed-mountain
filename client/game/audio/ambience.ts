// 場景環境聲抽象類別與雙段交疊循環實作。核心不含任何關卡或魔王名稱。
import {
	type AudioCtxLike,
	type AudioEnv,
	type AudioNodeLike,
	type BiquadFilterLike,
	type BufferBank,
	type BufferSourceLike,
	filesOfLayers,
	type GainNodeLike,
	type LayerSpec,
	rampParam,
	targetParam,
	type VoicePool,
} from './types.js'

/** 外部餵給環境聲的即時狀態（風力、版面階段等） */
export interface AmbienceSignals {
	readonly wind?: number
	readonly stage?: string
	readonly phase?: number
	/** 停著的動力（水車之類）的 id */
	readonly idle?: readonly string[]
}

/** 單一零星環境音定義 */
export interface SporadicCueSpec {
	readonly id: string
	readonly label: string
	readonly layers: readonly LayerSpec[]
	/** 兩次觸發間隔秒數範圍 [最短, 最長] */
	readonly every: readonly [number, number]
	readonly gain?: number
	readonly lowpassHz?: number
	/** 左右隨機散佈幅度 0～1 */
	readonly panSpread?: number
}

/** 階段覆寫：換 Layout 或換階段時調整底層與零星聲音 */
export interface AmbienceStageOverride {
	readonly bedGain?: number
	readonly lowpassHz?: number
	readonly rate?: number
	readonly cues?: Readonly<
		Record<
			string,
			{
				readonly gain?: number
				readonly every?: readonly [number, number]
				readonly enabled?: boolean
			}
		>
	>
}

/** 風力連續調變參數：不認識特定關卡，只把風力數值映成音量、濾波與零星密度 */
export interface WindModulationSpec {
	/** 基準最大風力（例如 3.2） */
	readonly refForce: number
	/** 無風與滿風時的底層音量倍率 */
	readonly gainRange: readonly [number, number]
	/** 無風與滿風時的低通頻率（Hz） */
	readonly lowpassRange: readonly [number, number]
	/** 無風與滿風時的播放速率 */
	readonly rateRange?: readonly [number, number]
	/** 滿風時零星聲音間隔縮短倍率（< 1 代表更頻繁） */
	readonly cueIntervalScaleAtMax?: number
}

export interface LayeredAmbienceSpec {
	readonly id: string
	readonly label: string
	/** 持續底層 AAC 路徑（/sfx/amb_*.m4a） */
	readonly bedUrl: string
	readonly bedGain?: number
	readonly lowpassHz?: number
	/** 交疊淡入淡出秒數 */
	readonly crossfadeSec?: number
	readonly cues: readonly SporadicCueSpec[]
	readonly defaultStage?: string
	readonly stages?: Readonly<Record<string, AmbienceStageOverride>>
	/** 哪一種動力停下來時改用的混音，蓋過階段的 */
	readonly idle?: Readonly<Record<string, AmbienceStageOverride>>
	readonly wind?: WindModulationSpec
}

interface BedSegment {
	readonly src: BufferSourceLike
	readonly gain: GainNodeLike
	readonly startAt: number
	readonly endAt: number
	stop(): void
}

/** 兩段交疊淡入淡出播放器：絕不使用 loop=true，接縫以重疊包絡平滑過渡 */
export class CrossfadeBed {
	private segments: BedSegment[] = []
	private nextStartAt = 0
	private running = false
	private currentRate = 1

	constructor(
		private readonly env: Pick<AudioEnv, 'getCtx' | 'enabled'>,
		private readonly bank: BufferBank,
		public readonly url: string,
		private readonly overlapSec = 2.4,
	) {}

	get activeSegmentCount(): number {
		return this.segments.length
	}

	start(dest: AudioNodeLike, rate = 1): boolean {
		const ctx = this.env.getCtx()
		const buf = this.bank.get(this.url)
		if (!ctx || !buf || ctx.state === 'suspended' || !this.env.enabled()) return false
		this.stop()
		this.running = true
		this.currentRate = rate
		const now = ctx.currentTime
		this.scheduleSegment(ctx, dest, now, true)
		return true
	}

	setRate(rate: number): void {
		this.currentRate = Math.max(0.5, Math.min(2, rate))
		for (const seg of this.segments) seg.src.playbackRate.value = this.currentRate
	}

	/** 推進排程：在目前段落進入尾端交疊區前，預排下一段 */
	pump(dest: AudioNodeLike): void {
		if (!this.running) return
		const ctx = this.env.getCtx()
		if (!ctx || ctx.state === 'suspended' || !this.env.enabled()) return
		const now = ctx.currentTime
		this.segments = this.segments.filter((s) => {
			if (now >= s.endAt + 0.05) {
				s.stop()
				return false
			}
			return true
		})
		if (this.segments.length === 0) {
			this.scheduleSegment(ctx, dest, now, true)
			return
		}
		// 提前一個交疊期預排下一段，場上最多同時兩段重疊
		if (
			this.segments.length < 2 &&
			now >= this.nextStartAt - Math.max(0.5, this.overlapSec * 0.5)
		) {
			this.scheduleSegment(ctx, dest, Math.max(now, this.nextStartAt), false)
		}
	}

	stop(): void {
		this.running = false
		for (const seg of this.segments) seg.stop()
		this.segments = []
		this.nextStartAt = 0
	}

	private scheduleSegment(
		ctx: AudioCtxLike,
		dest: AudioNodeLike,
		startAt: number,
		first: boolean,
	): void {
		const buf = this.bank.get(this.url)
		if (!buf) return
		const dur = Math.max(1, buf.duration / this.currentRate)
		const fade = Math.min(this.overlapSec, dur * 0.35)
		const endAt = startAt + dur

		const src = ctx.createBufferSource()
		src.buffer = buf
		src.loop = false
		src.playbackRate.value = this.currentRate

		const g = ctx.createGain()
		if (g.gain.setValueAtTime && g.gain.linearRampToValueAtTime) {
			if (first) {
				g.gain.setValueAtTime(1, startAt)
			} else {
				g.gain.setValueAtTime(0.0001, startAt)
				g.gain.linearRampToValueAtTime(1, startAt + fade)
			}
			g.gain.setValueAtTime(1, Math.max(startAt + fade, endAt - fade))
			g.gain.linearRampToValueAtTime(0.0001, endAt)
		} else {
			g.gain.value = 1
		}

		src.connect(g)
		g.connect(dest)

		let stopped = false
		const stop = () => {
			if (stopped) return
			stopped = true
			src.onended = null
			try {
				src.stop()
			} catch {
				// 已結束
			}
			try {
				src.disconnect?.()
				g.disconnect?.()
			} catch {
				// 已斷開
			}
		}
		src.onended = () => {
			stop()
			this.segments = this.segments.filter((x) => x.src !== src)
		}
		src.start(startAt)

		this.segments.push({ src, gain: g, startAt, endAt, stop })
		this.nextStartAt = endAt - fade
	}
}

/** 一個場景的環境聲抽象基底：持續底層＋不定時零星聲；支援淡入、淡出、換階段與抽空 */
export abstract class Ambience {
	abstract readonly id: string
	abstract readonly label: string

	protected stage = 'default'
	protected windForce = 0
	protected active = false
	protected disposed = false

	protected constructor(
		protected readonly env: AudioEnv,
		protected readonly bank: BufferBank,
		protected readonly pool: VoicePool,
	) {}

	/** 此環境聲用到的所有音檔路徑（選定場景後才載入） */
	abstract files(): readonly string[]

	/** 供試聽頁與測試查詢零星事件清單 */
	abstract cueList(): readonly SporadicCueSpec[]

	/** 供試聽頁與測試查詢可用階段清單 */
	abstract stageList(): readonly string[]

	load(): Promise<void> {
		return this.bank.load(this.files())
	}

	get currentStage(): string {
		return this.stage
	}

	get currentWind(): number {
		return this.windForce
	}

	get isPlaying(): boolean {
		return this.active && !this.disposed
	}

	abstract fadeIn(durationSec?: number): Promise<void>
	abstract fadeOut(durationSec?: number): void
	abstract setStage(stage: string): void
	abstract setSignal(signals: AmbienceSignals): void
	/** 瞬間抽空環境聲（例如靜默招式後），維持 holdMs 再以 recoverMs 緩慢回升 */
	abstract vacuum(holdMs?: number, recoverMs?: number): void
	/** 立即試播指定的零星聲音 */
	abstract triggerCue(cueId: string): boolean
	/** 推進排程（秒）。播放中自己會走，外面不必每幀呼叫，否則會快一倍 */
	abstract step(dtSec: number): void
	/** 同步靜音或解鎖狀態 */
	abstract sync(): void
	/** 停止一切發聲並釋放所有音訊節點 */
	abstract dispose(): void
}

/** 資料驅動的多層環境聲：子類別或資料表只需提供底層、零星表、階段覆寫與風力曲線 */
export class LayeredAmbience extends Ambience {
	readonly id: string
	readonly label: string

	private readonly bed: CrossfadeBed
	private readonly nextDue = new Map<string, number>()
	private readonly lastVariant = new Map<string, number>()
	private masterBus: GainNodeLike | null = null
	private duckBus: GainNodeLike | null = null
	private bedBus: GainNodeLike | null = null
	private bedFilter: BiquadFilterLike | null = null
	private fadeOutTimer: ReturnType<typeof setTimeout> | null = null
	private pumpTimer: ReturnType<typeof setInterval> | null = null
	private vacuumHoldSec = 0
	private vacuumRecoverSec = 0
	private vacuumGain = 1
	private elapsedSec = 0
	private idle: readonly string[] = []

	constructor(
		env: AudioEnv,
		bank: BufferBank,
		pool: VoicePool,
		protected readonly spec: LayeredAmbienceSpec,
	) {
		super(env, bank, pool)
		this.id = spec.id
		this.label = spec.label
		this.stage = spec.defaultStage ?? 'default'
		this.bed = new CrossfadeBed(env, bank, spec.bedUrl, spec.crossfadeSec ?? 2.4)
	}

	files(): readonly string[] {
		const set = new Set<string>([this.spec.bedUrl])
		for (const c of this.spec.cues) {
			for (const f of filesOfLayers(c.layers)) set.add(f)
		}
		return [...set]
	}

	cueList(): readonly SporadicCueSpec[] {
		return this.spec.cues
	}

	stageList(): readonly string[] {
		const keys = Object.keys(this.spec.stages ?? {})
		return keys.length ? keys : [this.stage]
	}

	/** 目前底層重疊中的段落數（測試驗證雙段交疊與釋放） */
	get activeBedSegments(): number {
		return this.bed.activeSegmentCount
	}

	/** 目前底層目標音量與濾波頻率（供除錯與測試檢驗） */
	get currentBedGain(): number {
		return this.bedBus?.gain.value ?? this.targetBedGain()
	}

	get currentLowpassHz(): number {
		return this.bedFilter?.frequency.value ?? this.targetLowpassHz()
	}

	async fadeIn(durationSec = 1.4): Promise<void> {
		if (this.disposed) return
		this.clearFadeOutTimer()
		this.active = true
		await this.load()
		if (!this.active || this.disposed) return
		this.resetCueSchedule()
		this.ensureGraph(true, durationSec)
		this.startInternalPump()
	}

	fadeOut(durationSec = 1.0): void {
		if (!this.active) return
		this.active = false
		this.stopInternalPump()
		const ctx = this.env.getCtx()
		if (!ctx || !this.masterBus || durationSec <= 0) {
			this.teardownGraph()
			return
		}
		rampParam(this.masterBus.gain, 0.0001, ctx.currentTime, durationSec)
		this.clearFadeOutTimer()
		this.fadeOutTimer = setTimeout(
			() => {
				this.fadeOutTimer = null
				if (!this.active) this.teardownGraph()
			},
			Math.max(20, Math.round(durationSec * 1000) + 40),
		)
	}

	setStage(stage: string): void {
		if (this.stage === stage) return
		this.stage = stage
		this.applyMixTargets(0.45)
	}

	/** 現在用哪一份混音：停著的動力優先，再來才是階段 */
	private get mix(): AmbienceStageOverride | undefined {
		const stopped = this.idle.find((id) => this.spec.idle?.[id])
		return stopped ? this.spec.idle![stopped] : this.spec.stages?.[this.stage]
	}

	setSignal(signals: AmbienceSignals): void {
		let dirty = false
		if (signals.idle !== undefined && signals.idle.join() !== this.idle.join()) {
			this.idle = [...signals.idle]
			dirty = true
		}
		if (signals.stage !== undefined && signals.stage !== this.stage) {
			this.stage = signals.stage
			dirty = true
		}
		if (signals.wind !== undefined && signals.wind !== this.windForce) {
			this.windForce = Math.max(0, signals.wind)
			dirty = true
		}
		if (dirty) this.applyMixTargets(0.28)
	}

	vacuum(holdMs = 2400, recoverMs = 4000): void {
		this.vacuumGain = 0.0001
		this.vacuumHoldSec = Math.max(0, holdMs / 1000)
		this.vacuumRecoverSec = Math.max(0.1, recoverMs / 1000)
		// 連正在響的零星環境音一起切斷，確保瞬間完全抽空
		this.pool.stopByTag(`amb:${this.id}`)
		const ctx = this.env.getCtx()
		if (ctx && this.duckBus) rampParam(this.duckBus.gain, 0.0001, ctx.currentTime, 0.06)
	}

	triggerCue(cueId: string): boolean {
		const cue = this.spec.cues.find((c) => c.id === cueId)
		if (!cue || !this.env.enabled()) return false
		const ctx = this.env.getCtx()
		if (!ctx || ctx.state === 'suspended') return false
		this.ensureGraph(false, 0)
		if (!this.duckBus) return false
		return this.playCue(cue)
	}

	step(dtSec: number): void {
		if (!this.active || this.disposed) return
		const dt = Math.max(0, Math.min(2, dtSec))
		this.elapsedSec += dt
		this.stepVacuum(dt)

		if (!this.env.enabled() || this.env.doc?.hidden) return
		const ctx = this.env.getCtx()
		if (!ctx || ctx.state === 'suspended') return
		this.ensureGraph(false, 0.3)
		if (this.bedFilter || this.bedBus) {
			this.bed.pump((this.bedFilter ?? this.bedBus)!)
		}

		// 抽空期間不觸發新的零星環境音
		if (this.vacuumGain < 0.25) return

		const rand = this.env.random ?? Math.random
		const stageCfg = this.mix
		const windScale = this.windIntervalScale()

		for (const cue of this.spec.cues) {
			const over = stageCfg?.cues?.[cue.id]
			if (over?.enabled === false) continue
			const range = over?.every ?? cue.every
			let due = this.nextDue.get(cue.id)
			if (due === undefined) {
				due = this.elapsedSec + this.pickInterval(range, windScale, rand)
				this.nextDue.set(cue.id, due)
				continue
			}
			if (this.elapsedSec >= due) {
				this.playCue(cue, over?.gain ?? 1)
				this.nextDue.set(cue.id, this.elapsedSec + this.pickInterval(range, windScale, rand))
			}
		}
	}

	sync(): void {
		if (this.disposed) return
		if (!this.active || !this.env.enabled() || this.env.doc?.hidden) {
			this.bed.stop()
			this.pool.stopByTag(`amb:${this.id}`)
			return
		}
		const ctx = this.env.getCtx()
		if (!ctx || ctx.state === 'suspended') return
		this.ensureGraph(false, 0.4)
		if (this.bed.activeSegmentCount === 0 && (this.bedFilter || this.bedBus)) {
			this.bed.start((this.bedFilter ?? this.bedBus)!, this.targetBedRate())
		}
	}

	dispose(): void {
		if (this.disposed) return
		this.disposed = true
		this.active = false
		this.clearFadeOutTimer()
		this.stopInternalPump()
		this.teardownGraph()
	}

	private ensureGraph(initialFade: boolean, fadeSec: number): void {
		const ctx = this.env.getCtx()
		if (!ctx || !this.env.enabled() || ctx.state === 'suspended') return
		if (!this.masterBus) {
			this.masterBus = ctx.createGain()
			this.duckBus = ctx.createGain()
			this.bedBus = ctx.createGain()
			this.duckBus.gain.value = this.vacuumGain
			this.bedBus.gain.value = this.targetBedGain()
			if (ctx.createBiquadFilter) {
				this.bedFilter = ctx.createBiquadFilter()
				this.bedFilter.type = 'lowpass'
				this.bedFilter.frequency.value = this.targetLowpassHz()
				this.bedFilter.Q.value = 0.7
				this.bedFilter.connect(this.bedBus)
			}
			this.bedBus.connect(this.duckBus)
			this.duckBus.connect(this.masterBus)
			this.masterBus.connect(ctx.destination)

			if (fadeSec > 0) {
				this.masterBus.gain.value = 0.0001
				rampParam(this.masterBus.gain, 1, ctx.currentTime, fadeSec)
			} else {
				this.masterBus.gain.value = 1
			}
		} else if (initialFade && fadeSec > 0) {
			rampParam(this.masterBus.gain, 1, ctx.currentTime, fadeSec)
		}
		if (this.bed.activeSegmentCount === 0) {
			this.bed.start((this.bedFilter ?? this.bedBus)!, this.targetBedRate())
		}
		this.applyMixTargets(0.2)
	}

	private applyMixTargets(tcSec: number): void {
		const ctx = this.env.getCtx()
		if (!ctx) return
		const now = ctx.currentTime
		if (this.bedBus) targetParam(this.bedBus.gain, this.targetBedGain(), now, tcSec)
		if (this.bedFilter) targetParam(this.bedFilter.frequency, this.targetLowpassHz(), now, tcSec)
		this.bed.setRate(this.targetBedRate())
	}

	private targetBedGain(): number {
		const base = this.spec.bedGain ?? 1
		const stageMult = this.mix?.bedGain ?? 1
		const w = this.spec.wind
		if (!w) return base * stageMult
		const k = Math.max(0, Math.min(1, this.windForce / Math.max(0.01, w.refForce)))
		const windMult = w.gainRange[0] + (w.gainRange[1] - w.gainRange[0]) * k
		return base * stageMult * windMult
	}

	private targetLowpassHz(): number {
		const stageHz = this.mix?.lowpassHz
		const baseHz = stageHz ?? this.spec.lowpassHz ?? 4000
		const w = this.spec.wind
		if (!w) return baseHz
		const k = Math.max(0, Math.min(1, this.windForce / Math.max(0.01, w.refForce)))
		const windHz = w.lowpassRange[0] + (w.lowpassRange[1] - w.lowpassRange[0]) * k
		return stageHz ? Math.min(stageHz, windHz) : windHz
	}

	private targetBedRate(): number {
		const base = this.mix?.rate ?? 1
		const w = this.spec.wind
		if (!w?.rateRange) return base
		const k = Math.max(0, Math.min(1, this.windForce / Math.max(0.01, w.refForce)))
		return base * (w.rateRange[0] + (w.rateRange[1] - w.rateRange[0]) * k)
	}

	private windIntervalScale(): number {
		const w = this.spec.wind
		if (!w?.cueIntervalScaleAtMax) return 1
		const k = Math.max(0, Math.min(1, this.windForce / Math.max(0.01, w.refForce)))
		return 1 + (w.cueIntervalScaleAtMax - 1) * k
	}

	private stepVacuum(dt: number): void {
		if (this.vacuumGain >= 1) return
		if (this.vacuumHoldSec > 0) {
			this.vacuumHoldSec = Math.max(0, this.vacuumHoldSec - dt)
			return
		}
		this.vacuumGain = Math.min(1, this.vacuumGain + dt / this.vacuumRecoverSec)
		const ctx = this.env.getCtx()
		if (ctx && this.duckBus) {
			this.duckBus.gain.value = this.vacuumGain
		}
	}

	private playCue(cue: SporadicCueSpec, stageGain = 1): boolean {
		const ctx = this.env.getCtx()
		if (!ctx || !this.duckBus) return false
		const rand = this.env.random ?? Math.random
		const pan = cue.panSpread ? (rand() * 2 - 1) * cue.panSpread : 0
		const cueGain = (cue.gain ?? 1) * stageGain
		let spawned = false
		cue.layers.forEach((l, idx) => {
			const url = `/sfx/${this.pickVariant(`${cue.id}:${idx}`, l, rand)}.wav`
			const v = this.pool.spawn({
				url,
				dest: this.duckBus!,
				when: ctx.currentTime + (l.at ?? 0),
				gain: l.gain * cueGain,
				rate: (l.rate ?? 1) * (0.96 + rand() * 0.08),
				pan,
				lowpassHz: cue.lowpassHz,
				priority: 0,
				tag: `amb:${this.id}`,
			})
			if (v) spawned = true
		})
		return spawned
	}

	private pickVariant(key: string, l: LayerSpec, rand: () => number): string {
		let i = Math.floor(rand() * l.n)
		const prev = this.lastVariant.get(key)
		if (l.n > 1 && i === prev) i = (i + 1) % l.n
		this.lastVariant.set(key, i)
		return `${l.pick}_${i + 1}`
	}

	private pickInterval(
		range: readonly [number, number],
		scale: number,
		rand: () => number,
	): number {
		const span = Math.max(0.2, range[0] + rand() * Math.max(0, range[1] - range[0]))
		return Math.max(0.4, span * scale)
	}

	private resetCueSchedule(): void {
		this.nextDue.clear()
		const rand = this.env.random ?? Math.random
		const scale = this.windIntervalScale()
		for (const c of this.spec.cues) {
			// 初次進場先給稍短的隨機等待，不必苦等一整輪
			const wait = this.pickInterval(c.every, scale, rand) * 0.65
			this.nextDue.set(c.id, this.elapsedSec + wait)
		}
	}

	private startInternalPump(): void {
		if (this.pumpTimer) return
		this.pumpTimer = setInterval(() => this.step(0.25), 250)
		// Node 測試中不阻擋程序退出
		;(this.pumpTimer as { unref?: () => void }).unref?.()
	}

	private stopInternalPump(): void {
		if (!this.pumpTimer) return
		clearInterval(this.pumpTimer)
		this.pumpTimer = null
	}

	private clearFadeOutTimer(): void {
		if (!this.fadeOutTimer) return
		clearTimeout(this.fadeOutTimer)
		this.fadeOutTimer = null
	}

	private teardownGraph(): void {
		this.bed.stop()
		this.pool.stopByTag(`amb:${this.id}`)
		for (const node of [this.bedFilter, this.bedBus, this.duckBus, this.masterBus]) {
			try {
				node?.disconnect?.()
			} catch {
				// 已斷開
			}
		}
		this.bedFilter = null
		this.bedBus = null
		this.duckBus = null
		this.masterBus = null
	}
}
