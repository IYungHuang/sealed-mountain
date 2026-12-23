// 一隻魔王由哪些資料組成。規則核心只讀這份，不認得任何一隻魔王。
import type { Rect, Shape, Vec } from './arena.js'
import type { MoveEffect } from './moves.js'
import type { PropKind } from './props.js'

/** 選招與瞄準時看得到的局勢 */
export interface Scene {
	boss: Vec
	/** 面向，-1 左、0 正中、1 右 */
	facing: -1 | 0 | 1
	/** 還站著的人；stay 是連續幾回合沒走動 */
	heroes: { uid: string; x: number; z: number; stay: number }[]
	/** 這回合的亂數，同一個 i 每次相同 */
	rnd: (i: number) => number
}

/** 有個性的一塊地。沒被任何區域涵蓋的地方就是普通地面 */
export interface Zone {
	id: string
	name: string
	at: Rect
	/** 走上來多花幾點 */
	climb?: number
	/** 高度（公尺），只影響畫面 */
	y?: number
	/** 遠程傷害倍率 */
	ranged?: number
	/** 從這裡出手的傷害倍率 */
	out?: number
	/** 可以替人擋掉第一段攻擊幾次 */
	cover?: number
}

export interface BossMove {
	id: string
	name: string
	hitOffsetsMs: number[]
	dmg: number
	/** 兩個候選範圍，實際打哪個到魔王出手才決定 */
	aim: (s: Scene) => [Shape[], Shape[]]
	effects?: readonly MoveEffect[]
}

export interface BossDef {
	id: string
	name: string
	/** 依人數（1～4）的血量 */
	hp: [number, number, number, number]
	at: Vec
	floor: Rect[]
	zones: Zone[]
	/** 開場站位，依座位 */
	start: Vec[]
	/** 立著的東西可能的位置與每場幾個 */
	props: { kind: PropKind; spots: Vec[]; count: number }
	/** 面向偏轉的角度 */
	turn: number
	/** 近身：近戰全額、遠程打折、反擊加倍 */
	near: number
	/** 腳邊：地上的元素碰到這個半徑，就算碰到魔王 */
	foot: number
	/** 近戰最遠打得到的距離 */
	reach: number
	/** 招式輪替：每一輪都洗牌，同一招不會連出 */
	moves: BossMove[]
}
