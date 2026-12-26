// 材料登記表。新材料＝新的子類別，加上這裡一筆
import { Damp, Lane, Litter, Ruts } from './worn.js'
import {
	Cloth,
	DyedCloth,
	Earth,
	Flagstone,
	Gravel,
	HungCloth,
	Iron,
	Masonry,
	Paper,
	Rock,
	Sacking,
	Timber,
	Wrought,
} from './matter.js'

const rock = (id, ink) => Object.assign(new Rock(), { id, ink })
const timber = (id, ink) => Object.assign(new Timber(), { id, ink })
const iron = (id, ink) => Object.assign(new Iron(), { id, ink })

/** 礦坑深處的石頭：灰裡帶一點綠，不能比毒氣黃 */
const MOSS = [1.12, 1.2, 0.92]
/** 風井：青灰的冷石，天光從井口下來 */
const SHAFT_TONE = [0.92, 1.02, 1.08]
/** 孩子坑道：燻過的褐灰岩盤，暖光底下才有顏色 */
const SOOT = [1.06, 0.98, 0.9]
/** 門後的坑道：帶一點赭的褐灰 */
const OCHRE = [1.16, 1.08, 0.94]
/** 漸暗：青灰的板岩，沒有燈的時候只剩冷色 */
const SLATE = [1.02, 1.05, 1.02]
/** 砌死坑道：覆了石灰粉的低飽和冷灰白岩盤（#5C5E63） */
const LIME_FLOOR = [1.36, 1.26, 0.95]
const LIME_ROCK = [1.18, 1.1, 0.85]

/** 舊地城：天天有人踩的暖灰石頭，油煙薰過 */
const TOWN = [1.14, 1.06, 0.95]
/** 東牆水道的岸、街心的水溝、人從石階往下走的路、糧車進出的槽 */
const TOWN_WEARS = [
	new Litter(
		[
			[-8.6, -7.6],
			[-8.6, 13],
		],
		{ half: 1.9 },
	),
	new Litter(
		[
			[8.6, 4.6],
			[8.6, 13],
		],
		{ half: 1.7, seed: 4 },
	),
	new Lane(
		[
			[0, -7.8],
			[-2.7, -4.6],
			[-3, 1.4],
			[-2, 4.4],
			[0.2, 7.4],
			[0.8, 13],
		],
		{ half: 1.25 },
	),
	new Lane(
		[
			[3.3, 2.6],
			[3.4, -1],
			[2.6, -4.6],
		],
		{ half: 0.95, power: 0.85, seed: 7 },
	),
	new Ruts(
		[
			[1.6, 16],
			[1, 8],
			[-1.6, 5],
			[-3.4, 1],
			[-3.4, -4],
		],
		{ half: 0.13, power: 0.7 },
	),
	new Damp(
		[
			[-1.95, -4.9],
			[-1.95, 1.1],
			[-1.35, 3.7],
			[1.3, 6],
			[8.6, 7.2],
		],
		{ half: 0.62, seed: 2 },
	),
	new Damp(
		[
			[1.95, -4.9],
			[1.95, 1.1],
			[2.55, 2.5],
			[4.3, 3.75],
			[8.6, 4.5],
		],
		{ half: 0.62, seed: 5 },
	),
	new Damp(
		[
			[8.4, -3.8],
			[8.4, 4.4],
		],
		{ half: 1.7, seed: 8 },
	),
]

/** 卸貨場往上：被火門烤過的石頭，鐵鏽與乾掉的血之間 */
const RUST = [1.3, 1, 0.86]

/** 門後的豎井：沒有見過天光的暗藍灰 */
const WELL_TONE = [0.86, 0.94, 0.98]

export const MATTERS = {
	flagstone: new Flagstone(),
	masonry: new Masonry(),
	mossFlag: Object.assign(new Flagstone(), { id: 'mossFlag', tone: MOSS }),
	mossWall: Object.assign(new Masonry(), { id: 'mossWall', tone: MOSS }),
	shaftStone: Object.assign(new Flagstone(), { id: 'shaftStone', tone: SHAFT_TONE }),
	shaftWall: Object.assign(new Masonry(), { id: 'shaftWall', tone: SHAFT_TONE }),
	sootStone: Object.assign(new Flagstone(), { id: 'sootStone', tone: SOOT }),
	sootWall: Object.assign(new Masonry(), { id: 'sootWall', tone: SOOT }),
	ochreStone: Object.assign(new Flagstone(), { id: 'ochreStone', tone: OCHRE }),
	ochreWall: Object.assign(new Masonry(), { id: 'ochreWall', tone: OCHRE }),
	slateStone: Object.assign(new Flagstone(), { id: 'slateStone', tone: SLATE }),
	slateWall: Object.assign(new Masonry(), { id: 'slateWall', tone: SLATE }),
	limeStone: Object.assign(new Flagstone(), { id: 'limeStone', tone: LIME_FLOOR }),
	limeWall: Object.assign(new Masonry(), { id: 'limeWall', tone: LIME_ROCK }),
	townStone: Object.assign(new Flagstone(), {
		id: 'townStone',
		tone: TOWN,
		worn: { wears: TOWN_WEARS, box: [-9, -8, 9, 13.2] },
	}),
	townWall: Object.assign(new Masonry(), { id: 'townWall', tone: TOWN }),
	rustStone: Object.assign(new Flagstone(), { id: 'rustStone', tone: RUST }),
	rustWall: Object.assign(new Masonry(), { id: 'rustWall', tone: RUST }),
	wellStone: Object.assign(new Flagstone(), { id: 'wellStone', tone: WELL_TONE }),
	wellWall: Object.assign(new Masonry(), { id: 'wellWall', tone: WELL_TONE }),
	bridgeRock: rock('bridgeRock', {
		flat: 0.5,
		sat: 0.25,
		tint: 0x7d8fb4,
		tintBy: 0.8,
		gain: 0.95,
		brush: 3,
		rim: 0.8,
		bump: false,
		metal: 0,
	}),
	fieldRock: rock('fieldRock', {
		flat: 0.5,
		sat: 0.25,
		tint: 0x5f78a8,
		tintBy: 0.85,
		gain: 0.8,
		brush: 3,
		rim: 0.5,
		bump: false,
		metal: 0,
	}),
	pillar: rock('pillar', {
		flat: 0.5,
		sat: 0.5,
		tint: 0x9aa3bd,
		tintBy: 0.45,
		gain: 1.1,
		rim: 1.4,
	}),
	gate: rock('gate', {
		flat: 0.45,
		sat: 0.7,
		tint: 0x7f8dab,
		tintBy: 0.5,
		gain: 0.85,
		brush: 9,
		bump: false,
		metal: 0,
		rim: 0.4,
	}),
	timber: timber('timber', {
		flat: 0.4,
		sat: 0.8,
		gain: 2,
		brush: 7,
		rim: 1.4,
		bump: false,
		metal: 0,
	}),
	ladder: timber('ladder', {
		flat: 0.4,
		sat: 0.7,
		gain: 1.7,
		brush: 9,
		rim: 0.8,
		bump: false,
		metal: 0,
	}),
	chain: iron('chain', { flat: 0.3, sat: 0.4, gain: 0.5, brush: 8, rim: 1.5 }),
	earth: new Earth(),
	gravel: Object.assign(new Gravel(), { ink: { brush: 6, rim: 1.2 } }),
	/** 砌死坑道塌下來的頂板：跟岩壁同樣深，白的只有石灰 */
	limeGravel: Object.assign(new Gravel(), {
		id: 'limeGravel',
		ink: { brush: 6, rim: 0.7 },
		tone: [0.4, 0.39, 0.37],
	}),
	wrought: new Wrought(),
	wroughtTread: Object.assign(new Wrought(), { id: 'wroughtTread', tread: true }),
	cloth: Object.assign(new Cloth(), {
		id: 'cloth',
		ink: { flat: 0.55, sat: 0.45, gain: 1.1, brush: 5, rim: 0.6, bump: false, metal: 0 },
	}),
	sacking: Object.assign(new Sacking(), { ink: { brush: 6, rim: 0.7, grain: 0.7 } }),
	paper: Object.assign(new Paper(), {
		ink: { flat: 0.3, sat: 0.6, gain: 0.9, brush: 9, rim: 0.3, bump: false, metal: 0 },
	}),
	dyed: Object.assign(new DyedCloth(), {
		ink: { flat: 0.3, sat: 0.72, gain: 0.72, brush: 5, rim: 0.6, bump: false, metal: 0 },
	}),
	hung: Object.assign(new HungCloth(), {
		ink: { flat: 0.3, sat: 0.72, gain: 0.72, brush: 5, rim: 0.6, bump: false, metal: 0 },
	}),
}

export function matterOf(id) {
	const m = MATTERS[id]
	if (!m) throw new Error(`沒有叫「${id}」的材料`)
	return m
}

/** 這種地板剛裂開的石塊長什麼樣：(頂點色) => 材質。地板不是石頭的，底下的岩盤總是 */
export function splitOf(floor) {
	const m = floor ? matterOf(floor) : MATTERS.flagstone
	return (seen) => (m.split ? m : MATTERS.flagstone).split(seen)
}

export {
	Cloth,
	DyedCloth,
	Earth,
	Flagstone,
	Gravel,
	HungCloth,
	Iron,
	Masonry,
	Matter,
	Paper,
	Rock,
	Sacking,
	Timber,
} from './matter.js'
export { Blend } from './blend.js'
export {
	blendLight,
	DampRig,
	TownRig,
	FlueRig,
	DaylightRig,
	NaveRig,
	LampRig,
	GATE_LIGHT,
	HeatRig,
	LightRig,
	lightRig,
	LIT,
	DimmingRig,
	PassageRig,
	SealedRig,
	ShaftRig,
	WellRig,
	useLight,
} from './light.js'
export { grainwise } from './plank.js'
export { Skin, skinsReady } from './skins.js'
export { hotSeams } from './hot.js'
export { MatterSource, Painted, Trim } from './source.js'
