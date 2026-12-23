// Boss 討伐的 AI 隊友：決策與出手節奏。席位的增減在 tugboss.ts。
import {
	activeSeats,
	BOSS_LANES,
	botSeats,
	bossTick,
	type BossDefenseInput,
	type BossLane,
	type BossRoomState,
	type BossSubmitInput,
	canMoveTo,
	humanSeats,
	rollBossSlot,
	submitBossTurn,
} from './tugboss.js'

/** 每一段攻擊的格擋與閃避機率；調整後要跑 bossBalance 的混合隊伍 */
export const BOT_PARRY = 0.4
export const BOT_DODGE = 0.1
export const BOT_PERFECT = 0.2

/** 出手節奏（毫秒） */
export const BOT_FIRST_MS = 1400
/** 真人還在選招：隊友輪流出手，不占鏡頭 */
export const BOT_GAP_MS = 1100
/** 真人都行動完：等上一段出招演完，鏡頭才不會在隊友間亂切 */
export const BOT_SHOW_MS = 2100
/** 剛觸發反擊：等反擊演完 */
export const BOT_AFTER_COUNTER_MS = 3200
/** 最後一擊之後多久回報防守 */
export const BOT_DEFEND_MS = 180

const terrainAt = (room: BossRoomState, l: BossLane) =>
	room.terrain[l].state === 'intact' ? room.terrain[l].id : null
/** 走得到的站位（含原地） */
export const reachableLanes = (room: BossRoomState, uid: string): BossLane[] =>
	BOSS_LANES.filter(
		(l) => l === room.players[uid].lane || canMoveTo(room, room.players[uid].lane, l),
	)

export const strongAttack = (room: BossRoomState, uid: string): BossSubmitInput =>
	room.players[uid].focus >= 2
		? { card: room.boss.shieldActive ? 'smash' : 'power' }
		: { card: 'steady' }

/** 看局勢出招：霸王卡住就全力打、用石柱、誘砸裂橋、佔符文 */
export function readBoard(room: BossRoomState, uid: string): BossSubmitInput {
	const p = room.players[uid]
	const here = terrainAt(room, p.lane)
	const threatened = room.candidates.includes(p.lane)
	// AI 不拆真人正在用的掩護
	const shelter =
		p.bot &&
		humanSeats(room).some((u) => !room.players[u].downed && room.players[u].lane === p.lane)
	if (here === 'pillar' && p.focus >= 2 && !shelter && (!threatened || room.boss.shieldActive))
		return { kind: 'topple' }
	const fresh = p.stay < 2 && p.focus >= 2
	if (fresh && (room.stuckTurns > 0 || !threatened)) return strongAttack(room, uid)
	if (fresh && (here === 'pillar' || here === 'rune')) return strongAttack(room, uid)
	const lanes = reachableLanes(room, uid)
	if (p.hp < 45) {
		const safe = lanes.find((l) => !room.candidates.includes(l))
		if (safe !== undefined) return { card: 'steady', move: safe }
	}
	// 專注不足或已被看穿：趁普攻換位
	if (p.focus < 2 || p.stay >= 2) {
		const others = lanes.filter((l) => l !== p.lane)
		const better =
			others.find((l) => ['pillar', 'rune'].includes(terrainAt(room, l) ?? '')) ??
			(p.stay >= 1 ? (others.find((l) => !room.candidates.includes(l)) ?? others[0]) : undefined)
		if (better !== undefined) return { card: 'steady', move: better }
	}
	return strongAttack(room, uid)
}

/** 有人倒地先救人，真人優先 */
export function rescueTarget(room: BossRoomState): string | undefined {
	const down = room.seatOrder.filter((u) => room.players[u].downed)
	return down.find((u) => !room.players[u].bot) ?? down[0]
}

/** 可重現的亂數，席位編號與伺服器其他用途錯開 */
function botRoll(room: BossRoomState, uid: string, slot: number): number {
	return rollBossSlot(room.seed, room.turnNo, 60 + room.seatOrder.indexOf(uid), slot)
}

export function botAction(room: BossRoomState, uid: string): BossSubmitInput {
	const target = rescueTarget(room)
	if (target) return { kind: 'rescue', target }
	const r = botRoll(room, uid, 0)
	const qte = r < BOT_PERFECT ? 'perfect' : r < 0.9 ? 'good' : 'miss'
	return { kind: 'attack', ...readBoard(room, uid), qte }
}

export function botDefense(room: BossRoomState, uid: string): BossSubmitInput {
	const inputs: BossDefenseInput[] = []
	;(room.pendingHits[uid]?.hits ?? []).forEach((at, i) => {
		const r = botRoll(room, uid, 1 + i)
		if (r < BOT_PARRY) inputs.push({ at, mode: 'parry' })
		else if (r < BOT_PARRY + BOT_DODGE) inputs.push({ at, mode: 'dodge' })
	})
	return { kind: 'defend', inputs }
}

/** 到時間就讓一位 AI 行動；每次最多一個動作 */
export function stepBossBots(room: BossRoomState, now = Date.now()): boolean {
	if (room.status !== 'playing') return false
	const defending = room.phase === 'boss_turn'
	const done = defending ? room.defendedUids : room.actedUids
	const pending = activeSeats(room).filter((u) => !done.includes(u))
	const uid = pending.find((u) => room.players[u].bot)
	if (!uid) return false
	if (defending) {
		const hits = room.pendingHits[uid]?.hits ?? []
		// 連擊打完才能回報，太早會被當成全中
		if (now < room.phaseStartedAt + (hits[hits.length - 1] ?? 0) + BOT_DEFEND_MS) return false
		return submitBossTurn(room, uid, botDefense(room, uid), now).accepted
	}
	const acted = room.actedUids.length > 0 && room.lastAction !== null
	const countered =
		room.lastDefense?.counterTriggered && room.lastDefense.at === room.phaseStartedAt
	const choosing = pending.some((u) => !room.players[u].bot)
	const opened = room.phaseStartedAt + (countered ? BOT_AFTER_COUNTER_MS : BOT_FIRST_MS)
	const last = acted ? room.lastAction!.at + (choosing ? BOT_GAP_MS : BOT_SHOW_MS) : 0
	if (now < Math.max(opened, last)) return false
	if (submitBossTurn(room, uid, botAction(room, uid), now).accepted) return true
	// 只有一位真人時沒有出招逾時，被拒就一定要補一招，否則回合會卡死
	return submitBossTurn(room, uid, { kind: 'attack', card: 'steady', qte: 'good' }, now).accepted
}

/** 房間時鐘：AI 行動＋逾時保護 */
export function tickBossRoom(room: BossRoomState, now = Date.now()): boolean {
	const bots = botSeats(room).length > 0 && stepBossBots(room, now)
	return bossTick(room, now) || bots
}
