// 只給做場景時看畫面用：場地是真的，敵人是借來的石衛。主線接上計時者之後這個檔會整個拿掉。
import { AT_SEALED, SEALED } from '../arenas/sealed.js'
import { Reshape } from '../arenaChanges.js'
import type { Encounter, FoeDef } from '../bossdata.js'
import { GUARD } from './court.js'

const [phase] = GUARD.phases
const STAND_IN: FoeDef = {
	...GUARD,
	phases: [
		phase,
		{ ...phase, below: 0.66, enter: [new Reshape('breached')] },
		{ ...phase, below: 0.33, enter: [new Reshape('sealed')] },
	],
}
export const SEALED_STAND_IN: Encounter = {
	id: 'sealed',
	name: '砌死坑道',
	...SEALED,
	foes: [{ id: 'guard', foe: STAND_IN, at: AT_SEALED }],
}
