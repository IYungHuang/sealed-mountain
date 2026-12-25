// 玩家此刻在做什麼，決定敵人蓄力的鐘走多快。新的狀態＝新的子類別，規則核心只問 rate 與 holds。

export const ACTING_MAX_MS = 8000
export const LOADING_MAX_MS = 30_000

export abstract class Pace {
	/** 鐘走多快：1 是照實際時間。alone：場上只有他一個真人 */
	abstract rate(alone: boolean): number
	/** 敵人要等他多久才能出手（毫秒）；0 是不等。有上限，斷線的人不能把全場卡住 */
	readonly most: number = 0
	/** 等他的時候，全場的鐘也跟著停 */
	readonly freezes: boolean = false
	/** 還在等他；time 是已經持續多久 */
	holds(time: number): boolean {
		return time < this.most
	}
	/** 等到上限了，之後當成在想 */
	spent(time: number): boolean {
		return this.most > 0 && !this.holds(time)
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
/** 走路、出招、反擊的演出 */
class Acting extends Pace {
	override readonly most = ACTING_MAX_MS
	rate(): number {
		return 0
	}
}
/** 畫面還在載入，什麼都看不到；同伴也一起等 */
class Loading extends Pace {
	override readonly most = LOADING_MAX_MS
	override readonly freezes = true
	rate(): number {
		return 0
	}
}
/** 切到別的視窗：一個人玩就等他，有同伴時照走 */
class Away extends Pace {
	rate(alone: boolean): number {
		return alone ? 0 : 1
	}
}

export const PACES = {
	think: new Thinking(),
	browse: new Browsing(),
	act: new Acting(),
	load: new Loading(),
	away: new Away(),
} satisfies Record<string, Pace>
export type PaceId = keyof typeof PACES
export const isPace = (v: unknown): v is PaceId => typeof v === 'string' && Object.hasOwn(PACES, v)

export interface PaceState {
	as: PaceId
	since: number
}
/** 等他的時候全場的鐘停住 */
export const freezes = ({ as }: PaceState): boolean => (PACES[as] as Pace).freezes
const THINK: PaceState = { as: 'think', since: 0 }

/** 還沒走完這回合的真人各自的狀態 → 全場的鐘走多快。有人在想就照他的；沒有真人要想就停 */
export function clockRate(
	states: readonly (PaceState | undefined)[],
	alone: boolean,
	now: number,
): number {
	const waits = states.some((s = THINK) => {
		return freezes(s) && (PACES[s.as] as Pace).holds(now - s.since)
	})
	if (waits) return 0
	return Math.max(
		0,
		...states.map((s = THINK) => {
			const pace: Pace = PACES[s.as]
			return pace.spent(now - s.since) ? 1 : pace.rate(alone)
		}),
	)
}
export const anyoneActing = (states: readonly (PaceState | undefined)[], now: number): boolean =>
	states.some((s = THINK) => (PACES[s.as] as Pace).holds(now - s.since))
