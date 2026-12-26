// 各場景環境聲實作與登記表。新增場景＝多一個子類別或一份規格並呼叫 registerAmbience。
import { Ambience, LayeredAmbience, type LayeredAmbienceSpec } from './ambience.js'
import { type AudioEnv, type BufferBank, L, type VoicePool } from './types.js'

export type AmbienceFactory = (env: AudioEnv, bank: BufferBank, pool: VoicePool) => Ambience

const AMBIENCES = new Map<string, AmbienceFactory>()

export function registerAmbience(id: string, factory: AmbienceFactory): void {
	AMBIENCES.set(id, factory)
}

export function registerAmbienceSpec(spec: LayeredAmbienceSpec): void {
	registerAmbience(spec.id, (env, bank, pool) => new LayeredAmbience(env, bank, pool, spec))
}

export function hasAmbience(id: string): boolean {
	return AMBIENCES.has(id)
}

export function registeredAmbienceIds(): string[] {
	return [...AMBIENCES.keys()]
}

export function createAmbience(
	id: string,
	env: AudioEnv,
	bank: BufferBank,
	pool: VoicePool,
): Ambience | null {
	const make = AMBIENCES.get(id)
	return make ? make(env, bank, pool) : null
}

/** 第 5 層山門：厚門外悶住的風、石頭受力的低響、偶爾掉碎屑 */
export class HallAmbience extends LayeredAmbience {
	static readonly SPEC: LayeredAmbienceSpec = {
		id: 'hall',
		label: '山門',
		bedUrl: '/sfx/amb_hall.m4a',
		bedGain: 0.85,
		lowpassHz: 1400,
		crossfadeSec: 2.6,
		defaultStage: 'whole',
		cues: [
			{
				id: 'stoneGroan',
				label: '石頭受力低響',
				layers: [L('stone_groan', 2, 0.24, 0, 0.94)],
				every: [7.5, 14.5],
				lowpassHz: 620,
				panSpread: 0.45,
			},
			{
				id: 'grit',
				label: '偶爾掉碎屑',
				layers: [L('grit', 2, 0.22, 0, 1.0)],
				every: [5.5, 12.0],
				lowpassHz: 2400,
				panSpread: 0.6,
			},
		],
		stages: {
			whole: { bedGain: 1.0, lowpassHz: 1400 },
			// 東側石柱撞垮後，結構吃力更重、碎屑掉落更密
			fallen: {
				bedGain: 1.18,
				lowpassHz: 1650,
				cues: {
					stoneGroan: { gain: 1.25, every: [4.8, 9.5] },
					grit: { gain: 1.2, every: [3.5, 7.8] },
				},
			},
		},
	}

	constructor(env: AudioEnv, bank: BufferBank, pool: VoicePool) {
		super(env, bank, pool, HallAmbience.SPEC)
	}
}

/** 第 6～10 層礦工住處：岩縫滴水、木板吱嘎、遠處低鳴 */
export class QuartersAmbience extends LayeredAmbience {
	static readonly SPEC: LayeredAmbienceSpec = {
		id: 'quarters',
		label: '礦工住處',
		bedUrl: '/sfx/amb_quarters.m4a',
		bedGain: 0.82,
		lowpassHz: 1600,
		crossfadeSec: 2.6,
		defaultStage: 'low',
		cues: [
			{
				id: 'drip',
				label: '岩縫滴水',
				layers: [L('drip', 3, 0.24, 0, 1.0)],
				every: [3.0, 6.8],
				lowpassHz: 3200,
				panSpread: 0.65,
			},
			{
				id: 'plank',
				label: '木板吱嘎',
				layers: [L('plank', 2, 0.2, 0, 0.92)],
				every: [6.5, 13.5],
				lowpassHz: 1900,
				panSpread: 0.5,
			},
			{
				id: 'hum',
				label: '遠處低鳴',
				layers: [L('hum_deep', 1, 0.26, 0, 0.88)],
				every: [9.5, 17.5],
				lowpassHz: 420,
				panSpread: 0.25,
			},
		],
		stages: {
			low: { bedGain: 1.0, lowpassHz: 1600 },
			// 地縫敲開、氣淹上來後，坑道深處低鳴與滲水更稠密
			risen: {
				bedGain: 1.2,
				lowpassHz: 1350,
				rate: 0.96,
				cues: {
					drip: { gain: 1.15, every: [2.2, 5.0] },
					plank: { gain: 1.15, every: [5.0, 10.5] },
					hum: { gain: 1.3, every: [6.5, 12.0] },
				},
			},
		},
	}

	constructor(env: AudioEnv, bank: BufferBank, pool: VoicePool) {
		super(env, bank, pool, QuartersAmbience.SPEC)
	}
}

/** 第 11 層風井：強弱隨風力數值連續變化的豎井長風、繩索與木頭繃緊聲、小黑翼振翅 */
export class ShaftAmbience extends LayeredAmbience {
	static readonly SPEC: LayeredAmbienceSpec = {
		id: 'shaft',
		label: '風井',
		bedUrl: '/sfx/amb_shaft.m4a',
		bedGain: 0.9,
		lowpassHz: 2400,
		crossfadeSec: 2.5,
		defaultStage: 'whole',
		wind: {
			refForce: 3.2,
			gainRange: [0.46, 1.52],
			lowpassRange: [560, 2400],
			rateRange: [0.92, 1.08],
			cueIntervalScaleAtMax: 0.56,
		},
		cues: [
			{
				id: 'rigStrain',
				label: '繩索與木頭繃緊',
				layers: [L('rig_strain', 2, 0.24, 0, 0.96)],
				every: [4.8, 10.0],
				lowpassHz: 2100,
				panSpread: 0.55,
			},
			{
				id: 'flock',
				label: '小黑翼振翅',
				layers: [L('flock', 2, 0.2, 0, 1.02)],
				every: [6.0, 12.5],
				lowpassHz: 2800,
				panSpread: 0.7,
			},
		],
		stages: {
			whole: { bedGain: 1.0 },
			// 吊橋斷裂、西棧道塌陷後，風勢更烈、繩木繃得更緊
			broken: {
				bedGain: 1.15,
				cues: {
					rigStrain: { gain: 1.25, every: [3.4, 7.2] },
					flock: { gain: 1.2, every: [4.2, 8.8] },
				},
			},
		},
	}

	constructor(env: AudioEnv, bank: BufferBank, pool: VoicePool) {
		super(env, bank, pool, ShaftAmbience.SPEC)
	}
}

/** 第 17 層孩子坑道：幾乎全靜，燈芯細響、遠處三下敲牆；熄燈（lit -> dim）後更靜 */
export class CradleAmbience extends LayeredAmbience {
	static readonly SPEC: LayeredAmbienceSpec = {
		id: 'cradle',
		label: '孩子坑道',
		bedUrl: '/sfx/amb_cradle.m4a',
		bedGain: 0.46,
		lowpassHz: 950,
		crossfadeSec: 2.8,
		defaultStage: 'lit',
		cues: [
			{
				id: 'wick',
				label: '燈芯細響',
				layers: [L('wick', 2, 0.16, 0, 1.0)],
				every: [5.0, 11.0],
				lowpassHz: 2600,
				panSpread: 0.25,
			},
			{
				id: 'farKnock',
				label: '遠處三下敲牆',
				layers: [
					L('wall_knock_far', 1, 0.2, 0, 0.96),
					L('wall_knock_far', 1, 0.18, 0.58, 0.94),
					L('wall_knock_far', 1, 0.16, 1.16, 0.92),
				],
				every: [12.0, 22.0],
				lowpassHz: 540,
				panSpread: 0.2,
			},
		],
		stages: {
			lit: {
				bedGain: 1.0,
				lowpassHz: 950,
			},
			// 熄燈後更靜：底層與燈芯幾乎隱沒，只剩極遠處偶爾傳來的微弱敲牆
			dim: {
				bedGain: 0.34,
				lowpassHz: 420,
				rate: 0.95,
				cues: {
					wick: { gain: 0.28, every: [12.0, 24.0] },
					farKnock: { gain: 0.62, every: [16.0, 28.0] },
				},
			},
		},
	}

	constructor(env: AudioEnv, bank: BufferBank, pool: VoicePool) {
		super(env, bank, pool, CradleAmbience.SPEC)
	}
}

/** 第 18～22 層砌死坑道：牆後的悶響、撐木吃力、石灰粉落下；封牆推開後透進風，砌死後什麼都悶住 */
export class SealedAmbience extends LayeredAmbience {
	static readonly SPEC: LayeredAmbienceSpec = {
		id: 'sealed',
		label: '砌死坑道',
		bedUrl: '/sfx/amb_cradle.m4a',
		bedGain: 0.6,
		lowpassHz: 1100,
		crossfadeSec: 2.8,
		defaultStage: 'open',
		cues: [
			{
				id: 'timber',
				label: '撐木吃力',
				layers: [L('plank', 2, 0.2, 0, 0.74)],
				every: [7.0, 14.0],
				lowpassHz: 1500,
				panSpread: 0.6,
			},
			{
				id: 'lime',
				label: '石灰粉落下',
				layers: [L('grit', 2, 0.15, 0, 1.2)],
				every: [5.0, 11.0],
				lowpassHz: 2600,
				panSpread: 0.6,
			},
			{
				id: 'behind',
				label: '牆後的悶響',
				layers: [L('wall_knock_far', 1, 0.2, 0, 0.7)],
				every: [11.0, 20.0],
				lowpassHz: 420,
				panSpread: 0.15,
			},
		],
		stages: {
			open: { bedGain: 1.0, lowpassHz: 1100 },
			// 牆後的東西已經出來了，不會再有人敲
			breached: {
				bedGain: 1.35,
				lowpassHz: 1700,
				cues: { timber: { gain: 1.25, every: [4.5, 9.0] }, behind: { enabled: false } },
			},
			sealed: {
				bedGain: 0.5,
				lowpassHz: 480,
				cues: { lime: { every: [9.0, 18.0] }, behind: { enabled: false } },
			},
		},
	}

	constructor(env: AudioEnv, bank: BufferBank, pool: VoicePool) {
		super(env, bank, pool, SealedAmbience.SPEC)
	}
}

registerAmbience('hall', (env, bank, pool) => new HallAmbience(env, bank, pool))
registerAmbience('quarters', (env, bank, pool) => new QuartersAmbience(env, bank, pool))
registerAmbience('shaft', (env, bank, pool) => new ShaftAmbience(env, bank, pool))
registerAmbience('cradle', (env, bank, pool) => new CradleAmbience(env, bank, pool))
registerAmbience('sealed', (env, bank, pool) => new SealedAmbience(env, bank, pool))

// 其餘既有遭遇戰共用石砌山門／火門底層，不額外增加檔案體積，確保每場遭遇戰皆有環境聲
const FIRE_GATE_CUES = [
	{
		id: 'stoneGroan',
		label: '岩壁受力低響',
		layers: [L('stone_groan', 2, 0.22, 0, 0.9)],
		every: [8.0, 15.0] as const,
		lowpassHz: 580,
		panSpread: 0.4,
	},
	{
		id: 'grit',
		label: '碎石滑落',
		layers: [L('grit', 2, 0.2, 0, 0.96)],
		every: [6.0, 13.0] as const,
		lowpassHz: 2200,
		panSpread: 0.55,
	},
]

registerAmbienceSpec({
	id: 'herlan',
	label: '火門直橋',
	bedUrl: '/sfx/amb_hall.m4a',
	bedGain: 0.85,
	lowpassHz: 1500,
	cues: FIRE_GATE_CUES,
})

registerAmbienceSpec({
	id: 'court',
	label: '火門與石衛',
	bedUrl: '/sfx/amb_hall.m4a',
	bedGain: 0.85,
	lowpassHz: 1500,
	cues: FIRE_GATE_CUES,
})

registerAmbienceSpec({
	id: 'yard',
	label: '火門卸貨場',
	bedUrl: '/sfx/amb_hall.m4a',
	bedGain: 0.88,
	lowpassHz: 1550,
	defaultStage: 'open',
	cues: FIRE_GATE_CUES,
	stages: {
		open: { bedGain: 1.0 },
		crack: { bedGain: 1.12, cues: { stoneGroan: { gain: 1.15, every: [6.0, 12.0] } } },
		fall: { bedGain: 1.24, cues: { stoneGroan: { gain: 1.3, every: [4.5, 9.0] } } },
	},
})

for (const [id, label] of [['field', '石砌岔路']] as const) {
	registerAmbienceSpec({
		id,
		label,
		bedUrl: '/sfx/amb_hall.m4a',
		bedGain: 0.72,
		lowpassHz: 1250,
		cues: FIRE_GATE_CUES,
	})
}

/** 第 1～4 層舊地城：水道與水車整天不停。關了水閘，全場只剩滴水，才聽得見牆後面有東西在呼吸 */
const OLDTOWN: Omit<LayeredAmbienceSpec, 'id' | 'label'> = {
	bedUrl: '/sfx/amb_millrace.m4a',
	bedGain: 0.9,
	lowpassHz: 4200,
	cues: [
		{
			id: 'axle',
			label: '水車的木軸',
			layers: [L('rig_strain', 2, 0.16, 0, 0.62), L('plank', 2, 0.14, 0.12, 0.6)],
			every: [3.6, 4.4],
			lowpassHz: 1700,
		},
		{
			id: 'drip',
			label: '簷口滴水',
			layers: [L('drip', 3, 0.2, 0, 1.1)],
			every: [4.0, 9.0],
			panSpread: 0.7,
		},
		{
			id: 'hoist',
			label: '上面有人在收吊籃',
			layers: [L('chain', 2, 0.12, 0, 1.2), L('plank', 2, 0.12, 0.3, 0.9)],
			every: [14.0, 26.0],
			lowpassHz: 1500,
			panSpread: 0.6,
		},
	],
	stages: {
		slow: {},
		// 閘板扯掉了：水灌進來，輪子越轉越快
		fast: {
			bedGain: 1.45,
			lowpassHz: 6400,
			rate: 1.12,
			cues: { axle: { gain: 1.8, every: [1.4, 1.9] } },
		},
	},
	idle: {
		wheel: {
			bedGain: 0.1,
			lowpassHz: 420,
			cues: { axle: { enabled: false }, drip: { gain: 1.5, every: [1.6, 3.6] } },
		},
	},
}
for (const [id, label] of [
	['oldtown', '舊地城'],
	['sentinel', '木人街'],
	['warden', '趕集日'],
] as const) {
	registerAmbienceSpec({ ...OLDTOWN, id, label })
}

/** 山門後面到礦工住處的路：悶住的低風，坑木吃力、岩縫滴水，沒有人聲 */
registerAmbienceSpec({
	id: 'passage',
	label: '門後',
	bedUrl: '/sfx/amb_hall.m4a',
	bedGain: 0.7,
	lowpassHz: 980,
	cues: [
		{
			id: 'plank',
			label: '坑木吃力',
			layers: [L('plank', 2, 0.18, 0, 0.8)],
			every: [6.5, 14],
			lowpassHz: 1700,
			panSpread: 0.6,
		},
		{
			id: 'drip',
			label: '岩縫滴水',
			layers: [L('drip', 3, 0.2, 0, 0.95)],
			every: [4.2, 9.5],
			lowpassHz: 3000,
			panSpread: 0.7,
		},
		{
			id: 'grit',
			label: '碎屑滑落',
			layers: [L('grit', 2, 0.17, 0, 0.92)],
			every: [8, 17],
			lowpassHz: 2200,
			panSpread: 0.6,
		},
	],
})

/** 風井底下到孩子坑道：越走越悶，燈芯的細響，偶爾一聲很遠的敲牆 */
for (const [id, label, bedGain] of [
	['dimming', '漸暗', 0.62],
	['queue', '排隊的人', 0.74],
	['haulway', '吊料道', 0.66],
	['freight', '卸貨場', 0.74],
] as const) {
	registerAmbienceSpec({
		id,
		label,
		bedUrl: '/sfx/amb_cradle.m4a',
		bedGain,
		lowpassHz: 860,
		cues: [
			{
				id: 'wick',
				label: '燈芯細響',
				layers: [L('wick', 2, 0.15, 0, 0.94)],
				every: [5.5, 12],
				lowpassHz: 2600,
				panSpread: 0.4,
			},
			{
				id: 'drip',
				label: '岩縫滴水',
				layers: [L('drip', 3, 0.17, 0, 0.86)],
				every: [6, 13],
				lowpassHz: 2400,
				panSpread: 0.7,
			},
			{
				id: 'farKnock',
				label: '很遠的敲牆',
				layers: [L('wall_knock_far', 1, 0.16, 0, 0.9)],
				every: [15, 27],
				lowpassHz: 520,
				panSpread: 0.2,
			},
		],
	})
}

/** 煙道到豎井：整座塔的弦在很遠的地方低低地響，鐵被拉得吃力，偶爾有東西滑進井裡 */
for (const [id, label, bedGain, lowpassHz] of [
	['flue', '煙道', 0.5, 900],
	['well', '豎井', 0.72, 1600],
] as const) {
	registerAmbienceSpec({
		id,
		label,
		bedUrl: '/sfx/amb_shaft.m4a',
		bedGain,
		lowpassHz,
		cues: [
			{
				id: 'hum',
				label: '弦鳴',
				layers: [L('hum_deep', 1, 0.3, 0, 0.8)],
				every: [6, 12],
				lowpassHz: 900,
				panSpread: 0.5,
			},
			{
				id: 'strain',
				label: '鐵被拉緊',
				layers: [L('rig_strain', 2, 0.13, 0, 0.6)],
				every: [9, 18],
				lowpassHz: 1800,
				panSpread: 0.7,
			},
			{
				id: 'grit',
				label: '碎屑掉進井裡',
				layers: [L('grit', 2, 0.14, 0, 0.8)],
				every: [11, 22],
				lowpassHz: 2000,
				panSpread: 0.7,
			},
		],
	})
}
