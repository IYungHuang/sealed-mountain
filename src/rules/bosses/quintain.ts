// 旋臂木人：舊地城民兵練刀用的靶。配重一放，橫臂就掃過來。課程沿用原本兩關，只換場地與對手
import { AT_MARKET, QUIET_MARKET } from '../arenas/oldtown.js'
import type { Encounter, FoeDef } from '../bossdata.js'
import { OUTSIDE, SENTINEL } from './sentinel.js'
import { BLOCKED_WAY, WARDEN } from './warden.js'

/** 比石像細：站得近一點就搆得著 */
const SLIM = { foot: 2.4, reach: 7.2 }

export const POST: FoeDef = { ...SENTINEL, ...SLIM, id: 'post', name: '旋臂木人' }
/** 第二課：同一座木人，頭頂多掛了沙袋與長臂 */
export const RIGGED: FoeDef = { ...WARDEN, ...SLIM, id: 'rigged', name: '掛袋木人' }

export const DRILL: Encounter = {
	...OUTSIDE,
	...QUIET_MARKET,
	name: '練刀場',
	foes: [{ id: 'sentinel', foe: POST, at: AT_MARKET }],
}
export const HARD_DRILL: Encounter = {
	...BLOCKED_WAY,
	...QUIET_MARKET,
	name: '趕集日',
	foes: [{ id: 'warden', foe: RIGGED, at: AT_MARKET }],
}
