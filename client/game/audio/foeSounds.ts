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
	/** 每一個敵人的節拍：響到第幾下、離下一下還有多久 */
	private readonly beats = new Map<string, { n: number; left: number }>()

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

	/** 每幀呼叫。waiting：正在等著出手的敵人，burn 是等掉了幾成；不在裡面的就停，下次從頭數 */
	step(dtMs: number, waiting: readonly { foe: string; stage: number; burn: number }[]): void {
		for (const foe of [...this.beats.keys()])
			if (!waiting.some((w) => w.foe === foe)) this.beats.delete(foe)
		for (const { foe, stage, burn } of waiting) {
			const voice = this.voice(foe),
				pulse = voice?.pulseAt(stage)
			if (!voice || !pulse) {
				this.beats.delete(foe)
				continue
			}
			const b = this.beats.get(foe) ?? { n: 0, left: 0 },
				[slow, fast] = pulse.every
			b.left -= dtMs
			if (b.left <= 0) {
				voice.playPulse(b.n++)
				b.left = slow + (fast - slow) * Math.max(0, Math.min(1, burn))
			}
			this.beats.set(foe, b)
		}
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
