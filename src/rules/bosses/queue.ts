// 第 14 層，還在排隊的礦工（提案）。封牆早就砌死了，他們照著先來後到站著。有人從後面走上來，就是插隊。
// 人很多，但只有一盞燈：打倒提燈的才算數，下一個人把燈撿起來；其他人倒了又會站起來。
// 燈傳到最前面，一直在敲牆的那個人才回頭。
import { AT_QUEUE, inLine, QUEUE_HALL } from '../arenas/queue.js'
import { angleFrom, dist, type Shape, type Vec } from '../arena.js'
import type { BossMove, Encounter, FoeDef, Scene } from '../bossdata.js'
import { Muster } from '../arenaChanges.js'
import type { Act } from '../acts.js'
import { DefeatLeader, LampsPassed } from '../goals.js'
import { Bolt, Stagger, Summon } from '../moves.js'
import { Queue } from '../throng.js'
import { MINER } from './miners.js'

const disc = (at: Vec, r: number): Shape => ({ type: 'disc', x: at.x, z: at.z, r })
/** 離他由近到遠 */
const nearest = ({ boss, heroes }: Scene): Vec[] =>
	[...heroes].sort((a, b) => dist(boss, a) - dist(boss, b) || a.uid.localeCompare(b.uid))
/** 從 from 看過去，at 左右兩側各 k 公尺的地方 */
const beside = (from: Vec, at: Vec, k: number): Vec[] => {
	const a = angleFrom(from, at)
	return [-k, k].map((n) => ({ x: at.x + Math.cos(a) * n, z: at.z - Math.sin(a) * n }))
}
/** 這裡比巷子寬，兩種可能要是疊在一起，走開一步就都躲掉了：一種打站著不動的，一種堵往旁邊閃的 */
const WIDER: Record<string, Partial<BossMove>> = {
	lunge: {
		aim: (s) => {
			const [at = s.boss] = nearest(s)
			return [[disc(at, 2)], beside(s.boss, at, 2.9).map((p) => disc(p, 1.9))]
		},
	},
	hurl: {
		aim: (s) => {
			const all = nearest(s),
				far = all.at(-1) ?? s.boss
			return [
				all.slice(-2).map((h) => disc(h, 1.7)),
				beside(s.boss, far, 2.8).map((p) => disc(p, 2)),
			]
		},
	},
	cough: {
		aim: () => [[{ type: 'ring', from: 0, to: 3 }], [{ type: 'ring', from: 2.6, to: 5.4 }]],
	},
}
/** 往前擠：低著頭朝你直推過來，整條走道都是他。插隊的退回去 */
const SHOVE: BossMove = {
	id: 'shove',
	name: '往前擠',
	// 先是他，然後是後面跟著推上來的力氣
	hitOffsetsMs: [1350, 2050],
	dmg: 12,
	heavy: [1],
	effects: [new Bolt()],
	fit: (s) => (s.heroes.length > 1 ? 5 : 2),
	aim: (s) => {
		const all = nearest(s)
		const lane = (h: Vec = s.boss, off = 0, half = 2): Shape => ({
			type: 'beam',
			angle: angleFrom(s.boss, h) + off,
			half,
			far: 9,
		})
		// 直直推過來，或是貼著兩邊擠過來、中間反而空著
		return [[lane(all[0])], [lane(all[0], 0.62, 1.7), lane(all[0], -0.62, 1.7)]]
	},
}
/** 跟礦工住處是同一種人，只是招式照這個矮廳改過。一個一個都不耐打，也走不快 */
const CROWD = { ...MINER.phases[0], moves: ['lunge', 'hurl', 'cough', 'shove'], quick: 0.2 }
export const WAITING: FoeDef = {
	...MINER,
	id: 'waiting',
	name: '排隊的人',
	hp: [46, 84, 104, 122],
	power: [1.1, 3.5, 3.9, 4.3],
	gait: { pace: 2.4, gap: 1.8, girth: 1.4 },
	moves: [...MINER.moves.map((m) => ({ ...m, ...WIDER[m.id] })), SHOVE],
	phases: [CROWD],
}
/** 敲三下，一下比一下遠。沒有人應門，倒著的人倒是都站起來了 */
const KNOCK: BossMove = {
	id: 'knock',
	name: '敲三下',
	hitOffsetsMs: [1100, 2000, 2900],
	dmg: 10,
	heavy: [2],
	effects: [new Summon(), new Stagger(1)],
	fit: () => 3,
	aim: () => [[{ type: 'ring', from: 0, to: 4.2 }], [{ type: 'ring', from: 3.4, to: 8 }]],
}
const HEAD = { below: 1, moves: ['knock', 'shove', 'lunge', 'hurl'], reach: 0, patience: 22_000 }
/** 排第一個的人。燈傳到他手上之前只管敲牆，不回頭 */
export const FRONT: FoeDef = {
	...WAITING,
	id: 'front',
	name: '排第一的人',
	hp: [150, 380, 480, 620],
	power: [1.4, 3.9, 4.3, 4.8],
	gait: { pace: 3.6, gap: 1.8, girth: 1.4 },
	moves: [...WAITING.moves, KNOCK],
	phases: [
		{ ...HEAD, quick: 0.1 },
		{ ...HEAD, gated: true, quick: 0.25 },
		// 自己也撐不住了，就不再等了
		{ ...HEAD, below: 0.5, quick: 0.4, patience: 16_000 },
	],
}

const ACTS: readonly [Act, ...Act[]] = [
	{ id: 'line', goal: new LampsPassed([3, 3, 4, 4]) },
	{
		id: 'front',
		goal: new DefeatLeader('front'),
		enter: [new Muster('front', 1)],
		curtain: 7600,
	},
]
/** 第 i 個位子要幾個人來才有人站 */
const crewFor = (i: number): number => [1, 2, 3, 4].find((party) => i < inLine(party))!

export const QUEUE: Encounter = {
	id: 'queue',
	name: '排隊的人',
	...QUEUE_HALL,
	packs: {
		knight: { salve: 1, pitch: 1 },
		mage: { salve: 1 },
		archer: { salve: 1, pitch: 1 },
		paladin: { salve: 1 },
	},
	foes: [
		{ id: 'front', foe: FRONT, at: AT_QUEUE[0] },
		...AT_QUEUE.slice(1).map((at, k) => ({
			id: `waiting${k + 1}`,
			foe: WAITING,
			at,
			crew: crewFor(k + 1),
			shade: `s${k % 5}`,
		})),
	],
	throng: new Queue({
		front: 'front',
		hands: [2, 3, 4, 4],
		surge: 2,
		glow: 2.4,
		rest: 2,
		share: 0.7,
		lag: 5000,
	}),
	acts: ACTS,
}
