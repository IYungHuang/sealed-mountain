// 第 17 層，伊芙。礦難時留在坑道裡陪孩子的人，敲著牆等人來挖。她不讓任何人再往裡走。
// 場上有好幾個她，一起敲、一起舉燈；只有一個有影子。
import { angleFrom, dist, type Shape } from '../arena.js'
import { Reshape } from '../arenaChanges.js'
import { AT_CRADLE, CRADLE } from '../arenas/cradle.js'
import type { Encounter, FoeDef, Scene } from '../bossdata.js'
import { DefeatLeader } from '../goals.js'
import { Afflict, Pull, Stagger } from '../moves.js'

/** 照兩旁時偏開多少 */
const SIDE = 0.75
/** 由近到遠 */
const byGap = (s: Scene) => [...s.heroes].sort((a, b) => dist(a, s.boss) - dist(b, s.boss))

export const EVE: FoeDef = {
	id: 'eve',
	name: '伊芙',
	hp: [360, 900, 1350, 1800],
	power: [1.26, 1.85, 2.04, 2.22],
	turn: Math.PI / 3,
	// 裙襬拖在地上有這麼寬，人不能站進去
	body: 0.85,
	near: 2.9,
	foot: 0.9,
	reach: 3.1,
	// 半輩子在黑暗裡熬過來：法術很難動搖她，火光讓她退
	resists: { magic: 0.35, fire: -0.2, ice: 0.1 },
	phases: [
		{
			below: 1,
			moves: ['knock', 'lantern', 'gather'],
			cycle: [['knock'], ['lantern', 'gather'], ['knock', 'lantern'], ['gather']],
			reach: 0,
			quick: 0.1,
			patience: 24_000,
		},
		{
			below: 0.65,
			moves: ['knock', 'lantern', 'gather'],
			opener: 'hush',
			cycle: [['lantern', 'knock'], ['gather'], ['lantern'], ['knock', 'gather']],
			reach: 0,
			quick: 0.25,
			patience: 18_000,
			enter: [new Reshape('dim')],
		},
		{
			// 撐不住了。她不再等，也不肯放人走；臉上還是一樣平靜
			below: 0.3,
			moves: ['cling', 'knock', 'lantern'],
			opener: 'cling',
			cycle: [['knock', 'lantern'], ['cling'], ['lantern'], ['cling', 'knock']],
			reach: 0,
			quick: 0.25,
			patience: 17_000,
		},
	],
	// 每一招的兩種落點互補：近或遠、正面或兩側。走開不能兩個都躲掉，得先找出哪一個是她，再賭一邊
	moves: [
		{
			// 敲三下：礦工求救的信號。石頭從她腳邊落，或從遠處的牆落
			id: 'knock',
			name: '敲壁',
			hitOffsetsMs: [900, 1500, 2100],
			dmg: 13,
			aim: () => [[{ type: 'ring', from: 0, to: 4 }], [{ type: 'ring', from: 3.4, to: 14 }]],
		},
		{
			// 燈照著誰，或照著誰的兩旁
			id: 'lantern',
			name: '舉燈',
			hitOffsetsMs: [1100, 1900],
			dmg: 19,
			aim: (s) => {
				const all = byGap(s)
				// 人多就同時照最近與最遠的兩個
				const at = [...new Set([...all.slice(0, 1), ...all.slice(-1)])].map((h) =>
					angleFrom(s.boss, h),
				)
				const lane = (angle: number): Shape => ({ type: 'beam', angle, half: 1.7 })
				return [at.map(lane), at.flatMap((a) => [lane(a - SIDE), lane(a + SIDE)])]
			},
		},
		{
			// 把人攬到身邊：她只是想把他們留下
			id: 'gather',
			name: '攬近',
			hitOffsetsMs: [1200, 2000],
			dmg: 16,
			effects: [new Pull(2)],
			aim: () => [[{ type: 'ring', from: 0, to: 3.6 }], [{ type: 'ring', from: 3, to: 14 }]],
		},
		{
			// 停很久，再一下接一下抱緊：被攬過來的人，緊接著要擋的是下一下
			id: 'cling',
			name: '別走',
			hitOffsetsMs: [1700, 2200, 3100],
			dmg: 10,
			effects: [new Pull(2.5)],
			aim: () => [[{ type: 'ring', from: 0, to: 3.6 }], [{ type: 'ring', from: 3, to: 14 }]],
		},
		{
			// 熄燈之後的第一招：所有的她一起要人安靜
			id: 'hush',
			name: '噓',
			hitOffsetsMs: [1500],
			dmg: 20,
			effects: [new Stagger(1), new Afflict('daunted')],
			aim: () => [[{ type: 'ring', from: 0, to: 6 }], [{ type: 'ring', from: 0, to: 6 }]],
		},
	],
}

export const CHILDREN: Encounter = {
	id: 'cradle',
	name: '孩子坑道',
	...CRADLE,
	goal: new DefeatLeader('eve'),
	// 她用幻影騙人，這裡的灰也騙得了她
	loot: ['ragDoll', 'lanternStaff'],
	packs: {
		knight: { salve: 1, shade: 1, tea: 1 },
		mage: { salve: 1, shade: 2 },
		archer: { salve: 1, shade: 1, spore: 1 },
		paladin: { salve: 1, shade: 1, tea: 1 },
	},
	foes: [
		{ id: 'eve', foe: EVE, at: AT_CRADLE[0], shade: 'real' },
		{ id: 'echo1', foe: EVE, at: AT_CRADLE[1], shade: 'decoy', echo: 'eve' },
		{ id: 'echo2', foe: EVE, at: AT_CRADLE[2], shade: 'decoy', echo: 'eve' },
		// 人多，她也多
		{ id: 'echo3', foe: EVE, at: AT_CRADLE[3], shade: 'decoy', echo: 'eve', crew: 3 },
		{ id: 'echo4', foe: EVE, at: AT_CRADLE[4], shade: 'decoy', echo: 'eve', crew: 4 },
	],
}
