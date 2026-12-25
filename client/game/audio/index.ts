// 場景環境聲與魔王專屬音效公開入口
export {
	Ambience,
	type AmbienceSignals,
	type AmbienceStageOverride,
	CrossfadeBed,
	LayeredAmbience,
	type LayeredAmbienceSpec,
	type SporadicCueSpec,
	type WindModulationSpec,
} from './ambience.js'
export { FoeSounds, type Strike } from './foeSounds.js'
export { type EnterStageOptions, StageAudio } from './director.js'
export {
	type AmbienceFactory,
	CradleAmbience,
	createAmbience,
	HallAmbience,
	hasAmbience,
	QuartersAmbience,
	registerAmbience,
	registerAmbienceSpec,
	registeredAmbienceIds,
	SealedAmbience,
	ShaftAmbience,
} from './stages.js'
export {
	type ActiveVoice,
	type AudioBufferLike,
	type AudioCtxLike,
	type AudioEnv,
	type AudioNodeLike,
	AudioUnlocker,
	BufferBank,
	DEFAULT_MAX_VOICES,
	filesOfLayers,
	L,
	type LayerSpec,
	VoicePool,
} from './types.js'
export {
	type AmbienceSideEffect,
	type BossLifeEvent,
	type BossMoveVoiceSpec,
	type CueEntry,
	type MovePhase,
	type ResolvedCue,
	SampledVoice,
	type SampledVoiceSpec,
	Voice,
	type VoicePlayOptions,
} from './voice.js'
export {
	BlackwingVoice,
	BrannVoice,
	createVoice,
	EveVoice,
	GafferVoice,
	MasonVoice,
	TimekeeperVoice,
	hasVoice,
	MinerVoice,
	PitHorseVoice,
	registeredVoiceIds,
	registerVoice,
	registerVoiceSpec,
	type VoiceFactory,
} from './voices.js'
