// 固定種子跑完整場，記下每一步的結果。重構前後必須一模一樣；改平衡時用 `tsx test/golden/trace.ts` 重錄。
import { createHash } from 'node:crypto'
import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import type { BossRoomState } from '../../src/rules/battle.js'
import { POLICIES, simulate } from '../battleBalance.js'

const FILE = fileURLToPath(new URL('./trace.json', import.meta.url))
const r2 = (n: number) => Math.round(n * 100) / 100
/** 只取玩家感覺得到的結果，不看欄位名稱，搬動內部結構不會誤報 */
const view = (r: BossRoomState) =>
	[
		r.turnNo,
		r.phase,
		r2(r.foes[0].hp),
		r.foes[0].facing,
		r.foes[0].move,
		r.winner,
		r.strike?.hits.join() ?? '',
		r.surfaces.map((s) => `${s.kind}${r2(s.x)},${r2(s.z)},${s.left}`).join('/'),
		...r.seatOrder.map((u) => {
			const p = r.players[u]
			return [r2(p.hp), p.ap, r2(p.x), r2(p.z), r.pendingHits[u]?.hits.length ?? 0].join()
		}),
	].join('|')

export const HABITS = ['mixed', 'alwaysCast', 'dodgeCast']
export const PARTIES = [
	[1, 0],
	[2, 0],
	[4, 0],
	[1, 3],
] as const
export function trace(policy: string, players: number, bots: number): string {
	const h = createHash('sha256')
	const r = simulate(POLICIES[policy], 0.6, {
		players,
		bots,
		n: 20,
		watch: (room) => h.update(view(room) + '\n'),
	})
	return `${h.digest('hex').slice(0, 16)} win ${r2(r.win)} turns ${r2(r.turns)}`
}
if (process.argv[1] === fileURLToPath(import.meta.url)) {
	const out = HABITS.flatMap((k) =>
		PARTIES.map(([p, b]) => [`${k} ${p}+${b}`, trace(k, p, b)] as const),
	)
	writeFileSync(FILE, JSON.stringify(Object.fromEntries(out), null, '\t') + '\n')
}
