// 舊地城的哥布林。本來就住在牆縫裡，城裡清空地下街之後搬了出來，靠撿來的東西過活；弩是他們修好的。
// 他們不懂戰術，看到人就追：把他們引到弩線上，或拉鏈子提早射，比硬打省事。
import { angleFrom, dist, type Shape, type Vec } from '../arena.js'
import { Drop, Loom, Rise, Tumble } from '../arenaChanges.js'
import { AT_OLDTOWN, DEEP_WATER, MILL, OLDTOWN, PERCHES } from '../arenas/oldtown.js'
import type { Encounter, FoeDef, Scene } from '../bossdata.js'
import {
	All,
	Aloft,
	Any,
	Chance,
	FewLeft,
	FoeBelow,
	FromTurn,
	HeroBelow,
	LaidOut,
	Opened,
	type StageEvent,
	Trodden,
} from '../events.js'
import { DefeatLeader } from '../goals.js'
import { Leave, Pounce, Pull, Restart, Splash } from '../moves.js'
import { type Opening, Remembered } from '../openings.js'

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
	power: [2.3, 3.05, 3.6, 3.7],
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
	power: [2.3, 3.05, 3.6, 3.7],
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
	hp: [230, 530, 960, 1350],
	power: [2.5, 3.2, 3.75, 3.85],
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
			// 鏈子先繃緊，下一回合鷹架才垮；他把三條弩線接到同一個絞盤上
			enter: [new Loom('fast')],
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

/** 第一次來：他們正把別人家的東西搬走，鏈主背對著街口 */
const HAUL: Opening = {
	id: 'haul',
	start: OLDTOWN.start,
	foes: {
		chief: { facing: Math.PI },
		left: { at: { x: -6.6, z: -3.2 }, perch: 1.5 },
		bolter: { at: { x: -7, z: -5.6 }, perch: 3 },
	},
}
/** 上次輸了：這次對岸有人開門，從屋頂上繞進來；他們守著街口等人。人多就分兩路 */
const DOOR: Opening = {
	id: 'door',
	start: [
		// 單數的人繞屋頂，雙數的人留在街口引開注意，把鏈主夾在中間
		{ x: -6.6, z: -3.2 },
		{ x: 0.9, z: 8 },
		{ x: -7, z: -5.6 },
		{ x: 3.2, z: 8 },
	],
	foes: {
		chief: { at: { x: -3.2, z: 1.8 } },
		left: { at: { x: -1.4, z: 6.6 } },
		bolter: { at: { x: 6.4, z: -1 }, perch: 1.5 },
	},
}
/** 打贏過再來：走到橋上才被兩頭堵住 */
const BRIDGE: Opening = {
	id: 'bridge',
	start: [
		{ x: -0.8, z: 0.3 },
		{ x: 0.8, z: -0.2 },
		{ x: -1.2, z: -1.9 },
		{ x: 1.4, z: 1.7 },
	],
	foes: {
		chief: { at: { x: -0.6, z: 7.2 }, facing: Math.PI },
		left: { at: { x: -5.4, z: -2 } },
		bolter: { at: { x: 6.4, z: -1 }, perch: 1.5 },
	},
}
export const OLDTOWN_OPENINGS = { HAUL, DOOR, BRIDGE }

/** 鏈主之外還站著兩個以內，後面的人才擠得進來 */
const ROOM_FOR_MORE = new FewLeft(3)
const EVENTS: readonly StageEvent[] = [
	// 放下箱子跳下來
	{ id: 'jump', when: new Opened('haul'), then: [new Tumble('left', 0, 'underLanding')] },
	// 水底一直有一個
	{
		id: 'wet',
		when: new All(new Opened('haul', 'door'), new Any(new FromTurn(2), new Trodden(DEEP_WATER))),
		then: [new Rise('right', 0, 1, 'drain')],
	},
	{ id: 'culvert', when: new Opened('bridge'), then: [new Rise('right', 0, 1, 'culvert')] },
	// 腳下的木板有人踩上來，弩手站不住
	{
		id: 'slipWest',
		when: new All(new Opened('haul'), new Any(new Trodden(PERCHES.west), new LaidOut('fast'))),
		then: [new Tumble('bolter', 0.2, 'underLanding')],
	},
	{
		id: 'slipEast',
		when: new All(new Opened('door', 'bridge'), new Trodden(PERCHES.east)),
		then: [new Tumble('bolter', 0.2, 'underWash')],
	},
	// 人都賴在天橋上不下來，鏈主就把撐著橋的鷹架扯掉
	{
		id: 'shake',
		when: new All(new Opened('door'), new FromTurn(3), new Aloft(2)),
		then: [new Loom('fast')],
	},
	// 屋頂上的親戚看不下去
	{
		id: 'kin',
		when: new Any(new FoeBelow('chief', 0.75), new FromTurn(5)),
		hold: ROOM_FOR_MORE,
		then: [new Rise('kin', 0, 0.5, 'awning')],
	},
	// 鷹架垮下來，震開了塌屋的地窖
	{
		id: 'cellar',
		when: new LaidOut('fast'),
		hold: ROOM_FOR_MORE,
		then: [new Rise('cellar', 0, 0.5, 'cellar')],
	},
	// 樓上住的人推一張桌子下來替你擋
	{
		id: 'neighbour',
		when: new All(new FromTurn(3), new HeroBelow(0.5), new Chance(0.3)),
		then: [new Drop('rack', 'table')],
	},
]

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
		{ id: 'right', foe: SCRAPPER, at: AT_OLDTOWN.right, lag: 8000, absent: true },
		{ id: 'bolter', foe: BOLTER, at: AT_OLDTOWN.bolter, lag: 12_000 },
		{ id: 'kin', foe: SCRAPPER, at: AT_OLDTOWN.kin, lag: 6000, absent: true },
		{ id: 'cellar', foe: SCRAPPER, at: AT_OLDTOWN.cellar, lag: 10_000, absent: true },
	],
	casting: new Remembered(HAUL, DOOR, BRIDGE),
	events: EVENTS,
	goal: new DefeatLeader('chief'),
}
