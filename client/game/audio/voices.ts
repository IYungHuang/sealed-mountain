// 每隻魔王的專屬聲音實作與登記表。招式 id 對齊 src/rules/bosses/；未自訂項目明確退回 RECIPES。
import { type AudioEnv, type BufferBank, L, type VoicePool } from './types.js'
import { SampledVoice, type SampledVoiceSpec, Voice } from './voice.js'

export type VoiceFactory = (env: AudioEnv, bank: BufferBank, pool: VoicePool) => Voice

const VOICES = new Map<string, VoiceFactory>()

export function registerVoice(id: string, factory: VoiceFactory): void {
	VOICES.set(id, factory)
}

export function registerVoiceSpec(spec: SampledVoiceSpec): void {
	registerVoice(spec.id, (env, bank, pool) => new SampledVoice(env, bank, pool, spec))
}

export function hasVoice(id: string): boolean {
	return VOICES.has(id)
}

export function registeredVoiceIds(): string[] {
	return [...VOICES.keys()]
}

export function createVoice(id: string, env: AudioEnv, bank: BufferBank, pool: VoicePool): Voice {
	const make = VOICES.get(id)
	if (make) return make(env, bank, pool)
	return new SampledVoice(env, bank, pool, { id, label: id })
}

/** 門衛隊長布倫（brann.ts）：盾與石門的重量 */
export class BrannVoice extends SampledVoice {
	static readonly SPEC: SampledVoiceSpec = {
		id: 'brann',
		label: '門衛隊長 布倫',
		moves: {
			// 盾擊 [1000, 1700]
			bash: {
				charge: {
					layers: [L('armor', 2, 0.42, 0, 0.92), L('shield', 2, 0.24, 0.08, 0.78)],
				},
				release: {
					perHit: true,
					layers: [L('armor', 2, 0.34, 0, 1.05), L('shield', 2, 0.38, 0.03, 0.95)],
				},
				land: {
					layers: [L('shield', 2, 0.56, 0, 0.86), L('stone_groan', 2, 0.26, 0.03, 0.95)],
				},
			},
			// 迴身斬 [950, 1800]
			sweep: {
				charge: {
					layers: [L('armor', 2, 0.44, 0, 0.98)],
				},
				release: {
					perHit: true,
					layers: [L('armor', 2, 0.36, 0, 1.14), L('shield', 2, 0.28, 0.04, 1.08)],
				},
				land: {
					layers: [L('shield', 2, 0.48, 0, 0.92), L('grit', 2, 0.22, 0.05, 0.9)],
				},
			},
			// 衝撞 [1500]
			charge: {
				charge: {
					layers: [L('armor', 2, 0.48, 0, 0.82), L('gate_latch', 2, 0.3, 0.06, 0.76)],
				},
				release: {
					layers: [
						L('armor', 2, 0.45, 0, 1.08),
						L('armor', 2, 0.42, 0.16, 0.96),
						L('shield', 2, 0.34, 0.28, 0.84),
					],
				},
				land: {
					layers: [
						L('shield', 2, 0.62, 0, 0.72),
						L('stone_groan', 2, 0.42, 0.02, 0.82),
						L('grit', 2, 0.28, 0.12, 0.85),
					],
				},
			},
			// 落鎖 [900, 1600, 2500]
			lock: {
				charge: {
					layers: [L('gate_latch', 2, 0.48, 0, 0.88), L('armor', 2, 0.32, 0.05, 0.86)],
				},
				release: {
					perHit: true,
					layers: [L('gate_latch', 2, 0.42, 0, 0.96), L('armor', 2, 0.26, 0.03, 0.9)],
				},
				land: {
					layers: [
						L('gate_latch', 2, 0.58, 0, 0.78),
						L('shield', 2, 0.44, 0.02, 0.76),
						L('stone_groan', 2, 0.34, 0.06, 0.86),
					],
				},
			},
		},
		events: {
			hurt: {
				layers: [L('shield', 2, 0.46, 0, 0.94), L('armor', 2, 0.34, 0.02, 0.88)],
			},
			phase: {
				layers: [
					L('stone_groan', 2, 0.55, 0, 0.74),
					L('shield', 2, 0.5, 0.05, 0.72),
					L('gate_latch', 2, 0.42, 0.14, 0.7),
				],
			},
			down: {
				layers: [
					L('armor', 2, 0.5, 0, 0.76),
					L('shield', 2, 0.52, 0.12, 0.68),
					L('gate_latch', 2, 0.38, 0.26, 0.66),
				],
			},
		},
	}

	constructor(env: AudioEnv, bank: BufferBank, pool: VoicePool) {
		super(env, bank, pool, BrannVoice.SPEC)
	}
}

/** 礦工住處領班（miners.ts GAFFER）：大錘、鐵鏈與喘息號令 */
export class GafferVoice extends SampledVoice {
	static readonly SPEC: SampledVoiceSpec = {
		id: 'gaffer',
		label: '領班',
		moves: {
			// 掄錘 [1000, 1800]
			swing: {
				charge: {
					layers: [L('chain', 2, 0.4, 0, 0.88), L('cough', 2, 0.28, 0.05, 0.72)],
				},
				release: {
					perHit: true,
					layers: [L('chain', 2, 0.36, 0, 0.98), L('pick', 2, 0.32, 0.04, 0.72)],
				},
				land: {
					layers: [L('pick', 2, 0.56, 0, 0.66), L('chain', 2, 0.28, 0.04, 0.82)],
				},
			},
			// 裂地 [1400]
			crack: {
				charge: {
					layers: [L('chain', 2, 0.44, 0, 0.8), L('snort', 2, 0.32, 0.04, 0.66)],
				},
				release: {
					layers: [L('chain', 2, 0.42, 0, 0.86), L('pick', 2, 0.38, 0.06, 0.64)],
				},
				land: {
					layers: [
						L('pick', 2, 0.6, 0, 0.58),
						L('hum_deep', 1, 0.42, 0.04, 0.95),
						L('cough', 2, 0.26, 0.1, 0.62),
					],
				},
			},
			// 拖行 [1300]
			drag: {
				charge: {
					layers: [L('chain', 2, 0.5, 0, 0.84)],
				},
				release: {
					layers: [L('chain', 2, 0.52, 0, 1.04), L('chain', 2, 0.38, 0.14, 0.9)],
				},
				land: {
					layers: [L('chain', 2, 0.46, 0, 0.78), L('pick', 2, 0.48, 0.02, 0.68)],
				},
			},
			// 點名 [900, 1600, 2400]
			roll: {
				charge: {
					layers: [L('pick', 2, 0.38, 0, 0.78), L('cough', 2, 0.34, 0.04, 0.68)],
				},
				release: {
					perHit: true,
					layers: [L('pick', 2, 0.44, 0, 0.74), L('chain', 2, 0.32, 0.03, 0.86)],
				},
				land: {
					layers: [L('pick', 2, 0.52, 0, 0.62), L('hum_deep', 1, 0.36, 0.04, 0.9)],
				},
			},
		},
		events: {
			hurt: {
				layers: [L('cough', 2, 0.42, 0, 0.7), L('chain', 2, 0.32, 0.02, 0.88)],
			},
			phase: {
				layers: [
					L('pick', 2, 0.56, 0, 0.56),
					L('chain', 2, 0.48, 0.06, 0.78),
					L('hum_deep', 1, 0.46, 0.1, 0.84),
				],
			},
			down: {
				layers: [
					L('chain', 2, 0.52, 0, 0.74),
					L('pick', 2, 0.48, 0.12, 0.58),
					L('plank', 2, 0.3, 0.2, 0.76),
				],
			},
		},
	}

	constructor(env: AudioEnv, bank: BufferBank, pool: VoicePool) {
		super(env, bank, pool, GafferVoice.SPEC)
	}
}

/** 礦工（miners.ts MINER）：十字鎬與滲毒悶咳吐息 */
export class MinerVoice extends SampledVoice {
	static readonly SPEC: SampledVoiceSpec = {
		id: 'miner',
		label: '礦工',
		moves: {
			// 撲鎬 [1100]
			lunge: {
				charge: {
					layers: [L('cough', 2, 0.32, 0, 0.96), L('pick', 2, 0.24, 0.05, 1.08)],
				},
				release: {
					layers: [L('pick', 2, 0.42, 0, 1.12)],
				},
				land: {
					layers: [L('pick', 2, 0.54, 0, 0.94)],
				},
			},
			// 往前擠 [1350, 2050]
			shove: {
				charge: {
					layers: [L('cough', 2, 0.4, 0, 0.86), L('chain', 2, 0.2, 0.08, 0.9)],
				},
				release: {
					layers: [L('chain', 2, 0.32, 0, 0.8)],
				},
				land: {
					layers: [L('pick', 2, 0.5, 0, 0.72), L('cough', 2, 0.3, 0.04, 0.8)],
				},
			},
			// 擲鎬 [1250]
			hurl: {
				charge: {
					layers: [L('pick', 2, 0.3, 0, 1.16), L('chain', 2, 0.18, 0.04, 1.25)],
				},
				release: {
					layers: [L('pick', 2, 0.38, 0, 1.32), L('pick', 2, 0.26, 0.11, 1.44)],
				},
				land: {
					layers: [L('pick', 2, 0.52, 0, 1.02), L('drip', 3, 0.14, 0.06, 0.8)],
				},
			},
			// 吐息 [1000]
			cough: {
				charge: {
					layers: [L('cough', 2, 0.38, 0, 0.82)],
				},
				release: {
					layers: [L('cough', 2, 0.56, 0, 0.96), L('cough', 2, 0.36, 0.12, 0.82)],
				},
				land: {
					layers: [L('cough', 2, 0.28, 0, 0.68), L('drip', 3, 0.2, 0.04, 0.75)],
				},
			},
		},
		events: {
			hurt: {
				layers: [L('cough', 2, 0.44, 0, 1.04), L('pick', 2, 0.24, 0.02, 0.96)],
			},
			phase: {
				layers: [L('cough', 2, 0.48, 0, 0.88), L('pick', 2, 0.36, 0.08, 0.9)],
			},
			down: {
				layers: [L('pick', 2, 0.44, 0, 0.84), L('cough', 2, 0.34, 0.06, 0.74)],
			},
		},
	}

	constructor(env: AudioEnv, bank: BufferBank, pool: VoicePool) {
		super(env, bank, pool, MinerVoice.SPEC)
	}
}

/** 坑馬（miners.ts HORSE）：馬蹄、鼻息與頸圈鐵鏈 */
export class PitHorseVoice extends SampledVoice {
	static readonly SPEC: SampledVoiceSpec = {
		id: 'horse',
		label: '坑馬',
		moves: {
			// 奔街 [1500]
			gallop: {
				charge: {
					layers: [
						L('snort', 2, 0.48, 0, 0.96),
						L('hoof', 3, 0.3, 0.08, 0.94),
						L('chain', 2, 0.24, 0.05, 1.08),
					],
				},
				release: {
					layers: [
						L('hoof', 3, 0.46, 0, 1.06),
						L('hoof', 3, 0.48, 0.11, 1.02),
						L('hoof', 3, 0.5, 0.23, 1.08),
						L('chain', 2, 0.28, 0.06, 1.12),
					],
				},
				land: {
					layers: [
						L('hoof', 3, 0.58, 0, 0.82),
						L('snort', 2, 0.38, 0.03, 0.88),
						L('chain', 2, 0.3, 0.05, 0.94),
					],
				},
			},
			// 踏蹄 [1100, 1700]
			rear: {
				charge: {
					layers: [L('snort', 2, 0.52, 0, 1.08), L('chain', 2, 0.28, 0.04, 1.02)],
				},
				release: {
					perHit: true,
					layers: [L('hoof', 3, 0.46, 0, 0.98), L('snort', 2, 0.28, 0.02, 1.02)],
				},
				land: {
					layers: [L('hoof', 3, 0.56, 0, 0.84), L('plank', 2, 0.24, 0.03, 0.86)],
				},
			},
			// 後踢 [900]
			kick: {
				charge: {
					layers: [L('snort', 2, 0.42, 0, 0.9), L('hoof', 3, 0.32, 0.04, 0.92)],
				},
				release: {
					layers: [L('hoof', 3, 0.5, 0, 1.14), L('chain', 2, 0.26, 0.02, 1.1)],
				},
				land: {
					layers: [L('hoof', 3, 0.6, 0, 0.78), L('plank', 2, 0.28, 0.02, 0.8)],
				},
			},
		},
		events: {
			hurt: {
				layers: [L('snort', 2, 0.5, 0, 1.12), L('hoof', 3, 0.32, 0.04, 0.96)],
			},
			phase: {
				layers: [L('snort', 2, 0.54, 0, 0.94), L('hoof', 3, 0.42, 0.1, 0.9)],
			},
			down: {
				layers: [
					L('snort', 2, 0.48, 0, 0.76),
					L('hoof', 3, 0.44, 0.1, 0.78),
					L('chain', 2, 0.34, 0.18, 0.84),
				],
			},
		},
	}

	constructor(env: AudioEnv, bank: BufferBank, pool: VoicePool) {
		super(env, bank, pool, PitHorseVoice.SPEC)
	}
}

/** 風井的黑翼（blackwing.ts）：巨大翅膀、爪、俯衝風切、群鳥撲來 */
export class BlackwingVoice extends SampledVoice {
	static readonly SPEC: SampledVoiceSpec = {
		id: 'blackwing',
		label: '黑翼',
		moves: {
			// 俯衝 [1500]
			stoop: {
				charge: {
					layers: [L('screech', 2, 0.46, 0, 0.98), L('wing_heavy', 2, 0.44, 0.06, 0.92)],
				},
				release: {
					layers: [L('stoop_shear', 2, 0.58, 0, 1.04), L('wing_heavy', 2, 0.32, 0.05, 1.12)],
				},
				land: {
					layers: [
						L('wing_heavy', 2, 0.56, 0, 0.76),
						L('talon', 2, 0.48, 0.02, 0.86),
						L('rig_strain', 2, 0.34, 0.06, 0.88),
					],
				},
			},
			// 振翅 [1000, 1800]
			gale: {
				charge: {
					layers: [L('wing_heavy', 2, 0.48, 0, 0.84)],
				},
				release: {
					perHit: true,
					layers: [L('wing_heavy', 2, 0.56, 0, 0.96), L('stoop_shear', 2, 0.38, 0.04, 0.92)],
				},
				land: {
					layers: [L('stoop_shear', 2, 0.42, 0, 0.82), L('rig_strain', 2, 0.34, 0.04, 0.94)],
				},
			},
			// 掠爪 [900, 1500]
			rake: {
				charge: {
					layers: [L('wing_heavy', 2, 0.4, 0, 1.02), L('talon', 2, 0.28, 0.05, 1.1)],
				},
				release: {
					perHit: true,
					layers: [L('talon', 2, 0.52, 0, 1.04), L('stoop_shear', 2, 0.3, 0.02, 1.18)],
				},
				land: {
					layers: [L('talon', 2, 0.54, 0, 0.9), L('rig_strain', 2, 0.28, 0.03, 1.06)],
				},
			},
			// 散羽 [900, 1500, 2100]
			scatter: {
				charge: {
					layers: [L('wing_heavy', 2, 0.44, 0, 1.14), L('flock', 2, 0.3, 0.05, 1.1)],
				},
				release: {
					perHit: true,
					layers: [L('flock', 2, 0.42, 0, 1.24), L('talon', 2, 0.34, 0.02, 1.32)],
				},
				land: {
					layers: [L('talon', 2, 0.44, 0, 1.22), L('rig_strain', 2, 0.2, 0.03, 1.18)],
				},
			},
			// 群襲 [900, 1250, 1600, 1950]
			mob: {
				charge: {
					layers: [
						L('screech', 2, 0.48, 0, 1.08),
						L('flock', 2, 0.44, 0.08, 1.0),
						L('flock', 2, 0.38, 0.2, 1.16),
					],
				},
				release: {
					perHit: true,
					layers: [
						L('flock', 2, 0.52, 0, 1.04),
						L('flock', 2, 0.42, 0.06, 1.22),
						L('talon', 2, 0.3, 0.03, 1.26),
					],
				},
				land: {
					layers: [L('flock', 2, 0.4, 0, 0.96), L('talon', 2, 0.34, 0.02, 1.14)],
				},
			},
		},
		events: {
			hurt: {
				layers: [L('screech', 2, 0.44, 0, 1.06), L('wing_heavy', 2, 0.36, 0.03, 0.98)],
			},
			phase: {
				layers: [
					L('screech', 2, 0.58, 0, 0.92),
					L('wing_heavy', 2, 0.5, 0.06, 0.86),
					L('flock', 2, 0.42, 0.16, 1.02),
				],
			},
			down: {
				layers: [
					L('screech', 2, 0.46, 0, 0.76),
					L('wing_heavy', 2, 0.54, 0.08, 0.72),
					L('rig_strain', 2, 0.38, 0.2, 0.82),
				],
			},
		},
	}

	constructor(env: AudioEnv, bank: BufferBank, pool: VoicePool) {
		super(env, bank, pool, BlackwingVoice.SPEC)
	}
}

/**
 * 靜默修女伊芙（eve.ts）：
 * - knock 三下敲牆對齊 hitOffsetsMs
 * - lantern 提燈鐵環聲
 * - gather 布料與吸氣
 * - hush 一聲「噓」後環境聲整個抽空
 * - spatial: false 強制所有本尊與分身同音色、同音量、正中央聲道，絕不洩漏真身
 */
export class EveVoice extends SampledVoice {
	static readonly SPEC: SampledVoiceSpec = {
		id: 'eve',
		label: '靜默修女 伊芙',
		spatial: false,
		moves: {
			// 敲壁 [900, 1500, 2100]
			knock: {
				charge: {
					layers: [L('cloth', 2, 0.26, 0, 0.94), L('inhale_eve', 2, 0.24, 0.04, 0.96)],
				},
				release: {
					perHit: true,
					layers: [L('wall_knock', 2, 0.54, 0, 0.98), L('wall_knock_far', 1, 0.22, 0.04, 0.9)],
				},
				land: {
					layers: [L('wall_knock', 2, 0.42, 0, 0.84), L('wall_knock_far', 1, 0.28, 0.05, 0.82)],
				},
			},
			// 舉燈 [1100, 1900]
			lantern: {
				charge: {
					layers: [L('lantern_ring', 2, 0.38, 0, 0.94), L('cloth', 2, 0.24, 0.04, 0.96)],
				},
				release: {
					perHit: true,
					layers: [L('lantern_ring', 2, 0.52, 0, 1.02), L('wick', 2, 0.2, 0.04, 1.04)],
				},
				land: {
					layers: [L('lantern_ring', 2, 0.4, 0, 0.88), L('wick', 2, 0.22, 0.03, 0.92)],
				},
			},
			// 攬近 [1200, 2000]
			gather: {
				charge: {
					layers: [L('cloth', 2, 0.44, 0, 0.92), L('inhale_eve', 2, 0.48, 0.04, 0.96)],
				},
				release: {
					perHit: true,
					layers: [L('cloth', 2, 0.52, 0, 1.02), L('inhale_eve', 2, 0.38, 0.03, 1.04)],
				},
				land: {
					layers: [L('cloth', 2, 0.42, 0, 0.84)],
				},
			},
			// 噓 [1500]：一聲「噓」後環境聲整個抽空
			hush: {
				charge: {
					layers: [L('inhale_eve', 2, 0.42, 0, 0.92), L('cloth', 2, 0.24, 0.03, 0.9)],
				},
				release: {
					layers: [L('hush', 2, 0.58, 0, 1.0)],
				},
				land: {
					layers: [L('cloth', 2, 0.2, 0, 0.82)],
				},
				effect: {
					vacuum: {
						holdMs: 3200,
						recoverMs: 4500,
						on: 'release',
						delayMs: 480,
					},
				},
			},
		},
		events: {
			hurt: {
				layers: [L('cloth', 2, 0.42, 0, 0.96), L('lantern_ring', 2, 0.32, 0.03, 1.06)],
			},
			phase: {
				layers: [L('hush', 2, 0.44, 0, 0.92), L('lantern_ring', 2, 0.38, 0.08, 0.86)],
			},
			down: {
				layers: [
					L('lantern_ring', 2, 0.46, 0, 0.82),
					L('cloth', 2, 0.44, 0.08, 0.8),
					L('wick', 2, 0.22, 0.16, 0.84),
				],
			},
		},
	}

	constructor(env: AudioEnv, bank: BufferBank, pool: VoicePool) {
		super(env, bank, pool, EveVoice.SPEC)
	}
}

/** 砌死坑道的計時者（timekeeper.ts）：石頭裡的發條。前兩幕身上滴答響，第三幕沒有人替他上發條，一聲都沒有 */
export class TimekeeperVoice extends SampledVoice {
	static readonly SPEC: SampledVoiceSpec = {
		id: 'timekeeper',
		label: '計時者',
		pulse: {
			beats: [
				[L('gate_latch', 2, 0.2, 0, 1.9), L('grit', 2, 0.06, 0, 1.5)],
				[L('gate_latch', 2, 0.16, 0, 1.55)],
			],
			every: [1000, 420],
			stages: [0, 1],
		},
		moves: {
			// 報時 [1000, 1900]
			toll: {
				charge: {
					layers: [L('gate_latch', 2, 0.4, 0, 0.8), L('stone_groan', 2, 0.3, 0.05, 0.9)],
				},
				release: {
					perHit: true,
					layers: [L('swing', 3, 0.34, 0, 0.6), L('grit', 2, 0.22, 0.02, 0.86)],
				},
				land: {
					layers: [L('slam', 3, 0.5, 0, 0.7), L('gong', 1, 0.2, 0.01, 0.5)],
				},
			},
			// 落錘 [1500]
			fall: {
				charge: {
					layers: [L('chain', 2, 0.34, 0, 0.7), L('stone_groan', 2, 0.44, 0.06, 0.76)],
				},
				release: {
					layers: [L('gate_latch', 2, 0.42, 0, 0.7), L('swing', 3, 0.42, 0.04, 0.48)],
				},
				land: {
					layers: [
						L('slam', 3, 0.62, 0, 0.55),
						L('rockbreak', 2, 0.44, 0.01, 0.7),
						L('rockfall', 3, 0.26, 0.16, 0.85),
					],
				},
			},
			// 迴擺 [900, 1500, 2100]
			sweep: {
				charge: {
					layers: [L('gate_latch', 2, 0.36, 0, 1.0), L('chain', 2, 0.26, 0.05, 0.86)],
				},
				release: {
					perHit: true,
					layers: [L('swing', 3, 0.36, 0, 0.72)],
				},
				land: {
					layers: [L('slam', 3, 0.38, 0, 0.9), L('grit', 2, 0.24, 0.02, 0.9)],
				},
			},
			// 封段 [1200]
			seal: {
				charge: {
					layers: [L('stone_groan', 2, 0.36, 0, 1.04), L('grit', 2, 0.26, 0.08, 0.8)],
				},
				release: {
					layers: [L('swing', 3, 0.34, 0, 0.62)],
				},
				land: {
					layers: [
						L('slam', 3, 0.46, 0, 0.78),
						L('shield', 2, 0.26, 0.06, 0.62),
						L('grit', 2, 0.3, 0.12, 0.72),
					],
				},
			},
		},
		events: {
			hurt: {
				layers: [L('rockbreak', 2, 0.26, 0, 1.2), L('gate_latch', 2, 0.24, 0.02, 1.2)],
			},
			phase: {
				layers: [L('stone_groan', 2, 0.56, 0, 0.66), L('chain', 2, 0.36, 0.08, 0.66)],
			},
			// 發條鬆掉
			down: {
				layers: [
					L('chain', 2, 0.42, 0, 0.6),
					L('gate_latch', 2, 0.34, 0.16, 0.66),
					L('slam', 3, 0.44, 0.34, 0.5),
				],
			},
		},
	}

	constructor(env: AudioEnv, bank: BufferBank, pool: VoicePool) {
		super(env, bank, pool, TimekeeperVoice.SPEC)
	}
}

/** 砌石像（timekeeper.ts MASON）：塞滿坑道的石頭在地上拖，每一下都很慢 */
export class MasonVoice extends SampledVoice {
	static readonly SPEC: SampledVoiceSpec = {
		id: 'mason',
		label: '砌石像',
		moves: {
			// 砌牆 [1300]
			lay: {
				charge: {
					layers: [L('stone_groan', 2, 0.46, 0, 0.7), L('grit', 2, 0.3, 0.1, 0.66)],
				},
				release: {
					layers: [L('grit', 2, 0.36, 0, 0.6), L('shield', 2, 0.2, 0.05, 0.56)],
				},
				land: {
					layers: [
						L('slam', 3, 0.44, 0, 0.66),
						L('shield', 2, 0.3, 0.07, 0.55),
						L('shield', 2, 0.24, 0.24, 0.6),
					],
				},
			},
			// 推石 [1500]
			push: {
				charge: {
					layers: [L('stone_groan', 2, 0.52, 0, 0.6), L('hum_deep', 1, 0.34, 0.04, 0.8)],
				},
				release: {
					layers: [L('grit', 2, 0.44, 0, 0.54), L('stone_groan', 2, 0.34, 0.04, 0.8)],
				},
				land: {
					layers: [
						L('slam', 3, 0.6, 0, 0.46),
						L('rockbreak', 2, 0.42, 0.02, 0.62),
						L('grit', 2, 0.34, 0.14, 0.6),
					],
				},
			},
			// 扒地 [1000, 1700]
			rake: {
				charge: {
					layers: [L('stone_groan', 2, 0.4, 0, 0.82)],
				},
				release: {
					perHit: true,
					layers: [L('grit', 2, 0.44, 0, 0.7), L('swing', 3, 0.24, 0.02, 0.46)],
				},
				land: {
					layers: [L('slam', 3, 0.42, 0, 0.62), L('rockfall', 3, 0.3, 0.05, 0.76)],
				},
			},
			// 石灰 [1100]
			breath: {
				charge: {
					layers: [L('hum_deep', 1, 0.4, 0, 0.72), L('grit', 2, 0.24, 0.12, 0.9)],
				},
				release: {
					layers: [L('wing_heavy', 2, 0.34, 0, 0.6), L('grit', 2, 0.3, 0.06, 1.1)],
				},
				land: {
					layers: [L('wing_heavy', 2, 0.26, 0, 0.74), L('cough', 2, 0.2, 0.18, 0.92)],
				},
			},
		},
		events: {
			hurt: {
				layers: [L('rockbreak', 2, 0.34, 0, 0.8), L('stone_groan', 2, 0.24, 0.03, 0.9)],
			},
			phase: {
				layers: [L('stone_groan', 2, 0.6, 0, 0.54), L('hum_deep', 1, 0.44, 0.06, 0.7)],
			},
			down: {
				layers: [
					L('stone_groan', 2, 0.5, 0, 0.5),
					L('slam', 3, 0.56, 0.24, 0.42),
					L('rockfall', 3, 0.4, 0.34, 0.6),
				],
			},
		},
	}

	constructor(env: AudioEnv, bank: BufferBank, pool: VoicePool) {
		super(env, bank, pool, MasonVoice.SPEC)
	}
}

/** 守弦槍手（stringer.ts）：皮帶、鐵扣與絞弦。槍聲本身跟著槍口的火光走，見 shots.js，這裡只有扳機與跳彈 */
export class StringerVoice extends SampledVoice {
	private static readonly COCK = {
		layers: [L('gate_latch', 2, 0.34, 0, 1.5), L('armor', 2, 0.2, 0.05, 1.1)],
	}
	private static readonly RICOCHET = {
		layers: [L('clang', 3, 0.22, 0, 1.5), L('grit', 2, 0.2, 0.03, 1.1)],
	}
	static readonly SPEC: SampledVoiceSpec = {
		id: 'stringer',
		label: '守弦槍手',
		moves: {
			// 沿弦 [1300]：先把弦絞緊
			along: {
				charge: {
					layers: [L('chain', 2, 0.32, 0, 1.3), L('gate_latch', 2, 0.32, 0.3, 1.4)],
				},
				release: StringerVoice.COCK,
				land: StringerVoice.RICOCHET,
			},
			// 齊鳴 [1300, 2000]：所有的弦一起響
			chord: {
				charge: {
					layers: [L('hum_deep', 1, 0.36, 0, 1.5), L('chain', 2, 0.36, 0.06, 1.1)],
				},
				release: { perHit: true, ...StringerVoice.COCK },
				land: {
					layers: [L('clang', 3, 0.22, 0, 1.4), L('hum_deep', 1, 0.24, 0.02, 1.8)],
				},
			},
			// 散射 [900, 1450]
			scatter: {
				charge: {
					layers: [L('gate_latch', 2, 0.36, 0, 1.6), L('gate_latch', 2, 0.26, 0.16, 1.75)],
				},
				release: { perHit: true, ...StringerVoice.COCK },
				land: StringerVoice.RICOCHET,
			},
			// 墜鉤 [1150, 1600]：鉤著弦滑過來，槍柄的鐵墩砸下去
			drop: {
				charge: {
					layers: [L('chain', 2, 0.42, 0, 1.5), L('armor', 2, 0.3, 0.1, 0.9)],
				},
				release: {
					perHit: true,
					layers: [L('swing', 3, 0.34, 0, 0.7), L('chain', 2, 0.26, 0.03, 1.2)],
				},
				land: {
					layers: [L('slam', 3, 0.5, 0, 0.7), L('clang', 3, 0.26, 0.01, 0.7)],
				},
			},
		},
		events: {
			hurt: {
				layers: [L('armor', 2, 0.36, 0, 0.84), L('cough', 2, 0.22, 0.05, 0.8)],
			},
			// 捲盤的蓋子鬆脫，弦整捲甩出來
			phase: {
				layers: [
					L('gate_latch', 2, 0.44, 0, 0.8),
					L('chain', 2, 0.48, 0.1, 1.5),
					L('hum_deep', 1, 0.36, 0.2, 1.3),
				],
			},
			down: {
				layers: [
					L('chain', 2, 0.4, 0, 0.8),
					L('armor', 2, 0.42, 0.2, 0.72),
					L('slam', 3, 0.34, 0.5, 0.6),
				],
			},
		},
	}

	constructor(env: AudioEnv, bank: BufferBank, pool: VoicePool) {
		super(env, bank, pool, StringerVoice.SPEC)
	}
}

registerVoice('brann', (env, bank, pool) => new BrannVoice(env, bank, pool))
registerVoice('gaffer', (env, bank, pool) => new GafferVoice(env, bank, pool))
registerVoice('miner', (env, bank, pool) => new MinerVoice(env, bank, pool))
// 排隊的人跟礦工是同一種人；排第一的多一招敲牆
registerVoiceSpec({ ...MinerVoice.SPEC, id: 'waiting', label: '排隊的人' })
registerVoiceSpec({
	...MinerVoice.SPEC,
	id: 'front',
	label: '排第一的人',
	moves: {
		...MinerVoice.SPEC.moves,
		// 敲三下 [1100, 2000, 2900]
		knock: {
			charge: { layers: [L('cough', 2, 0.34, 0, 0.8)] },
			release: { perHit: true, layers: [L('wall_knock', 2, 0.6, 0, 0.9)] },
			land: {
				layers: [L('wall_knock', 2, 0.5, 0, 0.78), L('wall_knock_far', 1, 0.3, 0.05, 0.8)],
			},
		},
	},
})
registerVoice('horse', (env, bank, pool) => new PitHorseVoice(env, bank, pool))
registerVoice('blackwing', (env, bank, pool) => new BlackwingVoice(env, bank, pool))
registerVoice('eve', (env, bank, pool) => new EveVoice(env, bank, pool))
registerVoice('timekeeper', (env, bank, pool) => new TimekeeperVoice(env, bank, pool))
registerVoice('mason', (env, bank, pool) => new MasonVoice(env, bank, pool))

// 其餘既有敵人明確登記退回現有 RECIPES（維持既有聽感、0 新增檔案）
for (const [id, label] of [
	['herlan', '閉門王 赫蘭'],
	['guard', '石衛'],
	['hauler', '搬石衛'],
] as const) {
	registerVoiceSpec({
		id,
		label,
		defaultFallbacks: {
			charge: 'roar',
			release: 'swoosh',
			land: 'slam',
			hurt: 'hurt',
			phase: 'roar',
			down: 'collapse',
		},
	})
}

/** 旋臂木人：木頭、麻繩、鐵鏈，沒有喉嚨。出手前先聽見立柱被擰緊 */
const QUINTAIN: Omit<SampledVoiceSpec, 'id' | 'label'> = (() => {
	const wind = {
		layers: [L('rig_strain', 2, 0.42, 0, 0.8), L('chain', 2, 0.26, 0.18, 1.1)],
	}
	const sweep = {
		perHit: true,
		layers: [L('swing', 3, 0.42, 0, 0.72), L('chain', 2, 0.28, 0.04, 1.25)],
	}
	const thud = { layers: [L('slam', 3, 0.4, 0, 1.15), L('plank', 2, 0.4, 0.02, 0.8)] }
	const act = { charge: wind, release: sweep, land: thud }
	return {
		moves: Object.fromEntries(
			['slam', 'swing', 'combo', 'quake', 'crush', 'stomp'].map((id) => [id, act]),
		),
		events: {
			hurt: { layers: [L('plank', 2, 0.42, 0, 0.9), L('cloth', 2, 0.3, 0.01, 0.8)] },
			down: {
				layers: [
					L('rig_strain', 2, 0.5, 0, 0.6),
					L('plank', 2, 0.5, 0.35, 0.6),
					L('chain', 2, 0.4, 0.6, 0.9),
					L('slam', 3, 0.5, 0.68, 0.7),
				],
			},
		},
	}
})()
registerVoiceSpec({ ...QUINTAIN, id: 'post', label: '旋臂木人' })
registerVoiceSpec({ ...QUINTAIN, id: 'rigged', label: '掛袋木人' })
registerVoice('stringer', (env, bank, pool) => new StringerVoice(env, bank, pool))

/** 盤在塔外的巨龍：翅膀一下一下很慢，叫聲隔著整座山 */
registerVoiceSpec({
	id: 'dragon',
	label: '巨龍（塔外）',
	moves: {
		breath: { release: { layers: [L('hum_deep', 1, 0.14, 0, 0.6), L('hush', 2, 0.2, 0.2, 0.34)] } },
		pass: {
			release: {
				layers: [
					L('wing_heavy', 2, 0.42, 0.9, 0.36),
					L('wing_heavy', 2, 0.5, 3.1, 0.33),
					L('wing_heavy', 2, 0.34, 5.6, 0.34),
					L('hum_deep', 1, 0.2, 0.4, 0.42),
					L('stone_groan', 2, 0.2, 3.4, 0.42),
				],
			},
		},
		call: { release: { layers: [L('roar', 2, 0.14, 0, 0.27), L('hum_deep', 1, 0.16, 0.3, 0.36)] } },
		stir: {
			release: { layers: [L('stone_groan', 2, 0.3, 0, 0.36), L('hum_deep', 1, 0.2, 0.6, 0.4)] },
		},
	},
})

/** 看水口的三頭犬：不下場，只有鼻息、走過的低響與遠處的叫聲。取樣放慢到不像任何一種狗 */
registerVoiceSpec({
	id: 'hound',
	label: '三頭犬（遠處）',
	moves: {
		breath: { release: { layers: [L('snort', 2, 0.3, 0, 0.42), L('hush', 2, 0.16, 0.1, 0.5)] } },
		pass: {
			release: {
				layers: [
					L('hum_deep', 1, 0.2, 0, 0.55),
					L('grit', 2, 0.12, 0.6, 0.6),
					L('chain', 2, 0.07, 1.4, 0.5),
				],
			},
		},
		call: { release: { layers: [L('roar', 2, 0.1, 0, 0.36), L('hum_deep', 1, 0.14, 0.2, 0.5)] } },
		stir: {
			release: { layers: [L('stone_groan', 2, 0.18, 0, 0.5), L('snort', 2, 0.24, 1.5, 0.36)] },
		},
	},
})

/** 哥布林：聽得到的是手上的東西與腳步，不叫囂。同一族共用受擊與倒下的聲音 */
const GOBLIN_EVENTS: SampledVoiceSpec['events'] = {
	hurt: { layers: [L('cough', 2, 0.34, 0, 1.35), L('cloth', 2, 0.3, 0.02, 1.05)] },
	phase: { layers: [L('chain', 2, 0.5, 0, 0.85), L('cough', 2, 0.36, 0.1, 1.1)] },
	down: { layers: [L('cloth', 2, 0.46, 0, 0.85), L('plank', 2, 0.3, 0.12, 0.95)] },
}
const beats = (
	charge: ReturnType<typeof L>[],
	release: ReturnType<typeof L>[],
	land: ReturnType<typeof L>[],
	perHit = false,
) => ({ charge: { layers: charge }, release: { perHit, layers: release }, land: { layers: land } })

registerVoiceSpec({
	id: 'scrapper',
	label: '拾荒鬼',
	events: GOBLIN_EVENTS,
	moves: {
		pounce: beats(
			[L('cloth', 2, 0.32, 0, 1.2), L('grit', 2, 0.28, 0.06, 1.3)],
			[L('swing', 3, 0.42, 0, 1.2)],
			[L('plank', 2, 0.46, 0, 1.1), L('grit', 2, 0.28, 0.03, 1.1)],
		),
		pot: beats(
			[L('drip', 3, 0.3, 0, 0.8), L('cloth', 2, 0.24, 0.05, 1.15)],
			[L('swing', 3, 0.34, 0, 1.35)],
			[L('burst', 1, 0.42, 0, 1.15), L('drip', 3, 0.34, 0.08, 0.7)],
		),
		tug: beats(
			[L('plank', 2, 0.32, 0, 1.2)],
			[L('swing', 3, 0.36, 0, 1.05), L('cloth', 2, 0.26, 0.04, 1)],
			[L('plank', 2, 0.42, 0, 0.95)],
		),
	},
})
registerVoiceSpec({
	id: 'bolter',
	label: '弩手',
	events: GOBLIN_EVENTS,
	moves: {
		bolt: beats(
			[L('rig_strain', 2, 0.4, 0, 1.35)],
			[L('plank', 2, 0.4, 0, 1.5), L('swing', 3, 0.3, 0.02, 1.5)],
			[L('pick', 2, 0.34, 0, 1.3)],
		),
		butt: beats(
			[L('cloth', 2, 0.3, 0, 1.1)],
			[L('swing', 3, 0.36, 0, 1.1)],
			[L('plank', 2, 0.48, 0, 0.85)],
		),
	},
})
registerVoiceSpec({
	id: 'chief',
	label: '鏈主',
	events: GOBLIN_EVENTS,
	moves: {
		smash: beats(
			[L('chain', 2, 0.5, 0, 0.8), L('stone_groan', 2, 0.22, 0.1, 1.1)],
			[L('chain', 2, 0.42, 0, 1), L('swing', 3, 0.4, 0.02, 0.75)],
			[L('rockbreak', 2, 0.56, 0, 0.9), L('chain', 2, 0.4, 0.05, 0.75)],
		),
		whirl: beats(
			[L('chain', 2, 0.48, 0, 0.95)],
			[L('swing', 3, 0.48, 0, 0.7), L('chain', 2, 0.34, 0.03, 1.1)],
			[L('slam', 3, 0.44, 0, 1.05), L('chain', 2, 0.32, 0.04, 0.9)],
			true,
		),
		haul: beats(
			[L('chain', 2, 0.42, 0, 1.15)],
			[L('chain', 2, 0.52, 0, 1.3), L('swing', 3, 0.34, 0, 0.95)],
			[L('chain', 2, 0.54, 0, 0.7), L('clang', 3, 0.3, 0.02, 0.85)],
		),
	},
})
