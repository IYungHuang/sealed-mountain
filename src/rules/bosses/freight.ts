// 第 23 層，搬石衛。赫蘭用封坑的石頭立起來的，搬了二十年的貨。
// 會走路；手邊有車就推車。車被人先推走，這一招就落空。
import { angleFrom, dist, type Shape, type Vec } from '../arena.js'
import { AT_FREIGHT, FREIGHT } from '../arenas/freight.js'
import type { BossMove, Encounter, FoeDef, Scene } from '../bossdata.js'
import { Heave, Pounce, Stagger } from '../moves.js'
import { GUARD } from './court.js'

const disc = (at: Vec, r: number): Shape => ({ type: 'disc', x: at.x, z: at.z, r })
const nearest = ({ boss, heroes }: Scene): Vec[] =>
	[...heroes].sort((a, b) => dist(boss, a) - dist(boss, b) || a.uid.localeCompare(b.uid))

const POUNCE: BossMove = {
	id: 'pounce',
	name: '躍砸',
	hitOffsetsMs: [1150],
	dmg: 19,
	effects: [new Pounce()],
	fit: () => 2,
	aim: (s) => {
		const all = nearest(s)
		const at = all.at(-1) ?? s.boss
		// 砸站著不動的，或是跳到旁邊等人閃過來
		return [[disc(at, 2)], beside(s.boss, at, 2.8).map((p) => disc(p, 1.9))]
	},
}
const SWAT: BossMove = {
	id: 'swat',
	name: '橫掃',
	hitOffsetsMs: [1000, 1750],
	dmg: 12,
	effects: [new Stagger(1)],
	fit: () => 3,
	aim: (s) => {
		const [at = s.boss] = nearest(s)
		const lane = (off: number, half: number): Shape => ({
			type: 'beam',
			angle: angleFrom(s.boss, at) + off,
			half,
			far: 5.6,
		})
		return [[lane(0, 1.9)], [lane(0.8, 1.7), lane(-0.8, 1.7)]]
	},
}
/** 從 from 看過去，at 左右兩側各 k 公尺的地方 */
const beside = (from: Vec, at: Vec, k: number): Vec[] => {
	const a = angleFrom(from, at)
	return [-k, k].map((n) => ({ x: at.x + Math.cos(a) * n, z: at.z - Math.sin(a) * n }))
}
/** 兩手抵住車尾，整台車朝人衝過去 */
const HEAVE: BossMove = {
	id: 'heave',
	name: '推車',
	hitOffsetsMs: [1500],
	dmg: 27,
	// 車只輾得到軌道上的人，沒有餘波
	reach: 0,
	effects: [new Heave()],
	fit: ({ carts = [] }) => (carts.length ? 6 : 0),
	aim: ({ carts = [] }) => {
		const [lane] = carts
		if (lane?.type !== 'slab') return [[], []]
		// 直直衝過來，或是一路把車上的貨甩到兩旁
		return [[lane], [lane, { ...lane, hx: lane.hx + 1.7 }]]
	},
}

export const HAULER: FoeDef = {
	...GUARD,
	id: 'hauler',
	name: '搬石衛',
	hp: [165, 300, 330, 430],
	power: [1.35, 2.15, 1.65, 1.8],
	gait: { pace: 2.2, gap: 2.4, girth: 0.9 },
	phases: [
		{
			below: 1,
			moves: ['pounce', 'swat', 'heave'],
			reach: 1,
			quick: 0.15,
			patience: 22_000,
		},
		{
			below: 0.5,
			moves: ['pounce', 'swat', 'heave'],
			opener: 'swat',
			reach: 1,
			quick: 0.35,
			patience: 17_000,
		},
	],
	moves: [POUNCE, SWAT, HEAVE],
}

export const FREIGHT_FIGHT: Encounter = {
	id: 'freight',
	name: '卸貨場',
	...FREIGHT,
	packs: {
		knight: { salve: 1, pitch: 1 },
		mage: { salve: 1, fan: 1 },
		archer: { salve: 1, venom: 1 },
		paladin: { salve: 2 },
	},
	foes: [
		{ id: 'left', foe: HAULER, at: AT_FREIGHT.left },
		{ id: 'right', foe: HAULER, at: AT_FREIGHT.right, lag: 5000 },
		{ id: 'third', foe: HAULER, at: AT_FREIGHT.third, lag: 10_000, crew: 3 },
	],
}
