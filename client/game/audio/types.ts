// 音訊介面、發聲數上限與依需載入池。核心不認得任何場景或魔王。

export interface ParamLike {
	value: number
	setValueAtTime?(v: number, t: number): void
	linearRampToValueAtTime?(v: number, t: number): void
	setTargetAtTime?(v: number, t: number, timeConstant: number): void
	cancelScheduledValues?(t: number): void
}

export interface AudioNodeLike {
	connect(dest: unknown): unknown
	disconnect?(): void
}

export interface GainNodeLike extends AudioNodeLike {
	gain: ParamLike
}

export interface BiquadFilterLike extends AudioNodeLike {
	type: BiquadFilterType
	frequency: ParamLike
	Q: ParamLike
}

export interface StereoPannerLike extends AudioNodeLike {
	pan: ParamLike
}

export interface AudioBufferLike {
	readonly duration: number
}

export interface BufferSourceLike extends AudioNodeLike {
	buffer: AudioBufferLike | null
	loop?: boolean
	playbackRate: ParamLike
	onended: (() => void) | null
	start(when?: number, offset?: number, duration?: number): void
	stop(when?: number): void
}

export interface AudioCtxLike {
	readonly currentTime: number
	readonly state?: string
	readonly destination: unknown
	resume?(): Promise<unknown>
	createGain(): GainNodeLike
	createBufferSource(): BufferSourceLike
	createBiquadFilter?(): BiquadFilterLike
	createStereoPanner?(): StereoPannerLike
	createDynamicsCompressor?(): AudioNodeLike
	decodeAudioData(data: ArrayBuffer): Promise<AudioBufferLike>
}

export interface DocLike {
	readonly hidden?: boolean
	addEventListener(type: string, fn: () => void): void
	removeEventListener?(type: string, fn: () => void): void
}

export interface FetchResponseLike {
	readonly ok: boolean
	arrayBuffer(): Promise<ArrayBuffer>
}

export interface AudioEnv {
	getCtx(): AudioCtxLike | null
	enabled(): boolean
	fetch(url: string): Promise<FetchResponseLike>
	doc?: DocLike
	random?: () => number
	/** 同時發聲上限（含零星環境音與魔王短音） */
	maxVoices?: number
}

/** 與 sound.js RECIPES 相容的單層取樣定義 */
export interface LayerSpec {
	readonly pick: string
	readonly n: number
	readonly gain: number
	readonly at?: number
	readonly rate?: number
}

export const L = (pick: string, n: number, gain: number, at = 0, rate = 1): LayerSpec => ({
	pick,
	n,
	gain,
	at,
	rate,
})

/** 從分層展開實際 WAV 路徑（/sfx/<name>.wav） */
export function filesOfLayers(layers: readonly LayerSpec[]): string[] {
	const out = new Set<string>()
	for (const l of layers) {
		for (let i = 1; i <= l.n; i++) out.add(`/sfx/${l.pick}_${i}.wav`)
	}
	return [...out]
}

/** 音訊參數平滑設定（測試環境缺自動化方法時直接寫 value） */
export function rampParam(p: ParamLike, to: number, now: number, durSec: number): void {
	p.cancelScheduledValues?.(now)
	if (durSec <= 0 || !p.linearRampToValueAtTime || !p.setValueAtTime) {
		p.value = to
		return
	}
	p.setValueAtTime(p.value, now)
	p.linearRampToValueAtTime(to, now + durSec)
}

export function targetParam(p: ParamLike, to: number, now: number, tcSec: number): void {
	p.cancelScheduledValues?.(now)
	if (tcSec <= 0 || !p.setTargetAtTime) {
		p.value = to
		return
	}
	p.setTargetAtTime(to, now, tcSec)
}

/** 依需載入與快取音訊緩衝區：同一路徑只抓一次 */
export class BufferBank {
	private readonly buffers = new Map<string, AudioBufferLike>()
	private readonly inflight = new Map<string, Promise<void>>()

	constructor(private readonly env: Pick<AudioEnv, 'getCtx' | 'fetch'>) {}

	has(url: string): boolean {
		return this.buffers.has(url)
	}

	get(url: string): AudioBufferLike | undefined {
		return this.buffers.get(url)
	}

	load(urls: readonly string[]): Promise<void> {
		const ctx = this.env.getCtx()
		if (!ctx) return Promise.resolve()
		const unique = [...new Set(urls)]
		return Promise.all(unique.map((u) => this.fetchOne(ctx, u))).then(() => {})
	}

	/** 供測試檢驗目前已請求過哪些檔案 */
	loadedUrls(): string[] {
		return [...this.buffers.keys()]
	}

	private fetchOne(ctx: AudioCtxLike, url: string): Promise<void> {
		if (this.buffers.has(url)) return Promise.resolve()
		const pending = this.inflight.get(url)
		if (pending) return pending
		const job = (async () => {
			try {
				const r = await this.env.fetch(url)
				if (r.ok) {
					const buf = await ctx.decodeAudioData(await r.arrayBuffer())
					this.buffers.set(url, buf)
				}
			} catch {
				// 缺檔時安全略過，由上層退回
			} finally {
				this.inflight.delete(url)
			}
		})()
		this.inflight.set(url, job)
		return job
	}
}

export interface ActiveVoice {
	readonly id: number
	readonly priority: number
	readonly startedAt: number
	readonly endsAt: number
	stop(): void
}

export interface SpawnOptions {
	url: string
	dest: AudioNodeLike
	when?: number
	gain?: number
	rate?: number
	pan?: number
	lowpassHz?: number
	priority?: number
	tag?: string
}

export const DEFAULT_MAX_VOICES = 24

/** 同時發聲池：限制上限、結束或切場時確實斷開節點 */
export class VoicePool {
	private readonly active = new Map<number, ActiveVoice & { tag?: string }>()
	private nextId = 1

	constructor(
		private readonly env: AudioEnv,
		private readonly bank: BufferBank,
		public readonly maxVoices = env.maxVoices ?? DEFAULT_MAX_VOICES,
	) {}

	get activeCount(): number {
		this.pruneExpired()
		return this.active.size
	}

	/** 清理已超過結束時刻但測試環境未觸發 onended 的節點 */
	pruneExpired(): void {
		const ctx = this.env.getCtx()
		if (!ctx) return
		const now = ctx.currentTime
		for (const [id, v] of this.active) {
			if (now >= v.endsAt + 0.05) {
				v.stop()
				this.active.delete(id)
			}
		}
	}

	spawn(opts: SpawnOptions): ActiveVoice | null {
		if (!this.env.enabled()) return null
		const ctx = this.env.getCtx()
		if (!ctx || ctx.state === 'suspended') return null
		const buf = this.bank.get(opts.url)
		if (!buf) return null

		this.pruneExpired()
		const priority = opts.priority ?? 1
		if (this.active.size >= this.maxVoices) {
			if (!this.evictOne(priority)) return null
		}

		const id = this.nextId++
		const now = ctx.currentTime
		const startAt = Math.max(now, opts.when ?? now)
		const rate = Math.max(0.25, opts.rate ?? 1)
		const dur = (buf.duration || 0.6) / rate
		const src = ctx.createBufferSource()
		src.buffer = buf
		src.loop = false
		src.playbackRate.value = rate

		const chain: AudioNodeLike[] = [src]
		if (opts.lowpassHz && ctx.createBiquadFilter) {
			const f = ctx.createBiquadFilter()
			f.type = 'lowpass'
			f.frequency.value = opts.lowpassHz
			f.Q.value = 0.7
			chain[chain.length - 1].connect(f)
			chain.push(f)
		}
		if (opts.pan && ctx.createStereoPanner) {
			const p = ctx.createStereoPanner()
			p.pan.value = Math.max(-1, Math.min(1, opts.pan))
			chain[chain.length - 1].connect(p)
			chain.push(p)
		}
		const g = ctx.createGain()
		g.gain.value = opts.gain ?? 1
		chain[chain.length - 1].connect(g)
		chain.push(g)
		g.connect(opts.dest)

		let cleaned = false
		const cleanup = (stopSrc: boolean) => {
			if (cleaned) return
			cleaned = true
			this.active.delete(id)
			src.onended = null
			if (stopSrc) {
				try {
					src.stop()
				} catch {
					// 已停止
				}
			}
			for (const node of chain) {
				try {
					node.disconnect?.()
				} catch {
					// 已斷開
				}
			}
		}
		src.onended = () => cleanup(false)
		src.start(startAt)

		const handle: ActiveVoice & { tag?: string } = {
			id,
			priority,
			startedAt: startAt,
			endsAt: startAt + dur,
			tag: opts.tag,
			stop: () => cleanup(true),
		}
		this.active.set(id, handle)
		return handle
	}

	stopByTag(tag: string): void {
		for (const v of [...this.active.values()]) {
			if (v.tag === tag) v.stop()
		}
	}

	stopAll(): void {
		for (const v of [...this.active.values()]) v.stop()
		this.active.clear()
	}

	private evictOne(incomingPriority: number): boolean {
		let victim: (ActiveVoice & { tag?: string }) | null = null
		for (const v of this.active.values()) {
			if (v.priority > incomingPriority) continue
			if (
				!victim ||
				v.priority < victim.priority ||
				(v.priority === victim.priority && v.startedAt < victim.startedAt)
			) {
				victim = v
			}
		}
		if (!victim) return false
		victim.stop()
		return true
	}
}

/** 瀏覽器首次互動解鎖：未點擊前保持待命，點擊後自動 resume 並通知回呼 */
export class AudioUnlocker {
	private bound = false
	private readonly listeners = new Set<() => void>()
	private readonly handler = () => this.tryUnlock()

	constructor(private readonly env: Pick<AudioEnv, 'getCtx' | 'doc' | 'enabled'>) {
		this.bind()
	}

	get unlocked(): boolean {
		const ctx = this.env.getCtx()
		return !!ctx && ctx.state !== 'suspended'
	}

	onUnlock(fn: () => void): () => void {
		this.listeners.add(fn)
		return () => this.listeners.delete(fn)
	}

	tryUnlock(): void {
		if (!this.env.enabled()) return
		// 切到別的分頁：讓環境聲自己停下來
		if (this.env.doc?.hidden) return this.notify()
		const ctx = this.env.getCtx()
		if (!ctx) return
		if (ctx.state === 'suspended') {
			ctx
				.resume?.()
				.then(() => {
					if (ctx.state !== 'suspended') this.notify()
				})
				.catch(() => {})
			if (ctx.state !== 'suspended') this.notify()
		} else {
			this.notify()
		}
	}

	dispose(): void {
		if (this.bound && this.env.doc?.removeEventListener) {
			for (const t of ['pointerdown', 'pointerup', 'keydown', 'visibilitychange']) {
				this.env.doc.removeEventListener(t, this.handler)
			}
		}
		this.bound = false
		this.listeners.clear()
	}

	private bind(): void {
		if (this.bound || !this.env.doc) return
		this.bound = true
		for (const t of ['pointerdown', 'pointerup', 'keydown', 'visibilitychange']) {
			this.env.doc.addEventListener(t, this.handler)
		}
	}

	private notify(): void {
		for (const fn of [...this.listeners]) fn()
	}
}
