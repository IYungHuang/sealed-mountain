// 等門開的礦工：死了還排著隊。在毒氣裡待久了，人和馬都滲滿了毒，見火就炸。領班帶著他們守住巷子。
import { angleFrom, dist, type Shape, type Vec } from '../arena.js'
import { Reshape, Rouse } from '../arenaChanges.js'
import { AT_QUARTERS, QUARTERS } from '../arenas/quarters.js'
import type { Encounter, FoeDef, Scene } from '../bossdata.js'
import { DefeatLeader } from '../goals.js'
import { Afflict, Bolt, Leave, Pounce, Splash, Stagger } from '../moves.js'

type Who = Scene['heroes'][number]
const disc = (at: Vec, r: number): Shape => ({ type: 'disc', x: at.x, z: at.z, r })
/** 只看看得到的人；全都躲著就當作都看得到（反正打不到，不會出手） */
const seenBy = (s: Scene): Scene => {
	const heroes = s.heroes.filter((h) => s.open?.(h) ?? true)
	return heroes.length ? { ...s, heroes } : s
}
/** 離最近那一個看得到的人多遠 */
const gapOf = (s: Scene): number => {
	const [h] = byGap(seenBy(s))
	return h ? dist(s.boss, h) : Infinity
}
const both = (s: Shape): [Shape[], Shape[]] => [[s], [s]]
/** 由近到遠 */
const byGap = ({ boss, heroes }: Scene): Who[] =>
	[...heroes].sort((a, b) => dist(boss, a) - dist(boss, b) || a.uid.localeCompare(b.uid))
/** 待在原地最久的 */
const settled = ({ heroes }: Scene): Who | undefined =>
	[...heroes].sort((a, b) => b.stay - a.stay || a.uid.localeCompare(b.uid))[0]

/** 毒傷不了他們多少，但會積在身上，點著了更痛 */
const SOAKED_IN = { poison: 0.4, fire: -0.2, water: 0.1, ice: 0, oil: -0.05 }

export const MINER: FoeDef = {
	id: 'miner',
	name: '礦工',
	hp: [66, 160, 245, 330],
	power: [0.81, 1.22, 1.52, 1.83],
	turn: 1,
	body: 0.6,
	reel: 1500,
	near: 2.6,
	foot: 0.6,
	reach: 2.6,
	gait: { pace: 4.2, gap: 1.8, girth: 1.4 },
	resists: SOAKED_IN,
	phases: [{ below: 1, moves: ['lunge', 'hurl', 'cough'], reach: 0, quick: 0.1, patience: 24_000 }],
	moves: [
		{
			id: 'lunge',
			name: '撲鎬',
			hitOffsetsMs: [1100],
			dmg: 14,
			effects: [new Pounce(), new Splash('poison')],
			fit: (s) => (gapOf(s) <= 4 ? 3 : 0),
			aim: (s) => both(disc(byGap(seenBy(s))[0] ?? s.boss, 1.5)),
		},
		{
			id: 'hurl',
			name: '擲鎬',
			hitOffsetsMs: [1250],
			dmg: 13,
			// 專挑站著不動的：躲在屋頂上也丟得到
			fit: (s) => (gapOf(s) > 3.2 ? 3 : 0.4),
			aim: (s) => both(disc(settled(seenBy(s)) ?? s.boss, 1.4)),
		},
		{
			id: 'cough',
			name: '吐息',
			hitOffsetsMs: [1000],
			dmg: 8,
			effects: [new Splash('poison'), new Leave('poison')],
			low: true,
			fit: () => 2,
			aim: (s) => both(disc(s.boss, 2.6)),
		},
	],
}

/** 巷子的走向：四個正方向裡最接近的那一個，所以牠只沿街衝，躲進橫巷就碰不到 */
const alongStreet = (angle: number): number => (Math.round(angle / (Math.PI / 2)) * Math.PI) / 2
const LANE = 8.5
export const HORSE: FoeDef = {
	id: 'horse',
	name: '坑馬',
	hp: [86, 210, 320, 430],
	power: [0.81, 1.18, 1.48, 1.76],
	turn: 1,
	body: 0.9,
	reel: 1700,
	near: 3,
	foot: 0.9,
	reach: 3,
	gait: { pace: 3.6, gap: 2.4, girth: 1.6 },
	resists: SOAKED_IN,
	phases: [{ below: 1, moves: ['gallop', 'rear', 'kick'], reach: 0, quick: 0, patience: 24_000 }],
	moves: [
		{
			id: 'gallop',
			name: '奔街',
			hitOffsetsMs: [1500],
			dmg: 24,
			heavy: [0],
			effects: [new Bolt(), new Stagger(1)],
			low: true,
			fit: () => 4,
			aim: (s) => {
				const [near] = byGap(seenBy(s))
				const run = (angle: number): Shape => ({ type: 'beam', angle, half: 1.1, far: LANE })
				const to = alongStreet(near ? angleFrom(s.boss, near) : s.facing)
				return [[run(to)], [run(to)]]
			},
		},
		{
			id: 'rear',
			name: '踏蹄',
			hitOffsetsMs: [1100, 1700],
			dmg: 12,
			fit: () => 2,
			aim: (s) => {
				const at = (k: number) =>
					disc({ x: s.boss.x + Math.sin(s.facing) * k, z: s.boss.z + Math.cos(s.facing) * k }, 2)
				return both(at(1.8))
			},
		},
		{
			id: 'kick',
			name: '後踢',
			hitOffsetsMs: [900],
			dmg: 18,
			effects: [new Stagger(1)],
			fit: () => 1.5,
			// 站在牠身後的，或整圈甩一遍
			aim: (s) => [
				[disc({ x: s.boss.x - Math.sin(s.facing) * 2, z: s.boss.z - Math.cos(s.facing) * 2 }, 2)],
				[{ type: 'ring', from: 0, to: 2.6 }],
			],
		},
	],
}

export const GAFFER: FoeDef = {
	id: 'gaffer',
	name: '領班',
	hp: [260, 590, 960, 1300],
	power: [0.9, 1.33, 1.63, 1.95],
	turn: 1,
	body: 1.2,
	reel: 2300,
	near: 4,
	foot: 1.5,
	reach: 4,
	// 個子大，窄巷擠不進去
	gait: { pace: 3.4, gap: 3.1, girth: 3 },
	resists: SOAKED_IN,
	phases: [
		{ below: 1, moves: ['swing', 'crack', 'drag'], reach: 0, quick: 0.15, patience: 26_000 },
		{
			below: 0.5,
			moves: ['swing', 'crack', 'drag', 'roll'],
			reach: 1,
			quick: 0.3,
			patience: 18_000,
			// 他敲開地縫，氣淹上來；倒下的又站起來排隊
			enter: [new Reshape('risen'), new Rouse('miner', 0.6), new Rouse('horse', 0.4)],
		},
	],
	moves: [
		{
			id: 'swing',
			name: '掄錘',
			hitOffsetsMs: [1000, 1800],
			dmg: 17,
			effects: [new Stagger(1), new Afflict('rattled')],
			fit: () => 4,
			aim: (s) => {
				const at = (a: number) =>
					disc({ x: s.boss.x + Math.sin(a) * 2.4, z: s.boss.z + Math.cos(a) * 2.4 }, 2.5)
				return [[at(s.facing)], [at(s.facing + Math.PI / 2), at(s.facing - Math.PI / 2)]]
			},
		},
		{
			id: 'crack',
			name: '裂地',
			hitOffsetsMs: [1400],
			dmg: 22,
			heavy: [0],
			effects: [new Splash('poison'), new Leave('poison')],
			fit: (s) => (gapOf(s) > 3 ? 2 : 1),
			aim: (s) => {
				const [near = s.boss, ...rest] = byGap(seenBy(s))
				return [[disc(near, 2)], [disc(rest.at(-1) ?? near, 2)]]
			},
		},
		{
			id: 'drag',
			name: '拖行',
			hitOffsetsMs: [1300],
			dmg: 24,
			effects: [new Bolt()],
			low: true,
			fit: (s) => (gapOf(s) > 3 ? 3 : 0),
			aim: (s) => {
				const all = byGap(seenBy(s))
				const lane = (h?: Vec): Shape => ({
					type: 'beam',
					angle: h ? angleFrom(s.boss, h) : s.facing,
					half: 1.5,
					far: LANE,
				})
				return [[lane(all[0])], [lane(all.at(-1))]]
			},
		},
		{
			id: 'roll',
			name: '點名',
			hitOffsetsMs: [900, 1600, 2400],
			dmg: 13,
			heavy: [2],
			effects: [new Splash('poison')],
			fit: () => 2,
			aim: (s) => [[{ type: 'ring', from: 0, to: 4 }], [{ type: 'ring', from: 3.2, to: 7.5 }]],
		},
	],
}

export const MINERS: Encounter = {
	id: 'quarters',
	name: '礦工住處',
	...QUARTERS,
	loot: ['birdCage', 'sealMaul'],
	packs: {
		knight: { salve: 1, antidote: 1, venom: 1 },
		mage: { salve: 1, antidote: 1, tea: 1, fan: 1 },
		archer: { salve: 1, antidote: 1, venom: 1 },
		paladin: { salve: 2, antidote: 1, lime: 1 },
	},
	foes: [
		{ id: 'gaffer', foe: GAFFER, at: AT_QUARTERS.gaffer },
		{ id: 'miner', foe: MINER, at: AT_QUARTERS.miner, lag: 4000 },
		{ id: 'horse', foe: HORSE, at: AT_QUARTERS.horse, lag: 8000 },
		// 每個階段各多一隻半血的
		{ id: 'miner2', foe: MINER, at: AT_QUARTERS.hurtMiner, lag: 12_000, share: 0.5 },
		{ id: 'horse2', foe: HORSE, at: AT_QUARTERS.hurtHorse, lag: 16_000, share: 0.5 },
	],
	goal: new DefeatLeader('gaffer'),
}
