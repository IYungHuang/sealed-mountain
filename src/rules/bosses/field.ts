// 岔路場：兩個石衛。場地與人都是資料，不另寫招式。
import { AT_FIELD, FIELD } from '../arenas/field.js'
import type { Encounter } from '../bossdata.js'
import { GUARD } from './court.js'

export const FIELD_FIGHT: Encounter = {
	id: 'field',
	name: '岔路',
	...FIELD,
	foes: [
		{ id: 'left', foe: GUARD, at: AT_FIELD.left },
		{ id: 'right', foe: GUARD, at: AT_FIELD.right, lag: 4000 },
	],
}
