// 第 18～22 層，被一段一段砌死的坑道。長而窄，北端是封牆；砌石像從牆後爬進來，再把走過的路砌死，越打越窄。
import type { ArenaDef } from '../bossdata.js'
import { type Deck, lay } from '../decks.js'
import type { Layout } from '../layout.js'

/** 坑道半寬；砌石像要塞得滿 */
export const HALF = 4.4
/** 封牆在這條線上，牆後是牠爬進來的坑道 */
export const SEAL_Z = -8

const FORE: Deck = { id: 'fore', at: { x0: -HALF, x1: HALF, z0: 2.4, z1: 8.4 } }
const MID: Deck = { id: 'mid', at: { x0: -HALF, x1: HALF, z0: -3, z1: 2.4 } }
const BACK: Deck = { id: 'back', at: { x0: -HALF, x1: HALF, z0: SEAL_Z, z1: -3 } }
/** 牠的頭與前臂伸進來之後，北端只剩這一截能站 */
const LEDGE: Deck = { id: 'ledge', at: { x0: -HALF, x1: HALF, z0: -5, z1: -3 } }
const WEST: Deck = { id: 'west', at: { x0: -7.4, x1: -HALF, z0: -1.8, z1: 1.6 } }
const EAST: Deck = { id: 'east', at: { x0: HALF, x1: 7.4, z0: -4.8, z1: -1.4 } }

const MARKS = {
	/** 砌石像出來的地方 */
	breach: [{ x: 0, z: SEAL_Z }],
	/** 撐著頂板的木頭 */
	braces: [
		{ x: -3.3, z: 4.4 },
		{ x: 3.3, z: 4.4 },
		{ x: -3.3, z: -0.6 },
		{ x: 3.3, z: -0.6 },
	],
	/** 他會砌起矮牆的地方：一次一段，留得出路 */
	courses: [
		{ x: -2.2, z: 2.4 },
		{ x: 2.2, z: 2.4 },
		{ x: 0, z: -1.6 },
	],
	/** 計時者第二、第三次站起來的地方 */
	wound: [{ x: 0, z: 0.2 }],
	alone: [{ x: 0, z: -1.4 }],
}
/** open 整條通；breached 封牆被推開；sealed 後段與兩個側洞都砌死 */
export const SEALED_LAYOUTS: readonly Layout[] = [
	{ id: 'open', decks: [FORE, MID, BACK, WEST, EAST], marks: MARKS },
	{ id: 'breached', decks: [FORE, MID, LEDGE, WEST, EAST], marks: MARKS },
	{ id: 'sealed', decks: [FORE, MID], marks: MARKS },
]

export const SEALED: ArenaDef = {
	...lay(SEALED_LAYOUTS[0].decks),
	start: [
		{ x: -0.7, z: 6.6 },
		{ x: 1, z: 7 },
		{ x: -2.3, z: 7.2 },
		{ x: 2.6, z: 7.2 },
	],
	props: [
		{ kind: 'brace', count: 4, spots: MARKS.braces },
		{ kind: 'course', count: 3, opening: 0, spots: [] },
		{ kind: 'vine', count: 2, opening: 0, spots: [] },
	],
	marks: MARKS,
	flames: [{ x: 3.8, z: 6.8 }],
	layouts: SEALED_LAYOUTS,
}
export const AT_SEALED = { x: 0, z: -3.6 }
export const AT_BREACH = MARKS.breach[0]
