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
		r.boss.hp,
		r.boss.facing,
		r.boss.move,
		r.winner,
		r.strike?.hits.join() ?? '',
		r.surfaces.map((s) => `${s.kind}${r2(s.x)},${r2(s.z)},${s.left}`).join('/'),
		...r.seatOrder.map((u) => {
			const p = r.players[u]
			return [p.hp, p.ap, r2(p.x), r2(p.z), r.pendingHits[u]?.hits.length ?? 0].join()
		}),
	].join('|')

export function traces(): Record<string, string> {
	const out: Record<string, string> = {}
	for (const policy of ['mixed', 'alwaysCast', 'dodgeCast'])
		for (const [players, bots] of [
			[1, 0],
			[2, 0],
			[4, 0],
			[1, 3],
		]) {
			const h = createHash('sha256')
			const r = simulate(POLICIES[policy], 0.6, {
				players,
				bots,
				n: 20,
				watch: (room) => h.update(view(room) + '\n'),
			})
			out[`${policy} ${players}+${bots}`] =
				`${h.digest('hex').slice(0, 16)} win ${r2(r.win)} turns ${r2(r.turns)}`
		}
	return out
}
if (process.argv[1] === fileURLToPath(import.meta.url))
	writeFileSync(FILE, JSON.stringify(traces(), null, '\t') + '\n')
