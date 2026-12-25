// 平衡總表：每一關 × 每一種隊伍的勝率與回合數。不改平衡。
//   npx tsx tools/balance/table.ts [每格幾場] [關卡,關卡…] [量哪幾類,…] [存檔]
// 存檔已經有的格子不重跑；改過數值要換一個檔名。
// 一格一個子行程的工作，自己分給幾個核心跑。新關卡加進 STAGES，新的量法加一個 Study。
import { fork } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { ENCOUNTERS } from '../../src/rules/battle.js'
import { WALLED_UP } from '../../src/rules/bosses/timekeeper.js'
import { HEROES } from '../../src/rules/heroes.js'
import { POLICIES, simulate } from '../../test/battleBalance.js'

/** 造型還沒到、尚未登記的關卡也要量 */
ENCOUNTERS[WALLED_UP.id] ??= WALLED_UP

const STAGES = ['yard', 'hall', 'quarters', 'shaft', 'queue', 'cradle', 'sealed']
/** 同時跑幾個；留幾個核心給別的工作 */
const LANES = 5

export interface Cell {
	stage: string
	study: string
	label: string
	skill: number
	players: number
	bots: number
	policy: string
	/** 單人指定用哪一個英雄 */
	hero?: number
	n: number
}
type Setup = Pick<Cell, 'label' | 'skill'> &
	Partial<Pick<Cell, 'players' | 'bots' | 'policy' | 'hero'>>

/** 一種量法：列出要跑哪些隊伍 */
abstract class Study {
	abstract readonly id: string
	abstract readonly title: string
	abstract setups(): Setup[]
	cells(stage: string, n: number): Cell[] {
		return this.setups().map((s) => ({
			stage,
			study: this.id,
			players: 1,
			bots: 0,
			policy: 'mixed',
			n,
			...s,
		}))
	}
}
/** 一個人，三種熟練度 */
class Skills extends Study {
	readonly id = 'skill'
	readonly title = '單人，依格擋成功率'
	setups() {
		return [0.4, 0.6, 0.85].map((skill) => ({ label: `格擋 ${skill * 100}%`, skill }))
	}
}
/** 真人與 AI 各幾個 */
class Parties extends Study {
	readonly id = 'party'
	readonly title = '隊伍人數（格擋 40%）'
	setups() {
		return [
			[1, 0],
			[2, 0],
			[3, 0],
			[4, 0],
			[1, 1],
			[1, 2],
			[1, 3],
		].map(([players, bots]) => ({
			label: bots ? `${players}＋${bots} AI` : `${players} 人`,
			players,
			bots,
			skill: 0.4,
		}))
	}
}
class Solo extends Study {
	readonly id = 'hero'
	readonly title = '單人各職業（格擋 50%）'
	setups() {
		return HEROES.map((h, hero) => ({ label: h.name, hero, skill: 0.5 }))
	}
}
/** 只會一招的打法不可以贏過看局勢 */
class Habits extends Study {
	readonly id = 'habit'
	readonly title = '單人固定打法（格擋 50%）'
	setups() {
		return Object.keys(POLICIES).map((policy) => ({ label: policy, policy, skill: 0.5 }))
	}
}
const STUDIES: Study[] = [new Skills(), new Parties(), new Solo(), new Habits()]

function run(c: Cell) {
	const r = simulate(POLICIES[c.policy], c.skill, {
		players: c.players,
		bots: c.bots,
		n: c.n,
		bossId: c.stage,
		...(c.hero === undefined ? {} : { heroes: [c.hero] }),
	})
	return { ...c, win: r.win, turns: r.turns }
}
type Result = ReturnType<typeof run>

/** have：上次跑完的，不必重跑；keep：每多一格就存一次，中途停了可以接著跑 */
function spread(cells: Cell[], have: Result[], keep: (r: Result[]) => void): Promise<Result[]> {
	const same = (a: Cell, b: Cell) =>
			a.stage === b.stage && a.study === b.study && a.label === b.label && a.n === b.n,
		out = have.filter((r) => cells.some((c) => same(c, r))),
		queue = cells.filter((c) => !out.some((r) => same(c, r)))
	if (!queue.length) return Promise.resolve(out)
	return new Promise((done, fail) => {
		let live = 0
		for (let i = 0; i < Math.min(LANES, queue.length); i++) {
			const kid = fork(fileURLToPath(import.meta.url), ['--lane'], { execArgv: process.execArgv })
			live++
			const next = () => {
				const c = queue.shift()
				if (c) kid.send(c)
				else kid.disconnect()
			}
			kid.on('message', (r: Result) => {
				out.push(r)
				keep(out)
				next()
			})
			kid.on('error', fail)
			kid.on('exit', (code) => {
				if (code) fail(new Error(`子行程結束碼 ${code}`))
				else if (!--live) done(out)
			})
			next()
		}
	})
}

function print(results: Result[], stages: string[], n: number) {
	for (const study of STUDIES) {
		const mine = results.filter((r) => r.study === study.id)
		if (!mine.length) continue
		const labels = study.setups().map((s) => s.label)
		console.log(`\n### ${study.title}\n`)
		console.log(`| 關卡 | ${labels.join(' | ')} |\n|---|${labels.map(() => '---|').join('')}`)
		for (const stage of stages) {
			const row = labels.map((l) => {
				const r = mine.find((q) => q.stage === stage && q.label === l)!
				return `${Math.round(r.win * 100)}%（${r.turns.toFixed(0)}）`
			})
			console.log(`| ${ENCOUNTERS[stage].name} | ${row.join(' | ')} |`)
		}
	}
	console.log(
		`\n每格 ${n} 場，括號是平均回合數；誤差約 ±${Math.round(50 / Math.sqrt(n))} 個百分點。`,
	)
}

if (process.argv[2] === '--lane') {
	process.on('message', (c: Cell) => process.send!(run(c)))
	// 母程序不在了就跟著結束
	process.on('disconnect', () => process.exit())
} else {
	const [n = '60', only, kinds, file] = process.argv.slice(2)
	const stages = only && only !== 'all' ? only.split(',') : STAGES
	const studies = STUDIES.filter(
		(s) => !kinds || kinds === 'all' || kinds.split(',').includes(s.id),
	)
	const results = await spread(
		stages.flatMap((s) => studies.flatMap((k) => k.cells(s, Number(n)))),
		file && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : [],
		(r) => file && writeFileSync(file, JSON.stringify(r, null, '\t')),
	)
	print(results, stages, Number(n))
}
