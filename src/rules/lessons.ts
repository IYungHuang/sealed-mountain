// 教學的課程。每一課只練一件事，先示範（時間會停在該按的瞬間），再用實際速度做一次；沒做到就回到示範。
// 房間只記「第幾課、是不是示範」，課程本身沒有狀態。新的一課＝新的子類別或新的一筆，規則核心不用改。
export type DefenseMode = 'parry' | 'dodge'

export interface LessonState {
	step: number
	guided: boolean
}
/** 這一課魔王照著演的招式，完全不擲骰 */
export interface LessonScript {
	move: string
	tempo: 'quick' | 'even' | 'late'
	feint: boolean
}
/** 一回合結束時拿來評量的事實 */
export interface LessonFacts {
	qte: 'perfect' | 'good' | 'miss' | null
	/** 挨了幾下 */
	taken: number
	countered: boolean
	/** 對著假動作出手了 */
	fooled: boolean
}

export abstract class Lesson {
	constructor(readonly id: string) {}
	/** 輪到誰：act 是玩家出手，guard 是魔王出手 */
	abstract readonly side: 'act' | 'guard'
	readonly script: LessonScript | null = null
	/** 防守時收哪幾種按鍵 */
	readonly modes: readonly DefenseMode[] = []
	/** 這一課收不收這個操作；沒列進來的一律拒絕 */
	abstract allows(kind: string, card?: string): boolean
	abstract learned(f: LessonFacts): boolean
}

/** 選一招打出去，按準節奏 */
export class StrikeLesson extends Lesson {
	readonly side = 'act'
	constructor(
		id: string,
		readonly card: string,
	) {
		super(id)
	}
	allows(kind: string, card?: string): boolean {
		return kind === 'attack' && (card === undefined || card === this.card)
	}
	learned(f: LessonFacts): boolean {
		return f.qte === 'perfect' || f.qte === 'good'
	}
}

/** 用指定的方式把整套接下來 */
export class DefendLesson extends Lesson {
	readonly side = 'guard'
	constructor(
		id: string,
		override readonly script: LessonScript,
		override readonly modes: readonly DefenseMode[],
	) {
		super(id)
	}
	allows(kind: string): boolean {
		return kind === 'defend'
	}
	learned(f: LessonFacts): boolean {
		return f.taken === 0
	}
}

/** 忍住假動作，只接真的那幾下 */
export class FeintLesson extends DefendLesson {
	override learned(f: LessonFacts): boolean {
		return super.learned(f) && !f.fooled
	}
}

/** 整套都格擋，換到一次反擊 */
export class CounterLesson extends DefendLesson {
	override learned(f: LessonFacts): boolean {
		return f.countered
	}
}

export const firstLesson = (): LessonState => ({ step: 0, guided: true })
/** 評量之後的下一步；null 代表全部學會 */
export function nextLesson(
	list: readonly Lesson[],
	at: LessonState,
	ok: boolean,
): LessonState | null {
	if (!ok) return { ...at, guided: true }
	if (at.guided) return { ...at, guided: false }
	return at.step + 1 < list.length ? { step: at.step + 1, guided: true } : null
}
/** 走完多少，0～1；畫面上就是守衛剩下的血 */
export const lessonProgress = (list: readonly Lesson[], at: LessonState): number =>
	(at.step * 2 + (at.guided ? 0 : 1)) / (list.length * 2)
