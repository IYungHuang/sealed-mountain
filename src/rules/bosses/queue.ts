// 第 14 層，還在排隊的礦工（提案）。封牆早就砌死了，他們照著先來後到站著。有人從後面走上來，就是插隊。
import { AT_QUEUE, QUEUE_HALL } from '../arenas/queue.js'
import { angleFrom, dist, type Shape, type Vec } from '../arena.js'
import type { BossMove, Encounter, FoeDef, Scene } from '../bossdata.js'
import { DefeatAll } from '../goals.js'
import { Bolt } from '../moves.js'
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
				all.slice(-3).map((h) => disc(h, 1.7)),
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
/** 跟礦工住處是同一種人，只是招式照這個矮廳改過 */
const FIRST = { ...MINER.phases[0], moves: ['lunge', 'hurl', 'cough', 'shove'] }
export const WAITING: FoeDef = {
	...MINER,
	// 只有三個人，人多的隊伍很快就把他們一個個圍掉，所以人越多他們越重
	hp: [80, 200, 310, 420],
	power: [1, 3, 3.5, 3.9],
	moves: [...MINER.moves.map((m) => ({ ...m, ...WIDER[m.id] })), SHOVE],
	phases: [
		{ ...FIRST, quick: 0.25 },
		// 前面的人倒了、自己也撐不住了，就不再等了
		{ ...FIRST, below: 0.5, quick: 0.45, patience: 17_000 },
	],
}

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
		{ id: 'last', foe: WAITING, at: AT_QUEUE[0] },
		{ id: 'middle', foe: WAITING, at: AT_QUEUE[1], lag: 5000 },
		{ id: 'first', foe: WAITING, at: AT_QUEUE[2], lag: 10_000 },
	],
	goal: new DefeatAll(),
}
