// 哪一場遭遇戰用哪個鏡頭空間與布景。新場地＝這裡一筆，加上資料
import { BridgeSpace, HallSpace, YardSpace } from './camera/space.js'
import { DaylightRig } from '../gfx/matter/index.js'
import { BlockLook, ColumnLook } from './propLooks.js'
import { Breach, LaidCrown } from './setpieces.js'
import { BRIDGE_SET, FIELD_SET, HALL_SET, YARD_SET } from '../set/index.js'

const BRIDGE = { space: BridgeSpace, set: BRIDGE_SET, causeway: true, setpieces: [] }
/** 赫蘭站的直橋：他腳下的缺口與放在一旁的王冠 */
const HERLAN_BRIDGE = { ...BRIDGE, setpieces: [new Breach(), new LaidCrown()] }

const VIEWS = {
	herlan: HERLAN_BRIDGE,
	court: HERLAN_BRIDGE,
	yard: { space: YardSpace, set: YARD_SET, causeway: false, setpieces: [] },
	hall: {
		space: HallSpace,
		set: HALL_SET,
		causeway: false,
		setpieces: [],
		looks: { pillar: new ColumnLook(), boulder: new BlockLook() },
		light: new DaylightRig(),
	},
	field: { space: YardSpace, set: FIELD_SET, causeway: false, setpieces: [] },
}

export const viewOf = (id) => VIEWS[id] || BRIDGE
