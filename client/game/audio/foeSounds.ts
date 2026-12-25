// 把一招的時間軸接到各隻敵人的聲音。只播專屬音；沒有專屬音的回 false，由呼叫端維持原本的共用音。
import type { StageAudio } from './director.js'
import type { BossLifeEvent, MovePhase, VoicePlayOptions } from './voice.js'

export interface Strike {
	/** 場上哪一個敵人 */
	readonly foe: string
	readonly id: string
	readonly hits: readonly number[]
}

/** 自己那一段落地時讓開一點，格擋與受傷的聲音才聽得清楚 */
const ASIDE = 0.55

export class FoeSounds {
	constructor(
		private readonly audio: Pick<StageAudio, 'voiceOf'>,
		/** 場上的敵人是哪一種 */
		private readonly kindOf: (foe: string) => string | undefined,
	) {}

	charge(s: Strike): boolean {
		return this.move(s, 'charge', { hitOffsetsMs: s.hits })
	}

	/** 抬手。假動作也要呼叫，不然少了這一聲就聽得出是假的 */
	release(s: Strike, hitIndex: number): boolean {
		return this.move(s, 'release', { hitOffsetsMs: s.hits, hitIndex })
	}

	land(s: Strike, hitIndex: number, mine: boolean): boolean {
		return this.move(s, 'land', { hitOffsetsMs: s.hits, hitIndex, gain: mine ? ASIDE : 1 })
	}

	event(foe: string, event: BossLifeEvent): boolean {
		const voice = this.voice(foe)
		return voice?.resolveEvent(event).mode === 'custom' && voice.playEvent(event)
	}

	private move(s: Strike, phase: MovePhase, opts: VoicePlayOptions): boolean {
		const voice = this.voice(s.foe)
		return (
			voice?.resolveMove(s.id, phase).mode === 'custom' && voice.playMovePhase(s.id, phase, opts)
		)
	}

	private voice(foe: string) {
		const kind = this.kindOf(foe)
		return kind ? this.audio.voiceOf(kind) : null
	}
}
