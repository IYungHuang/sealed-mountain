// 場景音訊總管：按選定的遭遇戰依需載入 Ambience 與各敵人 Voice，統一管理解鎖、靜音、換場釋放與發聲上限。
// 核心只透過登記表查詢介面，不含任何關卡或魔王的名字。
import type { Ambience, AmbienceSignals } from './ambience.js'
import { createAmbience } from './stages.js'
import { type AudioEnv, AudioUnlocker, BufferBank, DEFAULT_MAX_VOICES, VoicePool } from './types.js'
import type { Voice } from './voice.js'
import { createVoice } from './voices.js'

export interface EnterStageOptions {
	readonly stageId: string
	readonly foeIds: readonly string[]
	readonly fadeSec?: number
	readonly initialSignals?: AmbienceSignals
}

export class StageAudio {
	readonly bank: BufferBank
	readonly pool: VoicePool

	private readonly unlocker: AudioUnlocker
	private readonly env: AudioEnv
	private muted = false
	private currentStageId: string | null = null
	private ambience: Ambience | null = null
	private readonly voices = new Map<string, Voice>()
	private enterToken = 0
	private disposed = false

	constructor(baseEnv: AudioEnv) {
		this.env = {
			...baseEnv,
			enabled: () => !this.muted && baseEnv.enabled(),
		}
		this.bank = new BufferBank(this.env)
		this.pool = new VoicePool(this.env, this.bank, baseEnv.maxVoices ?? DEFAULT_MAX_VOICES)
		this.unlocker = new AudioUnlocker(this.env)
		this.unlocker.onUnlock(() => this.ambience?.sync())
	}

	get stageId(): string | null {
		return this.currentStageId
	}

	get currentAmbience(): Ambience | null {
		return this.ambience
	}

	get isMuted(): boolean {
		return this.muted
	}

	voiceOf(foeId: string): Voice | null {
		return this.voices.get(foeId) ?? null
	}

	/** 進入或切換遭遇戰：先停止並釋放舊場景與舊魔王節點，再只載入新場景需要的音檔 */
	async enter(opts: EnterStageOptions): Promise<void> {
		if (this.disposed) return
		const token = ++this.enterToken
		this.releaseCurrent()

		this.currentStageId = opts.stageId
		const amb = createAmbience(opts.stageId, this.env, this.bank, this.pool)
		this.ambience = amb
		if (amb && opts.initialSignals) amb.setSignal(opts.initialSignals)

		const uniqueFoes = [...new Set(opts.foeIds)]
		for (const id of uniqueFoes) {
			const v = createVoice(id, this.env, this.bank, this.pool)
			v.bindAmbienceEffect((eff) => {
				if (eff.vacuum) {
					this.ambience?.vacuum(eff.vacuum.holdMs, eff.vacuum.recoverMs)
				}
			})
			this.voices.set(id, v)
		}

		await Promise.all([
			amb ? amb.load() : Promise.resolve(),
			...[...this.voices.values()].map((v) => v.load()),
		])

		if (this.disposed || token !== this.enterToken) return
		if (amb) await amb.fadeIn(opts.fadeSec ?? 1.2)
	}

	/** 餵入即時環境狀態（風力數值、Layout 階段名稱等） */
	setSignal(signals: AmbienceSignals): void {
		this.ambience?.setSignal(signals)
	}

	setStage(stage: string): void {
		this.ambience?.setStage(stage)
	}

	setMuted(muted: boolean): void {
		if (this.muted === muted) return
		this.muted = muted
		if (muted) {
			for (const v of this.voices.values()) v.stop()
			this.pool.stopAll()
		}
		this.ambience?.sync()
	}

	step(dtSec: number): void {
		if (this.disposed) return
		this.ambience?.step(dtSec)
		this.pool.pruneExpired()
	}

	/** 離開房間或回選關：立即停止舊聲音並釋放所有音訊節點 */
	leave(): void {
		this.enterToken++
		this.releaseCurrent()
	}

	dispose(): void {
		if (this.disposed) return
		this.disposed = true
		this.leave()
		this.unlocker.dispose()
	}

	private releaseCurrent(): void {
		for (const v of this.voices.values()) v.dispose()
		this.voices.clear()
		if (this.ambience) {
			this.ambience.dispose()
			this.ambience = null
		}
		this.pool.stopAll()
		this.currentStageId = null
	}
}
