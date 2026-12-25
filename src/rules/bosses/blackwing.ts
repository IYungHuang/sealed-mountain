// 黑翼：沿風井爬到井口、喊了弓手名字的那個人。飛上飛下，一回合在天上，一回合落在人堆裡。
import { angleFrom, dist, type Shape, type Vec } from '../arena.js'
import { Reshape } from '../arenaChanges.js'
import { AT_SHAFT, SHAFT } from '../arenas/shaft.js'
import type { Encounter, FoeDef, Scene } from '../bossdata.js'
import { Blow, Soar, Stagger, Stoop, Sweep } from '../moves.js'

const byGap = (s: Scene): Vec[] =>
	[...s.heroes].sort((a, b) => dist(a, s.boss) - dist(b, s.boss) || a.x - b.x)
const disc = ({ x, z }: Vec, r: number): Shape => ({ type: 'disc', x, z, r })
/** 低飛在絞盤台旁，站高處的近戰搆得到；高飛只有遠程與鉤索碰得到 */
const LOW = 2.4
const HIGH = 4.6

export const BLACKWING: FoeDef = {
	id: 'blackwing',
	name: '黑翼',
	hp: [420, 890, 1380, 1920],
	power: [2.26, 2.5, 2.85, 3],
	turn: 1,
	body: 1.6,
	// 頭與喙伸出去很長，太近會整個蓋住人
	berth: 3.5,
	reel: 2300,
	near: 4.2,
	foot: 1.9,
	reach: 4.2,
	resists: { fire: -0.15, ice: -0.2, water: 0.1, oil: -0.05, poison: 0.15 },
	phases: [
		{
			below: 1,
			moves: ['stoop', 'gale', 'rake', 'scatter'],
			// 落地的下一回合都在地上：近戰最多空等一回合
			cycle: [['gale', 'rake'], ['stoop'], ['scatter', 'rake'], ['stoop']],
			reach: 0,
			quick: 0.15,
			patience: 26_000,
		},
		{
			below: 0.5,
			moves: ['stoop', 'gale', 'rake', 'scatter'],
			cycle: [['gale', 'rake'], ['stoop'], ['scatter', 'gale'], ['stoop']],
			// 風大到躲在哪都吃得到一點
			reach: 1,
			quick: 0.3,
			patience: 18_000,
			enter: [new Reshape('broken')],
			opener: 'mob',
		},
	],
	moves: [
		{
			id: 'stoop',
			name: '俯衝',
			hitOffsetsMs: [1500],
			dmg: 26,
			heavy: [0],
			effects: [new Stoop(), new Stagger(1)],
			aim: (s) => {
				const all = byGap(s)
				const at = (h: Vec = s.boss) => [disc(h, 2.1)]
				return [at(all[0]), at(all.at(-1))]
			},
		},
		{
			id: 'gale',
			name: '振翅',
			hitOffsetsMs: [1000, 1800],
			dmg: 9,
			effects: [new Blow(2.4), new Soar('low', LOW)],
			aim: (s) => {
				const all = byGap(s)
				const cone = (h: Vec = s.boss): Shape[] => [
					{ type: 'beam', angle: angleFrom(s.boss, h), half: 3.2 },
				]
				return [cone(all[0]), cone(all.at(-1))]
			},
		},
		{
			id: 'rake',
			name: '掠爪',
			hitOffsetsMs: [900, 1500],
			dmg: 14,
			effects: [new Soar('low', LOW)],
			aim: (s) => {
				const all = byGap(s)
				const lane = (h: Vec = s.boss): Shape[] => [
					{ type: 'beam', angle: angleFrom(s.boss, h), half: 1.5 },
				]
				return [lane(all[0]), lane(all.at(-1))]
			},
		},
		{
			id: 'scatter',
			name: '散羽',
			hitOffsetsMs: [900, 1500, 2100],
			dmg: 8,
			effects: [new Sweep(2.2), new Soar('high', HIGH)],
			aim: (s) => {
				const all = byGap(s)
				const near = all.slice(0, 2).map((h) => disc(h, 1.7))
				const far = all.slice(-2).map((h) => disc(h, 1.7))
				// 只有一個人時，另一種是落在他身後：往前站才躲得掉
				const behind = all.length === 1 ? [disc({ x: all[0].x, z: all[0].z + 2 }, 2.2)] : far
				return [near, behind]
			},
		},
		{
			// 看熱鬧的小黑翼被叫下來，全撲上去一次：每一下都輕，沒擋住的人手忙腳亂，下回合少做一點事
			id: 'mob',
			name: '群襲',
			hitOffsetsMs: [900, 1250, 1600, 1950],
			dmg: 4,
			effects: [new Stagger(1), new Soar('high', HIGH)],
			aim: (s) => {
				const all = byGap(s)
				const near = all.slice(0, 2).map((h) => disc(h, 2.2))
				const far = all.slice(-2).map((h) => disc(h, 2.2))
				const behind = all.length === 1 ? [disc({ x: all[0].x, z: all[0].z + 2 }, 2.2)] : far
				return [near, behind]
			},
		},
	],
}

export const WIND_SHAFT: Encounter = {
	id: 'shaft',
	name: '黑翼',
	...SHAFT,
	loot: ['blackQuill', 'cordBow'],
	packs: {
		knight: { salve: 1, quill: 1 },
		mage: { salve: 1, mortar: 1, dubbin: 1 },
		archer: { salve: 1, frostSalt: 1, spore: 1 },
		paladin: { salve: 2, lime: 1 },
	},
	foes: [{ id: 'blackwing', foe: BLACKWING, at: AT_SHAFT }],
}
