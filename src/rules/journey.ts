// 往上爬的順序：打贏一層之後接到哪一層。核心只認得 Journey，不認得任何一關的名字。
export interface Stop {
	/** 遭遇戰的 id */
	readonly stage: string
	/** 樓層，畫面上寫的 */
	readonly floor: string
	/** 開打之前先走的一段路，見 walk/；沒有就直接到 */
	readonly way?: string
}

export abstract class Journey {
	/** 打贏 stage 之後去哪；has：這一關做好了沒有。沒有下一站是 null */
	abstract after(stage: string, has: (stage: string) => boolean): Stop | null
	/** 這一場是哪一站；不在路上是 null */
	abstract stop(stage: string): Stop | null
}

/** 照順序一站一站走；還沒做好的先跳過 */
export class Ascent extends Journey {
	constructor(readonly stops: readonly Stop[]) {
		super()
	}
	/** 從哪裡開始往上 */
	get first(): Stop {
		return this.stops[0]
	}
	stop(stage: string): Stop | null {
		return this.stops.find((s) => s.stage === stage) ?? null
	}
	after(stage: string, has: (stage: string) => boolean): Stop | null {
		const i = this.stops.findIndex((s) => s.stage === stage)
		return i < 0 ? null : (this.stops.slice(i + 1).find((s) => has(s.stage)) ?? null)
	}
}

/** 第一幕：舊地城到火門 */
const ACT_ONE: readonly Stop[] = [
	{ stage: 'oldtown', floor: '第 1～4 層' },
	{ stage: 'hall', floor: '第 5 層' },
	{ stage: 'quarters', floor: '第 6 層', way: 'passage' },
	{ stage: 'shaft', floor: '第 11 層' },
	{ stage: 'cradle', floor: '第 12 層', way: 'dimming' },
	{ stage: 'sealed', floor: '第 18 層' },
	{ stage: 'yard', floor: '第 23 層', way: 'haulway' },
]
/** 第二幕：弦庫 */
const ACT_TWO: readonly Stop[] = [{ stage: 'well', floor: '第 26 層', way: 'flue' }]

/** 整座塔，一站接一站 */
export const TOWER = new Ascent([...ACT_ONE, ...ACT_TWO])
