// 教學的課程。每一課只練一件事，先示範（時間會停在該按的瞬間），再用實際速度做一次；沒做到就回到示範。
// 房間只記「第幾課、是不是示範」，課程本身沒有狀態。新的一課＝新的子類別或新的一筆，規則核心不用改。
import type { Vec } from './arena.js'
import type { PropState } from './props.js'
import type { Flasks } from './sources.js'
import type { StatusId } from './status.js'
import type { Element, Surface } from './surfaces.js'

export type DefenseMode = 'parry' | 'dodge'

export interface LessonState {
	step: number
	guided: boolean
	/** 示範時地上亮起來的落點 */
	goal?: Vec
	/** 該拿起哪一種元素丟過去；用完了就是 end */
	cue?: Element | 'end'
}
/** 出題時看得到的局勢 */
export interface LessonView {
	me: Vec & { uid: string; spells: readonly Element[] }
	boss: Vec
	/** 腳邊的半徑 */
	foot: number
	mate?: Vec
	/** 魔王身上沾著什麼 */
	coats: readonly Surface['kind'][]
	/** 魔王正凍著 */
	iced: boolean
	/** 走得到的地方，附花費，由近到遠 */
	spots(): readonly (Vec & { cost: number })[]
	/** 站在這裡，兩個預告範圍裡會不會被打到；有沒有東西替他擋 */
	danger(at: Vec): { inside: boolean; covered: boolean }
	flank(at: Vec): boolean
	/** 打得到魔王 */
	reach(at: Vec): boolean
}
/** 出題前先擺好的場面；沒寫的就維持原樣 */
export interface LessonScene {
	props?: PropState[]
	surfaces?: { kind: Element; x: number; z: number }[]
	facing?: -1 | 0 | 1
	/** 魔王身上先沾著什麼；null 是擦乾淨 */
	coat?: StatusId | null
	/** 隊友倒在哪裡 */
	fallen?: Vec
}
/** 一課裡評量的時機：做完一個動作，或魔王揮完 */
export type Beat = 'step' | 'swing'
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
	beat: Beat
	/** 剛做的操作 */
	kind: string
	at: Vec
	goal?: Vec
	flank: boolean
	/** 揮的時候人在範圍裡 */
	inside: boolean
	/** 有東西替他擋下 */
	covered: boolean
	rescued: boolean
	/** 魔王身上燒著油火 */
	scorched: boolean
	/** 魔王因為凍住少打一段 */
	frozen: boolean
	/** 魔王身上還沾著東西 */
	coated: boolean
}

export abstract class Lesson {
	constructor(readonly id: string) {}
	/** 輪到誰：act 是玩家出手，guard 是魔王出手 */
	abstract readonly side: 'act' | 'guard' | 'field'
	readonly script: LessonScript | null = null
	/** 這一遍照哪一份演 */
	scriptFor(_guided: boolean): LessonScript | null {
		return this.script
	}
	/** 站到落點之後，靠哪個操作收尾；示範時會亮起來 */
	readonly finish: 'end' | 'act' | 'cast' | null = null
	/** 只做一遍，不分示範與實做 */
	readonly once: boolean = false
	/** 防守時收哪幾種按鍵 */
	readonly modes: readonly DefenseMode[] = []
	/** 這一課收不收這個操作；沒列進來的一律拒絕 */
	abstract allows(kind: string, card?: string): boolean
	abstract learned(f: LessonFacts): boolean
	/** 學會、沒學會，或 null：還沒做完，繼續 */
	verdict(f: LessonFacts): boolean | null {
		return this.learned(f)
	}
	/** 出題前擺場 */
	scene(_v: LessonView, _guided: boolean): LessonScene {
		return {}
	}
	/** 每做一步就重新指路；其他課的落點整回合不變 */
	readonly live: boolean = false
	/** 這一課發的瓶子；null 是照自己帶的 */
	kit(_v: LessonView): Flasks | null {
		return null
	}
	/** 現在該丟哪一種元素 */
	cue(_v: LessonView, _guided: boolean): Element | undefined {
		return undefined
	}
	/** 擺好、預告也出來之後，示範時要亮的落點 */
	goal(_v: LessonView, _guided: boolean): Vec | undefined {
		return undefined
	}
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
	if (!ok) return { step: at.step, guided: true }
	if (at.guided && !list[at.step].once) return { step: at.step, guided: false }
	return at.step + 1 < list.length ? { step: at.step + 1, guided: true } : null
}
const turns = (l: Lesson): number => (l.once ? 1 : 2)
/** 走完多少，0～1；畫面上就是守衛剩下的血 */
export const lessonProgress = (list: readonly Lesson[], at: LessonState): number =>
	(list.slice(0, at.step).reduce((n, l) => n + turns(l), 0) + (at.guided ? 0 : 1)) /
	list.reduce((n, l) => n + turns(l), 0)
