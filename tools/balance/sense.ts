// 相依性量表：關鍵數值各上下調 20%，看勝率、回合與傷害來源。跑完還原，不改平衡。
//   npx tsx tools/balance/sense.ts [n]
import { mkdirSync, writeFileSync } from 'node:fs'
import { BASE_DMG, ENCOUNTERS } from '../../src/rules/battle.js'
import { GROUND } from '../../src/rules/ground.js'
import { HEROES } from '../../src/rules/heroes.js'
import { HOIST } from '../../src/rules/arenas/yard.js'
import { REACTIONS } from '../../src/rules/reactions.js'
import { POLICIES, simulate } from '../../test/battleBalance.js'

const N = Number(process.argv[2] ?? 24)
const MODE = process.argv[3] ?? 'one'
const SKILL = 0.4
const ARENAS = ['herlan', 'yard'] as const
/** 單因子 |dWin| 最大的幾項，兩兩一起調 */
const PAIR_IDS = ['foeMove', 'foePower', 'heroHp', 'heroDmg', 'fuel', 'cover'] as const

type FoeMut = {
	hp: number[]
	power: number[]
	phases: { patience?: number }[]
	moves: { dmg: number }[]
}
type ZoneMut = { cover?: number; ranged?: number }
type PropMut = { kind: string; count: number; opening?: number }

const scaleNum = (v: number, k: number) => v * k
const scaleInt = (v: number, k: number) => {
	const next = Math.max(0, Math.round(v * k))
	if (next !== v || k === 1) return next
	return Math.max(0, v + (k > 1 ? 1 : -1))
}

function foes(): FoeMut[] {
	const seen = new Set<object>()
	const out: FoeMut[] = []
	for (const enc of Object.values(ENCOUNTERS))
		for (const { foe } of enc.foes) {
			if (seen.has(foe)) continue
			seen.add(foe)
			out.push(foe as unknown as FoeMut)
		}
	return out
}

function zones(): ZoneMut[] {
	const seen = new Set<object>()
	const out: ZoneMut[] = []
	const take = (list?: readonly ZoneMut[]) => {
		for (const z of list ?? []) {
			if (seen.has(z)) continue
			seen.add(z)
			out.push(z)
		}
	}
	for (const enc of Object.values(ENCOUNTERS)) {
		take(enc.zones)
		for (const layout of enc.layouts ?? []) take(layout.decks)
	}
	return out
}

function props(): PropMut[] {
	const seen = new Set<object>()
	const out: PropMut[] = []
	for (const enc of Object.values(ENCOUNTERS))
		for (const p of enc.props) {
			if (seen.has(p)) continue
			seen.add(p)
			out.push(p as PropMut)
		}
	return out
}

const heroHp0 = HEROES.map((h) => h.maxHp)
const flask0 = HEROES.map((h) => ({ ...h.flasks }))
const dmg0 = { ...BASE_DMG }
const hoist0 = HOIST.dmg
const fire = GROUND.fire
const fireHero0 = fire.hero.bind(fire)
const fireBoss0 = fire.boss.bind(fire)
const blast = REACTIONS.find((r) => r.type === 'blast')! as { hero: number; boss: number }

const FOE_SNAP = foes().map((f) => ({
	f,
	hp: [...f.hp],
	power: [...f.power],
	moves: f.moves.map((m) => m.dmg),
	patience: f.phases.map((p) => p.patience),
}))
const ZONE_SNAP = zones().map((z) => ({ z, cover: z.cover, ranged: z.ranged }))
const PROP_SNAP = props().map((p) => ({ p, count: p.count, opening: p.opening }))

interface Knob {
	id: string
	apply(k: number): void
}

const KNOBS: Knob[] = [
	{
		id: 'foeHp',
		apply(k) {
			for (const f of foes()) f.hp = f.hp.map((v) => Math.round(scaleNum(v, k)))
		},
	},
	{
		id: 'foePower',
		apply(k) {
			for (const f of foes()) f.power = f.power.map((v) => scaleNum(v, k))
		},
	},
	{
		id: 'foeMove',
		apply(k) {
			for (const f of foes()) for (const m of f.moves) m.dmg = Math.round(scaleNum(m.dmg, k))
		},
	},
	{
		id: 'heroDmg',
		apply(k) {
			for (const key of ['steady', 'power', 'smash', 'topple'] as const)
				BASE_DMG[key] = Math.round(scaleNum(dmg0[key], k))
		},
	},
	{
		id: 'heroHp',
		apply(k) {
			HEROES.forEach((h, i) => {
				;(h as { maxHp: number }).maxHp = Math.round(scaleNum(heroHp0[i], k))
			})
		},
	},
	{
		id: 'flasks',
		apply(k) {
			HEROES.forEach((h, i) => {
				const next: Record<string, number> = {}
				for (const [e, n] of Object.entries(flask0[i])) next[e] = scaleInt(n ?? 0, k)
				;(h as { flasks: typeof h.flasks }).flasks = next
			})
		},
	},
	{
		id: 'blast',
		apply(k) {
			blast.hero = Math.round(scaleNum(16, k))
			blast.boss = Math.round(scaleNum(30, k))
		},
	},
	{
		id: 'burn',
		apply(k) {
			fire.hero = (s) => Math.round(scaleNum(fireHero0(s), k))
			fire.boss = (s) => Math.round(scaleNum(fireBoss0(s), k))
		},
	},
	{
		id: 'patience',
		apply(k) {
			for (const f of foes())
				for (const p of f.phases) if (p.patience) p.patience = Math.round(scaleNum(p.patience, k))
		},
	},
	{
		id: 'cover',
		apply(k) {
			for (const z of zones()) if (z.cover) z.cover = scaleInt(z.cover, k)
		},
	},
	{
		id: 'high',
		apply(k) {
			for (const z of zones()) if (z.ranged) z.ranged = scaleNum(z.ranged, k)
		},
	},
	{
		id: 'fuel',
		apply(k) {
			for (const p of props())
				if (p.kind === 'rack' || p.kind === 'barrel') {
					p.count = scaleInt(p.count, k)
					if (p.opening !== undefined) p.opening = scaleInt(p.opening, k)
				}
		},
	},
	{
		id: 'hoist',
		apply(k) {
			HOIST.dmg = Math.round(scaleNum(hoist0 ?? 60, k))
			BASE_DMG.device = Math.round(scaleNum(dmg0.device, k))
		},
	},
]

function restore() {
	for (const s of FOE_SNAP) {
		s.f.hp = [...s.hp]
		s.f.power = [...s.power]
		s.f.moves.forEach((m, i) => {
			m.dmg = s.moves[i]
		})
		s.f.phases.forEach((p, i) => {
			p.patience = s.patience[i]
		})
	}
	for (const s of ZONE_SNAP) {
		s.z.cover = s.cover
		s.z.ranged = s.ranged
	}
	for (const s of PROP_SNAP) {
		s.p.count = s.count
		s.p.opening = s.opening
	}
	HEROES.forEach((h, i) => {
		;(h as { maxHp: number }).maxHp = heroHp0[i]
		;(h as { flasks: typeof h.flasks }).flasks = { ...flask0[i] }
	})
	Object.assign(BASE_DMG, dmg0)
	HOIST.dmg = hoist0
	blast.hero = 16
	blast.boss = 30
	fire.hero = fireHero0
	fire.boss = fireBoss0
}

function tally() {
	const bag = { dealt: 0, hit: 0, burn: 0, blast: 0, counter: 0, hoist: 0 }
	let defSeq = 0
	let spillSeq = 0
	let actSeq = 0
	let roomRef: object | null = null
	let gameDealt = 0
	const close = () => {
		bag.dealt += gameDealt
		gameDealt = 0
	}
	return {
		bag,
		close,
		watch(room: {
			players: Record<string, { dealt: number }>
			lastDefense: {
				seq: number
				damageTaken: number
				burned: Record<string, number>
				counterDamage: number
			} | null
			lastAction: { seq: number; card: string; damage: number } | null
			spill: { seq: number; reactions: { hurt: Record<string, number> }[] } | null
		}) {
			if (room !== roomRef) {
				if (roomRef) close()
				roomRef = room
				defSeq = 0
				spillSeq = 0
				actSeq = 0
			}
			if (room.lastDefense && room.lastDefense.seq !== defSeq) {
				defSeq = room.lastDefense.seq
				bag.hit += room.lastDefense.damageTaken
				bag.counter += room.lastDefense.counterDamage
				for (const n of Object.values(room.lastDefense.burned)) bag.burn += n
			}
			if (room.spill && room.spill.seq !== spillSeq) {
				spillSeq = room.spill.seq
				for (const e of room.spill.reactions) for (const n of Object.values(e.hurt)) bag.blast += n
			}
			if (room.lastAction && room.lastAction.seq !== actSeq) {
				actSeq = room.lastAction.seq
				if (room.lastAction.card === 'device') bag.hoist += room.lastAction.damage
			}
			gameDealt = Object.values(room.players).reduce((n, p) => n + p.dealt, 0)
		},
	}
}

function run(bossId: string) {
	const t = tally()
	const r = simulate(POLICIES.mixed, SKILL, {
		players: 4,
		n: N,
		bossId,
		watch: (room) => t.watch(room as never),
	})
	t.close()
	const src = Object.fromEntries(
		Object.entries(t.bag).map(([k, v]) => [k, Math.round((v / N) * 10) / 10]),
	)
	return { win: r.win, turns: r.turns, moves: r.moves, src }
}

restore()
const rows: unknown[] = []
const base: Record<string, ReturnType<typeof run>> = {}
for (const arena of ARENAS) {
	base[arena] = run(arena)
	rows.push({ arena, knob: 'base', k: 1, ...base[arena] })
	console.log('base', arena, JSON.stringify(base[arena]))
}

if (MODE === 'pair') {
	const picked = PAIR_IDS.map((id) => KNOBS.find((k) => k.id === id)!)
	for (let i = 0; i < picked.length; i++)
		for (let j = i + 1; j < picked.length; j++)
			for (const ka of [0.8, 1.2])
				for (const kb of [0.8, 1.2]) {
					restore()
					picked[i].apply(ka)
					picked[j].apply(kb)
					for (const arena of ARENAS) {
						const r = run(arena)
						const dWin = r.win - base[arena].win
						rows.push({
							arena,
							knob: `${picked[i].id}+${picked[j].id}`,
							k: [ka, kb],
							dWin,
							...r,
						})
						console.log(
							picked[i].id,
							ka,
							picked[j].id,
							kb,
							arena,
							'win',
							r.win.toFixed(2),
							'dWin',
							dWin.toFixed(2),
							'turns',
							r.turns.toFixed(1),
						)
					}
				}
} else {
	for (const knob of KNOBS) {
		for (const k of [0.8, 1.2]) {
			restore()
			knob.apply(k)
			for (const arena of ARENAS) {
				const r = run(arena)
				const dWin = r.win - base[arena].win
				rows.push({ arena, knob: knob.id, k, dWin, ...r })
				console.log(
					knob.id,
					k,
					arena,
					'win',
					r.win.toFixed(2),
					'dWin',
					dWin.toFixed(2),
					'turns',
					r.turns.toFixed(1),
				)
			}
		}
	}
}
restore()

mkdirSync('.local/balance', { recursive: true })
const out = MODE === 'pair' ? '.local/balance/sense-pair.json' : '.local/balance/sense.json'
writeFileSync(out, JSON.stringify({ n: N, skill: SKILL, mode: MODE, rows }, null, 2))
console.log('wrote', out)
