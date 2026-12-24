// 哪一場遭遇戰用哪個鏡頭空間與布景。新場地＝這裡一筆，加上資料
import { BridgeSpace, YardSpace } from './camera/space.js'
import { BRIDGE_SET, FIELD_SET, YARD_SET } from '../set/index.js'

const BRIDGE = { space: BridgeSpace, set: BRIDGE_SET, causeway: true }

const VIEWS = {
	herlan: BRIDGE,
	yard: { space: YardSpace, set: YARD_SET, causeway: false },
	field: { space: YardSpace, set: FIELD_SET, causeway: false },
}

export const viewOf = (id) => VIEWS[id] || BRIDGE
