// 舊地城的哥布林。本來就住在牆縫裡，城裡清空地下街之後搬了出來，靠撿來的東西過活；弩是他們修好的。
// 他們不懂戰術，看到人就追：把他們引到弩線上，或拉鏈子提早射，比硬打省事。
import { angleFrom, dist, type Shape, type Vec } from '../arena.js'
import { Loom, Rouse } from '../arenaChanges.js'
import { AT_OLDTOWN, MILL, OLDTOWN } from '../arenas/oldtown.js'
import type { Encounter, FoeDef, Scene } from '../bossdata.js'
import { DefeatLeader } from '../goals.js'
import { Leave, Pounce, Pull, Restart, Splash } from '../moves.js'

const disc = (at: Vec, r: number): Shape => ({ type: 'disc', x: at.x, z: at.z, r })
/** 兩個候選範圍：人在的地方，或他往旁邊讓一步會到的地方 */
const either = (a: Shape, b: Shape): [Shape[], Shape[]] => [[a], [b]]
/** 沿著敵人看過去的方向，往左或往右讓開 by 公尺；往場子中央那一側 */
const aside = (from: Vec, at: Vec, by: number): Vec => {
	const a = angleFrom(from, at)
	const side = at.x > 0 ? -1 : 1
	return { x: at.x + side * Math.abs(Math.cos(a)) * by, z: at.z + Math.sin(a) * by * -side }
}
const byGap = ({ boss, heroes }: Scene): Vec[] =>
	[...heroes].sort((a, b) => dist(boss, a) - dist(boss, b) || a.uid.localeCompare(b.uid))
const gapOf = (s: Scene): number => {
	const [h] = byGap(s)
	return h ? dist(s.boss, h) : Infinity
}

export const SCRAPPER: FoeDef = {
	id: 'scrapper',
	name: '拾荒鬼',
	tall: 1.5,
	hp: [50, 120, 190, 264],
	power: [2.3, 2.5, 2.9, 3.2],
	turn: 1,
	body: 0.45,
	reel: 1400,
	near: 2.2,
	foot: 0.45,
	reach: 2.4,
	gait: { pace: 4.6, gap: 1.5, girth: 1.2 },
	resists: { fire: -0.15 },
	phases: [{ below: 1, moves: ['pounce', 'pot', 'tug'], reach: 0, quick: 0.1, patience: 26_000 }],
	moves: [
		{
			id: 'pounce',
			name: '撲鉤',
			up: 2,
			hitOffsetsMs: [1100],
			dmg: 11,
			effects: [new Pounce()],
			fit: (s) => (gapOf(s) <= 4 ? 3 : 0),
			aim: (s) => {
				const [near = s.boss, next] = byGap(s)
				return either(disc(near, 1.5), disc(next ?? aside(s.boss, near, 2), 1.5))
			},
		},
		{
			id: 'pot',
			name: '丟油罐',
			hitOffsetsMs: [1300],
			dmg: 6,
			effects: [new Splash('oil'), new Leave('oil')],
			fit: (s) => (gapOf(s) > 2.6 && gapOf(s) < 9 ? 2 : 0.3),
			aim: (s) => {
				const [far = s.boss, next] = byGap(s).reverse()
				return either(disc(far, 1.5), disc(next ?? aside(s.boss, far, 2.2), 1.5))
			},
		},
		{
			// 水車停了，去拉街上那條繩子。拉完要等這回合的箭過了才會動
			id: 'tug',
			name: '拉水閘',
			up: 2,
			hitOffsetsMs: [1200],
			dmg: 5,
			effects: [new Restart(MILL)],
			fit: (s) => (s.idle?.some((p) => p.id === MILL && dist(s.boss, p.rope) <= 1.8) ? 40 : 0),
			aim: (s) => either(disc(s.boss, 1.5), disc(s.boss, 1.5)),
		},
	],
}

export const BOLTER: FoeDef = {
	id: 'bolter',
	name: '弩手',
	tall: 1.5,
	hp: [44, 105, 168, 228],
	power: [2.3, 2.5, 2.9, 3.2],
	turn: 1,
	body: 0.45,
	reel: 1400,
	near: 2.2,
	foot: 0.45,
	reach: 2.4,
	// 站得遠遠的；被近身就只剩槍托
	gait: { pace: 3, gap: 6.5, girth: 1.2 },
	resists: { fire: -0.15 },
	phases: [{ below: 1, moves: ['bolt', 'butt'], reach: 0, quick: 0, patience: 28_000 }],
	moves: [
		{
			id: 'bolt',
			name: '平射',
			hitOffsetsMs: [1400],
			dmg: 13,
			fit: () => 3,
			aim: (s) => {
				const [near = { x: 0, z: 9 }, next] = byGap(s)
				const at = (h: Vec): Shape => ({ type: 'beam', angle: angleFrom(s.boss, h), half: 0.9 })
				return either(at(near), at(next ?? aside(s.boss, near, 1.9)))
			},
		},
		{
			id: 'butt',
			name: '弩托',
			up: 2,
			hitOffsetsMs: [900],
			dmg: 7,
			fit: (s) => (gapOf(s) < 2.6 ? 6 : 0),
			aim: (s) => either(disc(s.boss, 2.2), disc(s.boss, 2.2)),
		},
	],
}

/** 鏈主：塊頭最大，管三條弩線的絞盤，用鏈子把人拖過來 */
export const CHIEF: FoeDef = {
	id: 'chief',
	name: '鏈主',
	tall: 1.9,
	hp: [230, 530, 865, 1225],
	power: [2.5, 2.6, 3, 3.35],
	turn: 1,
	body: 0.95,
	reel: 1900,
	near: 3.2,
	foot: 1,
	reach: 3.2,
	gait: { pace: 3.2, gap: 2.4, girth: 2.2 },
	phases: [
		{ below: 1, moves: ['whirl', 'smash', 'haul'], reach: 1, quick: 0, patience: 27_000 },
		{
			below: 0.5,
			moves: ['whirl', 'smash', 'haul'],
			reach: 0,
			quick: 0.2,
			patience: 20_000,
			// 鏈子先繃緊，下一回合鷹架才垮；他把三條弩線接到同一個絞盤上，躺著的也被踢起來
			enter: [new Loom('fast'), new Rouse('scrapper', 0.5)],
		},
	],
	moves: [
		{
			id: 'smash',
			name: '砸地',
			up: 2,
			hitOffsetsMs: [1300],
			dmg: 18,
			fit: (s) => (gapOf(s) < 4.4 ? 3 : 0.2),
			aim: (s) => {
				const [near = s.boss] = byGap(s)
				const a = angleFrom(s.boss, near)
				const at = (turn: number) =>
					disc(
						{ x: s.boss.x + Math.sin(a + turn) * 2.1, z: s.boss.z + Math.cos(a + turn) * 2.1 },
						2.1,
					)
				return either(at(0), at(near.x > s.boss.x ? -1.2 : 1.2))
			},
		},
		{
			id: 'whirl',
			name: '甩鏈',
			up: 2,
			hitOffsetsMs: [1200, 2000],
			dmg: 11,
			fit: (s) => (gapOf(s) < 3.6 ? 3 : 0),
			// 近的還是遠的：貼著他打，或退到鏈子搆不到的地方
			aim: () => either({ type: 'ring', from: 0, to: 3 }, { type: 'ring', from: 2.4, to: 5.4 }),
		},
		{
			id: 'haul',
			name: '拖人',
			hitOffsetsMs: [1500],
			dmg: 10,
			effects: [new Pull(2.4)],
			fit: (s) => (gapOf(s) > 3 ? 3 : 0.5),
			aim: (s) => {
				const [far = { x: 0, z: 9 }, next] = byGap(s).reverse()
				const at = (h: Vec): Shape => ({ type: 'beam', angle: angleFrom(s.boss, h), half: 1 })
				return either(at(far), at(next ?? aside(s.boss, far, 2)))
			},
		},
	],
}

export const OLDTOWN_FIGHT: Encounter = {
	id: 'oldtown',
	name: '舊地城',
	...OLDTOWN,
	packs: {
		knight: { salve: 1 },
		mage: { salve: 1 },
		archer: { salve: 1 },
		paladin: { salve: 1 },
	},
	foes: [
		{ id: 'chief', foe: CHIEF, at: AT_OLDTOWN.chief },
		{ id: 'left', foe: SCRAPPER, at: AT_OLDTOWN.left, lag: 4000 },
		{ id: 'right', foe: SCRAPPER, at: AT_OLDTOWN.right, lag: 8000 },
		{ id: 'bolter', foe: BOLTER, at: AT_OLDTOWN.bolter, lag: 12_000 },
	],
	goal: new DefeatLeader('chief'),
}
