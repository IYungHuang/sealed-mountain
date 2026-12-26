// 哪一種零件對到哪一個類別。新零件＝新的子類別，加上這裡一筆
import { DragonFace, DragonWing } from './dragon.js'
import { DrainHound } from './hound.js'
import { BridgeCliff, BrokenWall, Causeway, HighDeck, Shoulder } from './bridge.js'
import {
	CrackEdge,
	EarthSkin,
	FlagstoneSkin,
	GroundBlend,
	LuggagePile,
	TimberWalk,
	YardLadders,
	rebuildYard,
} from './corner.js'
import { CradleFloor, CradleLamps, CradleTimber } from './cradle.js'
import { FreightFire, FreightFloor, FreightGoods, FreightWorks } from './freight.js'
import { FallenAisle, GateVigil, HallFloor, HallRoof } from './hall.js'
import { laySet } from './lay.js'
import {
	CanalWater,
	LaneMarks,
	TownFloor,
	TownGoods,
	TownRoof,
	TownBeyond,
	TownRuin,
	TownWalls,
} from './oldtown.js'
import {
	EastDoor,
	HighWalks,
	Scaffold,
	TownBasket,
	TownLanding,
	TownMill,
	WashHouse,
	WetBundle,
} from './uptown.js'
import { Omens } from './omens.js'
import { QueueFloor, QueueGoods, QueueLamps, QueueTimber } from './queue.js'
import { Housing, StreetFloor, Trinkets, VentCracks } from './quarters.js'
import { SealedFloor, SealedRelics, SealedTraces, SealedWalls } from './sealed.js'
import { ShaftBreak, ShaftFlock, ShaftGear, ShaftMoult, ShaftWalk, ShaftWind } from './shaft.js'
import { WellFloor, WellLadder, WellStrings, WellWorks } from './well.js'
import { GreyDock, GreyFloor, GreyHoist, GreyLadder, GreyWalk, rebuildGrey } from './yard.js'

export const PIECES = {
	causeway: Causeway,
	shoulder: Shoulder,
	high: HighDeck,
	wall: BrokenWall,
	cliff: BridgeCliff,
	grey: GreyFloor,
	walk: TimberWalk,
	dock: GreyDock,
	rungs: GreyLadder,
	hoist: GreyHoist,
	flagstone: FlagstoneSkin,
	earth: EarthSkin,
	ladders: YardLadders,
	crack: CrackEdge,
	luggage: LuggagePile,
	blend: GroundBlend,
	hallfloor: HallFloor,
	fallen: FallenAisle,
	hallroof: HallRoof,
	vigil: GateVigil,
	townfloor: TownFloor,
	townwalls: TownWalls,
	washhouse: WashHouse,
	townlanding: TownLanding,
	eastdoor: EastDoor,
	highwalks: HighWalks,
	scaffold: Scaffold,
	mill: TownMill,
	drainhound: DrainHound,
	dragonwing: DragonWing,
	dragonface: DragonFace,
	basket: TownBasket,
	bundle: WetBundle,
	towngoods: TownGoods,
	townruin: TownRuin,
	townbeyond: TownBeyond,
	omens: Omens,
	townroof: TownRoof,
	canal: CanalWater,
	lanes: LaneMarks,
	street: StreetFloor,
	housing: Housing,
	vents: VentCracks,
	trinkets: Trinkets,
	shaftwalk: ShaftWalk,
	shaftbreak: ShaftBreak,
	shaftgear: ShaftGear,
	shaftwind: ShaftWind,
	shaftflock: ShaftFlock,
	shaftmoult: ShaftMoult,
	cradlefloor: CradleFloor,
	cradletimber: CradleTimber,
	lamps: CradleLamps,
	queuefloor: QueueFloor,
	queuetimber: QueueTimber,
	queuegoods: QueueGoods,
	queuelamps: QueueLamps,
	freightfloor: FreightFloor,
	freightworks: FreightWorks,
	freightgoods: FreightGoods,
	freightfire: FreightFire,
	sealedfloor: SealedFloor,
	sealedwalls: SealedWalls,
	sealedtraces: SealedTraces,
	sealedrelics: SealedRelics,
	wellfloor: WellFloor,
	wellworks: WellWorks,
	wellstrings: WellStrings,
	wellladder: WellLadder,
}

/** 資料裡 type 以外的欄位是這一件的設定，蓋過類別的預設 */
export function pieceOf(item) {
	const { type, ...spec } = typeof item === 'string' ? { type: item } : item
	const C = PIECES[type]
	if (!C) throw new Error(`沒有叫「${type}」的零件`)
	return Object.assign(new C(), spec)
}

/** 直橋的布景：只有資料 */
export const BRIDGE_SET = {
	pieces: [
		{ type: 'causeway' },
		{ type: 'shoulder' },
		{ type: 'high' },
		{ type: 'wall' },
		{ type: 'cliff' },
		{ type: 'ladders' },
	],
}

/** 卸貨場：左前角完成件，卸貨台與絞盤暫留灰盒 */
export const YARD_SET = {
	pieces: [
		{ type: 'flagstone' },
		{ type: 'earth' },
		{ type: 'walk' },
		{ type: 'dock' },
		{ type: 'ladders' },
		{ type: 'hoist' },
		{ type: 'crack' },
		{ type: 'luggage' },
		{ type: 'blend' },
	],
}

/** 12×12 岔路場：同一批完成件，只換資料 */
export const FIELD_SET = {
	pieces: [{ type: 'flagstone' }, { type: 'walk' }, { type: 'ladders' }],
}

/** 山門大廳。live：零件自己處理換地形，不整批重鋪 */
export const HALL_SET = {
	live: true,
	pieces: [{ type: 'hallfloor' }, { type: 'fallen' }, { type: 'hallroof' }, { type: 'vigil' }],
}

/** 舊地城的地下街 */
export const OLDTOWN_SET = {
	live: true,
	pieces: [
		{ type: 'townfloor' },
		{ type: 'townwalls' },
		{ type: 'mill' },
		{ type: 'drainhound' },
		{ type: 'dragonwing', every: [120, 240], sun: [-5, 16, -4] },
		{ type: 'washhouse' },
		{ type: 'townlanding' },
		{ type: 'eastdoor' },
		{ type: 'highwalks' },
		{ type: 'scaffold' },
		{ type: 'basket' },
		{ type: 'bundle' },
		{ type: 'ladders' },
		{ type: 'towngoods' },
		{ type: 'townruin' },
		{ type: 'townbeyond' },
		{ type: 'townroof' },
		{ type: 'canal' },
		{
			type: 'omens',
			signs: {
				jump: { sign: 'trickle', at: [[-5.2, 1.4, -2.7]] },
				wet: { sign: 'bubbles', at: [[6.6, 0, 5.8]] },
				culvert: { sign: 'bubbles', at: [[0, 0, -3.9]] },
				slipWest: { sign: 'trickle', at: [[-4.6, 1.4, -3.6]] },
				slipEast: { sign: 'trickle', at: [[4.2, 1.4, -0.7]] },
				shake: {
					sign: 'trickle',
					at: [
						[-6.2, 3.2, -4.3],
						[-7.6, 3.2, -4.3],
					],
				},
				kin: {
					sign: 'trickle',
					at: [
						[-6.9, 3.4, 0.6],
						[-6.9, 3.4, 1.8],
					],
				},
				cellar: { sign: 'knocks', at: [[-3.9, 0.7, 5.1]] },
				neighbour: { sign: 'knocks', at: [[3.9, 2.4, 9.2]] },
			},
		},
		{ type: 'lanes' },
	],
}

/** 礦工住處 */
export const QUARTERS_SET = {
	live: true,
	pieces: [
		{ type: 'street' },
		{ type: 'housing' },
		{ type: 'ladders' },
		{ type: 'vents' },
		{ type: 'trinkets' },
	],
}

/** 風井 */
export const SHAFT_SET = {
	live: true,
	pieces: [
		{ type: 'shaftwalk' },
		{ type: 'shaftbreak' },
		{ type: 'shaftgear' },
		{ type: 'shaftwind' },
		{ type: 'shaftmoult' },
		{ type: 'shaftflock' },
		{ type: 'dragonface' },
		{ type: 'dragonwing' },
		{ type: 'ladders' },
	],
}

/** 孩子坑道 */
export const CRADLE_SET = {
	live: true,
	pieces: [{ type: 'cradlefloor' }, { type: 'cradletimber' }, { type: 'lamps' }],
}

/** 封牆前面的矮廳 */
export const QUEUE_SET = {
	live: true,
	pieces: [
		{ type: 'queuefloor' },
		{ type: 'queuetimber' },
		{ type: 'queuegoods' },
		{ type: 'queuelamps' },
	],
}

/** 卸貨場 */
export const FREIGHT_SET = {
	live: true,
	pieces: [
		{ type: 'freightfloor' },
		{ type: 'freightworks' },
		{ type: 'ladders' },
		{ type: 'freightgoods' },
		{ type: 'freightfire' },
	],
}

/** 砌死坑道 */
export const SEALED_SET = {
	live: true,
	pieces: [
		{ type: 'sealedfloor' },
		{ type: 'sealedwalls' },
		{ type: 'sealedtraces' },
		{ type: 'sealedrelics' },
	],
}

/** 門後的豎井 */
export const WELL_SET = {
	live: true,
	pieces: [
		{ type: 'wellfloor' },
		{ type: 'wellworks' },
		{ type: 'wellstrings' },
		{ type: 'wellladder' },
	],
}

export { rebuildGrey, rebuildYard }

export function rebuildSet(kit, set = YARD_SET) {
	if (set.live) for (const piece of kit.pieces) piece.on({ type: 'reshape', kit })
	else if (set === YARD_SET) rebuildYard(kit)
	else if (set.pieces.some((p) => p.type === 'flagstone')) {
		const drop = (root) => {
			for (const o of [...root.children]) {
				if (o.userData.yard || o.userData.crack) root.remove(o)
				else drop(o)
			}
		}
		drop(kit.stageRig)
		for (const item of set.pieces) pieceOf(item).build(kit)
	} else rebuildGrey(kit)
}

export function buildSet(kit, set = BRIDGE_SET) {
	kit.pieces = set.pieces.map((item) => pieceOf(item))
	return laySet(kit, kit.pieces)
}

export { SetKit } from './kit.js'
export { DeckEdge, DeckSkin, Piece } from './piece.js'
