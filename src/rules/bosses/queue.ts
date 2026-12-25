// 第 14 層，還在排隊的礦工（提案）。封牆早就砌死了，他們照著先來後到站著。有人從後面走上來，就是插隊。
import { AT_QUEUE, QUEUE_HALL } from '../arenas/queue.js'
import type { Encounter } from '../bossdata.js'
import { DefeatAll } from '../goals.js'
import { MINER } from './miners.js'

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
		{ id: 'last', foe: MINER, at: AT_QUEUE[0] },
		{ id: 'middle', foe: MINER, at: AT_QUEUE[1], lag: 5000 },
		{ id: 'first', foe: MINER, at: AT_QUEUE[2], lag: 10_000 },
	],
	goal: new DefeatAll(),
}
