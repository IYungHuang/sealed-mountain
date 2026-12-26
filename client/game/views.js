// 哪一場遭遇戰用哪個鏡頭空間與布景。新場地＝這裡一筆，加上資料
import {
	BridgeSpace,
	CradleSpace,
	FreightSpace,
	HallSpace,
	QuartersSpace,
	TownSpace,
	QueueSpace,
	SealedSpace,
	ShaftSpace,
	WellSpace,
	YardSpace,
} from './camera/space.js'
import {
	DampRig,
	TownRig,
	DaylightRig,
	NaveRig,
	DimmingRig,
	HeatRig,
	LampRig,
	SealedRig,
	ShaftRig,
	WellRig,
} from '../gfx/matter/index.js'
import { BalesLook, BlockLook, ColumnLook } from './propLooks.js'
import { Breach, LaidCrown } from './setpieces.js'
import { BraceLook, CourseLook } from '../set/sealedLooks.js'
import {
	BRIDGE_SET,
	CRADLE_SET,
	FIELD_SET,
	FREIGHT_SET,
	HALL_SET,
	OLDTOWN_SET,
	QUARTERS_SET,
	QUEUE_SET,
	SEALED_SET,
	SHAFT_SET,
	WELL_SET,
	YARD_SET,
} from '../set/index.js'

const BRIDGE = { space: BridgeSpace, set: BRIDGE_SET, causeway: true, setpieces: [] }
/** 赫蘭站的直橋：他腳下的缺口與放在一旁的王冠 */
const HERLAN_BRIDGE = { ...BRIDGE, setpieces: [new Breach(), new LaidCrown()] }

/** 第 1～4 層的市街 */
const TOWN = {
	space: TownSpace,
	set: OLDTOWN_SET,
	causeway: false,
	setpieces: [],
	stone: { floor: 'townStone', wall: 'townWall' },
	light: new TownRig(),
	// loom-：還沒換、只是預告的時候看哪裡
	cues: {
		'loom-fast': { at: { x: -5.2, y: 2.9, z: -5.4 }, from: { x: 0.6, y: 2.6, z: 1.8 } },
		fast: { at: { x: -5.6, y: 2.4, z: -5.4 }, from: { x: 1.4, y: 4.2, z: 2.6 } },
	},
}

/** stone：地板與牆用哪一種石頭；沒寫就是山門那一種 */
const VIEWS = {
	herlan: HERLAN_BRIDGE,
	court: HERLAN_BRIDGE,
	yard: {
		space: YardSpace,
		set: YARD_SET,
		causeway: false,
		setpieces: [],
		// 換 Layout 時鏡頭去看哪裡
		cues: { crack: { at: { x: 0, z: 4.1 } }, fall: { at: { x: -6.7, z: 5 } } },
	},
	hall: {
		space: HallSpace,
		set: HALL_SET,
		causeway: false,
		setpieces: [],
		looks: { pillar: new ColumnLook(), boulder: new BlockLook() },
		light: new NaveRig(),
		cues: { fallen: { at: { x: 6, y: 1.9, z: -0.6 }, from: { x: -2.6, y: 2.7, z: 5.2 } } },
	},
	oldtown: TOWN,
	// 兩堂課在同一條街上，趕集日多了一堆擋得住的糧袋
	sentinel: TOWN,
	warden: { ...TOWN, looks: { boulder: new BalesLook() } },
	quarters: {
		space: QuartersSpace,
		set: QUARTERS_SET,
		causeway: false,
		setpieces: [],
		stone: { floor: 'mossFlag', wall: 'mossWall' },
		light: new DampRig(),
		cues: { risen: { at: { x: 0, y: 0.6, z: 1.4 }, from: { x: 1.4, y: 3.4, z: 7.4 } } },
	},
	shaft: {
		space: ShaftSpace,
		set: SHAFT_SET,
		causeway: false,
		setpieces: [],
		stone: { floor: 'shaftStone', wall: 'shaftWall' },
		light: new ShaftRig(),
		cues: { broken: { at: { x: -2.8, y: -0.4, z: 0.4 }, from: { x: 3.6, y: 6.6, z: 8.4 } } },
	},
	cradle: {
		space: CradleSpace,
		set: CRADLE_SET,
		causeway: false,
		setpieces: [],
		stone: { floor: 'sootStone', wall: 'sootWall' },
		light: new LampRig(),
		cues: { dim: { at: { x: 1.4, y: 0.9, z: 0.8 }, from: { x: -4, y: 4.4, z: 10.6 } } },
	},
	queue: {
		space: QueueSpace,
		set: QUEUE_SET,
		causeway: false,
		setpieces: [],
		stone: { floor: 'slateStone', wall: 'slateWall' },
		light: new DimmingRig(),
	},
	sealed: {
		space: SealedSpace,
		set: SEALED_SET,
		looks: { brace: new BraceLook(), course: new CourseLook() },
		causeway: false,
		setpieces: [],
		stone: { floor: 'limeStone', wall: 'limeWall', rubble: 'limeGravel' },
		light: new SealedRig(),
		cues: {
			breached: { at: { x: 0, y: 2.1, z: -7.2 }, from: { x: -1.8, y: 2.8, z: 2.8 } },
			sealed: { at: { x: 0, y: 1.6, z: -2.8 }, from: { x: 1.6, y: 3.8, z: 6.6 } },
		},
	},
	freight: {
		space: FreightSpace,
		set: FREIGHT_SET,
		causeway: false,
		setpieces: [],
		stone: { floor: 'rustStone', wall: 'rustWall' },
		light: new HeatRig(),
	},
	well: {
		space: WellSpace,
		set: WELL_SET,
		causeway: false,
		setpieces: [],
		stone: { floor: 'wellStone', wall: 'wellWall' },
		light: new WellRig(),
		cues: {
			'cut-mid': { at: { x: 0, y: 0.6, z: -0.3 }, from: { x: -4.4, y: 4.4, z: 7.4 } },
			'cut-east': { at: { x: 5.7, y: 0.6, z: -0.3 }, from: { x: 0.6, y: 4.6, z: 6.6 } },
			'cut-cross': { at: { x: 5.4, y: 1.4, z: 5 }, from: { x: -1.6, y: 4, z: 9.4 } },
		},
	},
	field: { space: YardSpace, set: FIELD_SET, causeway: false, setpieces: [] },
}

export const viewOf = (id) => VIEWS[id] || BRIDGE
