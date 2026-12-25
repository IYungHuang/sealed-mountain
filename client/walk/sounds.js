// 走路場景的聲音配方；素材來源見 assets/ATTRIBUTION.md
import { layer as L } from '../game/sound.js'

const recipes = {
	pace: [L('step', 4, 0.2)],
	run: [L('step', 4, 0.3, 0, 1.06), L('cloth', 2, 0.05)],
	take: [L('cloth', 2, 0.2, 0, 1.2), L('ui', 1, 0.16, 0.05)],
	sit: [L('cloth', 2, 0.26, 0, 0.85), L('plank', 2, 0.16, 0.08, 1.2)],
	/** 山門合上：門軸、撞上、整面牆落灰 */
	gateMove: [L('stone_groan', 2, 0.6, 0, 0.8), L('gate_latch', 2, 0.25)],
	gateShut: [
		L('slam', 3, 0.85, 0, 0.42),
		L('rockbreak', 2, 0.3, 0, 0.6),
		L('rockfall', 3, 0.3, 0.25, 0.8),
	],
	knock: [L('wall_knock', 2, 0.6), L('grit', 2, 0.22, 0.05)],
	knockFar: [L('wall_knock_far', 1, 0.55)],
	lantern: [L('lantern_ring', 2, 0.3)],
	/** 燈芯抖、燈熄掉 */
	wick: [L('wick', 2, 0.5)],
	snuff: [L('hush', 2, 0.22, 0, 1.3), L('wick', 2, 0.3, 0.02, 0.7)],
	coughFar: [L('cough', 2, 0.2, 0.3, 0.92)],
	grit: [L('grit', 2, 0.24)],
	/** 重物在軌道上停下來、石頭的腳步、牆上的牌子輕輕碰在一起 */
	haul: [
		L('rig_strain', 2, 0.4, 0, 0.6),
		L('plank', 2, 0.3, 0.1, 0.6),
		L('clang', 3, 0.14, 0.3, 0.5),
	],
	tread: [L('slam', 3, 0.3, 0, 0.6), L('grit', 2, 0.16, 0.02, 0.7)],
	tags: [
		L('lantern_ring', 2, 0.16, 0, 1.9),
		L('chain', 2, 0.12, 0.05, 1.5),
		L('lantern_ring', 2, 0.12, 0.3, 2.3),
	],
	gateThud: [
		L('slam', 3, 0.7, 0, 0.34),
		L('stone_groan', 2, 0.35, 0.05, 0.6),
		L('rockfall', 3, 0.16, 0.3, 0.8),
	],
	/** 導管裡還有東西在流；很多條弦一起低低地響；一條弦自己響 */
	conduit: [L('hum_deep', 1, 0.4, 0, 1.4), L('lantern_ring', 2, 0.1, 0.4, 0.6)],
	strings: [L('hum_deep', 1, 0.6, 0, 0.8), L('rig_strain', 2, 0.2, 0.3, 0.5)],
	string: [L('hum_deep', 1, 0.5, 0, 2.1), L('rig_strain', 2, 0.18, 0, 1.6)],
	embers: [L('fire', 2, 0.24, 0, 0.6)],
	pick: [L('pick', 2, 0.24, 0, 0.8)],
}
export const WALK_SOUNDS = {
	recipes,
	files: [
		...new Set(
			Object.values(recipes)
				.flat()
				.flatMap((l) => Array.from({ length: l.n }, (_, i) => `${l.pick}_${i + 1}`)),
		),
	],
}
