// 玩家此刻在做什麼，決定敵人蓄力的鐘走多快。新的狀態＝新的子類別，規則核心只問 rate 與 holds。

export abstract class Pace {
	/** 鐘走多快：1 是照實際時間。alone：場上只有他一個真人 */
	abstract rate(alone: boolean): number
	/** 正在演出，敵人要等他做完才能出手；for 是已經持續多久 */
	holds(_for: number): boolean {
		return false
	}
}
/** 看著戰場想 */
class Thinking extends Pace {
	rate(): number {
		return 1
	}
}
/** 選招中：放慢，但不停 */
class Browsing extends Pace {
	rate(): number {
		return 0.5
	}
}
/** 走路、出招、反擊的演出。有上限，斷線的人不能把全場卡住 */
class Acting extends Pace {
	rate(): number {
		return 0
	}
	override holds(time: number): boolean {
		return time < ACTING_MAX_MS
	}
}
/** 切到別的視窗：一個人玩就等他，有同伴時照走 */
class Away extends Pace {
	rate(alone: boolean): number {
		return alone ? 0 : 1
	}
}
export const ACTING_MAX_MS = 8000

export const PACES = {
	think: new Thinking(),
	browse: new Browsing(),
	act: new Acting(),
	away: new Away(),
} satisfies Record<string, Pace>
export type PaceId = keyof typeof PACES
export const isPace = (v: unknown): v is PaceId => typeof v === 'string' && Object.hasOwn(PACES, v)

export interface PaceState {
	as: PaceId
	since: number
}
const THINK: PaceState = { as: 'think', since: 0 }

/** 還沒走完這回合的真人各自的狀態 → 全場的鐘走多快。有人在想就照他的；沒有真人要想就停 */
export function clockRate(
	states: readonly (PaceState | undefined)[],
	alone: boolean,
	now: number,
): number {
	return Math.max(
		0,
		...states.map((s = THINK) => {
			const pace: Pace = PACES[s.as]
			const stuck = s.as === 'act' && !pace.holds(now - s.since)
			return stuck ? 1 : pace.rate(alone)
		}),
	)
}
export const anyoneActing = (states: readonly (PaceState | undefined)[], now: number): boolean =>
	states.some((s = THINK) => (PACES[s.as] as Pace).holds(now - s.since))
