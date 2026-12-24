// 基準：新手／普通／熟手勝率，以及各打法傷害占比。不改平衡。
//   npx tsx tools/balance/baseline.ts [n]
import { mkdirSync, writeFileSync } from 'node:fs'
import { POLICIES, simulate } from '../../test/battleBalance.js'

const N = Number(process.argv[2] ?? 48)
const ARENAS = ['herlan', 'yard'] as const
/** 與 test/battleBalance.ts 同一組格擋率 */
const SKILLS = [
	{ id: 'novice', skill: 0.4 },
	{ id: 'normal', skill: 0.6 },
	{ id: 'skilled', skill: 0.85 },
] as const
const STYLES = Object.keys(POLICIES)

type RoomWatch = {
	players: Record<string, { dealt: number }>
	lastDefense: {
		seq: number
		damageTaken: number
		burned: Record<string, number>
		counterDamage: number
	} | null
	lastAction: { seq: number; card: string; damage: number } | null
	spill: {
		seq: number
		by: string
		reactions: { hurt: Record<string, number>; foes: Record<string, number> }[]
	} | null
}

function tally() {
	const dealtBy: Record<string, number> = {}
	const taken = { hit: 0, burn: 0, blast: 0, counter: 0 }
	let dealt = 0
	let defSeq = 0
	let spillSeq = 0
	let actSeq = 0
	let roomRef: object | null = null
	let gameDealt = 0
	const add = (k: string, n: number) => {
		dealtBy[k] = (dealtBy[k] ?? 0) + n
	}
	const close = () => {
		dealt += gameDealt
		gameDealt = 0
	}
	return {
		close,
		result() {
			const cards = Object.fromEntries(
				Object.entries(dealtBy).map(([k, v]) => [k, Math.round((v / N) * 10) / 10]),
			)
			const total = Object.values(dealtBy).reduce((n, v) => n + v, 0) || 1
			const share = Object.fromEntries(
				Object.entries(dealtBy).map(([k, v]) => [k, Math.round((v / total) * 1000) / 1000]),
			)
			return {
				dealt: Math.round((dealt / N) * 10) / 10,
				cards,
				share,
				taken: Object.fromEntries(
					Object.entries(taken).map(([k, v]) => [k, Math.round((v / N) * 10) / 10]),
				),
			}
		},
		watch(room: RoomWatch) {
			if (room !== roomRef) {
				if (roomRef) close()
				roomRef = room
				defSeq = 0
				spillSeq = 0
				actSeq = 0
			}
			if (room.lastDefense && room.lastDefense.seq !== defSeq) {
				defSeq = room.lastDefense.seq
				taken.hit += room.lastDefense.damageTaken
				taken.counter += room.lastDefense.counterDamage
				for (const n of Object.values(room.lastDefense.burned)) taken.burn += n
			}
			if (room.spill && room.spill.seq !== spillSeq) {
				spillSeq = room.spill.seq
				for (const e of room.spill.reactions) {
					for (const n of Object.values(e.hurt)) taken.blast += n
					if (room.spill.by) for (const n of Object.values(e.foes)) add('element', n)
				}
			}
			if (room.lastAction && room.lastAction.seq !== actSeq) {
				actSeq = room.lastAction.seq
				if (room.lastAction.damage) add(room.lastAction.card, room.lastAction.damage)
			}
			gameDealt = Object.values(room.players).reduce((n, p) => n + p.dealt, 0)
		},
	}
}

function run(bossId: string, style: string, skill: number) {
	const t = tally()
	const r = simulate(POLICIES[style], skill, {
		players: 4,
		n: N,
		bossId,
		watch: (room) => t.watch(room as never),
	})
	t.close()
	return { win: r.win, turns: r.turns, moves: r.moves, ...t.result() }
}

const rows: unknown[] = []

for (const arena of ARENAS)
	for (const { id, skill } of SKILLS) {
		const r = run(arena, 'mixed', skill)
		rows.push({ kind: 'skill', arena, tier: id, skill, style: 'mixed', ...r })
		console.log(
			'skill',
			arena,
			id,
			'win',
			r.win.toFixed(2),
			'turns',
			r.turns.toFixed(1),
			JSON.stringify(r.share),
		)
	}

for (const arena of ARENAS)
	for (const style of STYLES) {
		const r = run(arena, style, 0.6)
		rows.push({ kind: 'style', arena, tier: 'normal', skill: 0.6, style, ...r })
		console.log(
			'style',
			arena,
			style,
			'win',
			r.win.toFixed(2),
			'turns',
			r.turns.toFixed(1),
			'dealt',
			r.dealt,
			JSON.stringify(r.share),
		)
	}

mkdirSync('.local/balance', { recursive: true })
writeFileSync(
	'.local/balance/baseline.json',
	JSON.stringify({ n: N, players: 4, skills: SKILLS, rows }, null, 2),
)
console.log('wrote .local/balance/baseline.json')
