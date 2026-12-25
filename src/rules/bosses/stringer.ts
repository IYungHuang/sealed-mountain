// 失控的守弦槍手。議會派來守弦的人，弦斷了他還在守。沿著弦開槍，也沿著弦盪來盪去。
// 落腳的順序固定：看準他下一站，在他站上吊橋時把弦割斷。
import { angleFrom, dist, inShape, type Shape, type Vec } from '../arena.js'
import { AT_WELL, WELL_ARENA } from '../arenas/well.js'
import type { BossMove, Encounter, FoeDef, Scene } from '../bossdata.js'
import { Hop, Pounce, Stagger } from '../moves.js'
import { laneOf } from '../strings.js'

const LANE = 1
const byGap = (s: Scene): Vec[] =>
	[...s.heroes].sort((a, b) => dist(a, s.boss) - dist(b, s.boss) || a.x - b.x)
/** 還繃著的弦，站在上面的人多的在前 */
const lanes = (s: Scene): Shape[] => {
	const on = (shape: Shape) => s.heroes.filter((h) => inShape(shape, s.boss, h)).length
	return (s.strings ?? [])
		.map((it) => laneOf(it, LANE))
		.map((shape, i) => ({ shape, score: on(shape) + s.rnd(i) * 0.5 }))
		.sort((a, b) => b.score - a.score)
		.map((it) => it.shape)
}
const cone = (s: Scene, at: Vec = s.boss, half = 1.7): Shape => ({
	type: 'beam',
	angle: angleFrom(s.boss, at),
	half,
})

const ALONG: BossMove = {
	id: 'along',
	name: '沿弦',
	hitOffsetsMs: [1300],
	dmg: 24,
	heavy: [0],
	effects: [new Hop('perch')],
	aim: (s) => {
		const [a, b] = lanes(s)
		// 弦全斷了：剩下的只有他手上這把
		return a
			? [[a], [b ?? cone(s, byGap(s)[0])]]
			: [[cone(s, byGap(s)[0])], [cone(s, byGap(s).at(-1))]]
	},
}
/** 所有的弦一起響：只剩一條空著 */
const CHORD: BossMove = {
	id: 'chord',
	name: '齊鳴',
	hitOffsetsMs: [1300, 2000],
	dmg: 16,
	effects: [new Hop('perch')],
	aim: (s) => {
		const all = lanes(s)
		if (all.length < 2) return ALONG.aim(s)
		return [all.slice(0, 2), all.length > 2 ? [all[0], all[2]] : [all[0]]]
	},
}
const SCATTER: BossMove = {
	id: 'scatter',
	name: '散射',
	hitOffsetsMs: [900, 1450],
	dmg: 12,
	aim: (s) => {
		const all = byGap(s)
		return [[cone(s, all[0])], [cone(s, all.at(-1), 2.4)]]
	},
}
/** 鉤著弦盪過來，槍柄的鐵墩往下砸：落在誰面前，誰就有機會近身打他 */
const DROP: BossMove = {
	id: 'drop',
	name: '墜鉤',
	hitOffsetsMs: [1150, 1600],
	dmg: 13,
	effects: [new Pounce(), new Stagger(1)],
	aim: (s) => {
		const all = byGap(s)
		const at = (h: Vec = s.boss): Shape[] => [{ type: 'disc', x: h.x, z: h.z, r: 1.9 }]
		return [at(all[0]), at(all.at(-1))]
	},
}

export const STRINGER: FoeDef = {
	id: 'stringer',
	name: '守弦槍手',
	hp: [470, 900, 1380, 1850],
	power: [2.4, 2.8, 3, 3.3],
	turn: 1,
	body: 0.7,
	reel: 2000,
	near: 3,
	foot: 0.9,
	reach: 3,
	// 鉛衣擋火擋毒，怕水：鉛布吸飽了水又重又冷，弦鼓也會打滑
	resists: { fire: 0.2, poison: 0.25, water: -0.15, ice: -0.1 },
	phases: [
		{
			below: 1,
			moves: ['along', 'scatter', 'drop'],
			cycle: [['scatter'], ['drop'], ['along']],
			reach: 0,
			quick: 0.15,
			patience: 24_000,
		},
		{
			below: 0.5,
			moves: ['along', 'chord', 'scatter', 'drop'],
			cycle: [['drop'], ['along', 'chord'], ['scatter'], ['chord']],
			opener: 'chord',
			reach: 1,
			quick: 0.35,
			patience: 17_000,
		},
	],
	moves: [ALONG, CHORD, SCATTER, DROP],
}

export const STRINGER_FIGHT: Encounter = {
	id: 'well',
	name: '守弦槍手',
	age: 'brass',
	loot: ['stringGun'],
	...WELL_ARENA,
	packs: {
		knight: { salve: 1, mortar: 1 },
		mage: { salve: 1, frostSalt: 1 },
		archer: { salve: 1, dubbin: 1 },
		paladin: { salve: 2 },
	},
	foes: [{ id: 'stringer', foe: STRINGER, at: AT_WELL }],
}
