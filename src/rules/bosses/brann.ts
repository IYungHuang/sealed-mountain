// 門衛隊長布倫：親手落鎖的人，死後還在守。盾舉在身前，正面砍不太動；繞過去，或引他撞柱子。
import { angleFrom, dist, type Shape } from '../arena.js'
import { Drop, Reshape, Topple } from '../arenaChanges.js'
import { AT_HALL, HALL } from '../arenas/hall.js'
import type { Encounter, FoeDef, Scene } from '../bossdata.js'
import { FrontShield } from '../guards.js'
import { Leave, Rush, Splash, Stagger } from '../moves.js'

/** 盾牌以內 */
const CLOSE = 3.7
const REACH = 6.1
const CHARGE = 9
/** 他正盯著的人與離他最遠的人；只有一個人時是同一個 */
const facedAndFar = ({ boss, facing, heroes }: Scene) => {
	const off = (h: Scene['heroes'][number]) => {
		const d = Math.abs(angleFrom(boss, h) - facing)
		return Math.min(d, Math.PI * 2 - d)
	}
	const faced = [...heroes].sort((a, b) => off(a) - off(b) || a.uid.localeCompare(b.uid))[0]
	const far = [...heroes].sort(
		(a, b) => dist(boss, b) - dist(boss, a) || a.uid.localeCompare(b.uid),
	)[0]
	return { faced, far }
}
const lane = (s: Scene, h?: { x: number; z: number }): Shape => ({
	type: 'beam',
	angle: h ? angleFrom(s.boss, h) : s.facing,
	half: 1.6,
	far: CHARGE,
})

export const BRANN: FoeDef = {
	id: 'brann',
	name: '布倫',
	hp: [320, 600, 870, 1130],
	power: [1.36, 1.64, 1.88, 2.22],
	turn: 1,
	body: 1.25,
	reel: 2600,
	near: 3.4,
	foot: 1.3,
	reach: 3.4,
	guard: new FrontShield(0.75, 0.7, 1.5),
	resists: { fire: 0.1, ice: 0.3, water: -0.1, oil: 0 },
	phases: [
		{ below: 1, moves: ['bash', 'sweep', 'charge'], reach: 1, quick: 0.15, patience: 24_000 },
		{
			below: 0.5,
			moves: ['bash', 'sweep', 'charge', 'lock'],
			reach: 1,
			quick: 0.35,
			patience: 16_000,
			// 他把東側的柱子撞垮：少一條繞路，滾下來的石塊可以躲
			enter: [new Topple('pillar', 'east'), new Reshape('fallen'), new Drop('boulder', 'fall')],
		},
	],
	moves: [
		{
			id: 'bash',
			name: '盾擊',
			hitOffsetsMs: [1000, 1700],
			dmg: 19,
			effects: [new Stagger(1)],
			// 撞正面，或回手撞背後；兩側才是空的
			aim: (s) => {
				const at = (angle: number): Shape => ({
					type: 'disc',
					x: s.boss.x + Math.sin(angle) * 2.3,
					z: s.boss.z + Math.cos(angle) * 2.3,
					r: 2.4,
				})
				return [[at(s.facing)], [at(s.facing + Math.PI)]]
			},
		},
		{
			id: 'sweep',
			name: '迴身斬',
			hitOffsetsMs: [950, 1800],
			dmg: 21,
			aim: () => [
				[{ type: 'ring', from: 0, to: CLOSE }],
				[{ type: 'ring', from: CLOSE - 0.6, to: REACH }],
			],
		},
		{
			id: 'charge',
			name: '衝撞',
			hitOffsetsMs: [1500],
			dmg: 34,
			heavy: [0],
			effects: [new Rush(), new Stagger(1)],
			aim: (s) => {
				const { faced, far } = facedAndFar(s)
				return [[lane(s, faced)], [lane(s, far)]]
			},
		},
		{
			id: 'lock',
			name: '落鎖',
			hitOffsetsMs: [900, 1600, 2500],
			dmg: 17,
			heavy: [2],
			// 山裡的寒氣從地板縫冒上來
			effects: [new Splash('ice'), new Leave('ice')],
			aim: (s) => {
				const [a, b = a] = [...s.heroes].sort(
					(p, q) => q.stay - p.stay || p.uid.localeCompare(q.uid),
				)
				const on = (h?: { x: number; z: number }): Shape => ({
					type: 'disc',
					...(h ? { x: h.x, z: h.z } : s.marks.lock[0]),
					r: 2.3,
				})
				return [[on(a)], [a === b ? { type: 'disc', ...s.boss, r: 3.8 } : on(b)]]
			},
		},
	],
}

export const GATE_HALL: Encounter = {
	id: 'hall',
	loot: ['gateShield', 'gateBar', 'emptyHook'],
	name: '山門',
	...HALL,
	packs: {
		knight: { salve: 1, pitch: 1, fan: 1 },
		mage: { salve: 1, warmth: 1, crust: 1 },
		archer: { salve: 1, frostSalt: 1, quill: 1 },
		paladin: { salve: 2, mortar: 1 },
	},
	foes: [{ id: 'brann', foe: BRANN, at: AT_HALL }],
}
