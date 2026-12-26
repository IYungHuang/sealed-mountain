import {
	awaitLoading,
	campOf,
	ENCOUNTERS,
	type BossRoomState,
	carryBossBag,
	type BossSubmitInput,
	chooseBossHero,
	climbBossRoom,
	joinBossRoom,
	leaveBossRoom,
	newBossRoom,
	nextStop,
	publicBossView,
	resetBossToLobby,
	setBossBots,
	setBossCalm,
	wearBossGear,
	humanSeats,
	startBossMatch,
	submitBossBeat,
	travelBossRoom,
} from '../src/rules/battle.js'
import { tickBossRoom } from '../src/rules/battleBot.js'
import { TOWER } from '../src/rules/journey.js'
import { areaOf, Walk } from '../src/rules/walk/index.js'
import { MemoryVault, type Vault } from './vault.js'

export interface Client {
	uid: string
	name: string
	send(message: string): void
}
export interface Room {
	boss: BossRoomState
	/** 正走在哪一段路上；走完才到 boss 的大廳 */
	walk: Walk | null
	clients: Set<Client>
	leaving: Map<string, ReturnType<typeof setTimeout>>
	/** 上一次整包送出去時發生過幾段劇情 */
	told?: number
}
export type Reply = { ok: boolean; error?: string }

/** 斷線多久才離席：重新整理頁面不會掉位子 */
const LEAVE_MS = 15_000
const MAX_ROOMS = 200
const rooms = new Map<string, Room>()
export let vault: Vault = new MemoryVault()
/** 啟動時換成會存檔的 */
export const useVault = (v: Vault): void => void (vault = v)
/** 打贏的人各得一份；重送不會重複給 */
function award({ boss }: Room): void {
	const { loot } = ENCOUNTERS[boss.bossId]
	if (!loot || boss.status !== 'finished' || boss.winner !== 'village') return
	for (const uid of humanSeats(boss)) vault.grant(uid, loot)
}

/** 只挑出引擎認得的欄位；防守結果一律由伺服器重算 */
export function parseBeat(body: Record<string, unknown>): BossSubmitInput {
	const str = (v: unknown) => (typeof v === 'string' ? v : undefined)
	const num = (v: unknown) => (typeof v === 'number' ? v : undefined)
	return {
		kind: str(body.kind) ?? 'attack',
		card: str(body.card),
		element: str(body.element),
		device: str(body.device),
		item: str(body.item),
		qte: str(body.qte),
		x: num(body.x),
		z: num(body.z),
		target: str(body.target),
		foe: str(body.foe),
		strike: num(body.strike),
		pace: str(body.pace),
		inputs: body.inputs,
	}
}

/** 開一段路，隊伍裡的真人都站到入口；woken：站到營火旁 */
function setOut(room: Room, id: unknown, now = Date.now(), woken = false): void {
	const area = areaOf(id)
	room.walk =
		area &&
		new Walk(
			area,
			(uid, find, what) => vault.collect(uid, find, what),
			Object.hasOwn(ENCOUNTERS, area.def.leads),
		)
	if (woken) room.walk?.wake()
	for (const uid of humanSeats(room.boss)) room.walk?.join(uid, now)
}
/** 全隊倒下，而來的路上有營火：除了回去，沒有別的事可做。半路攔下來的那種照樣原地重打 */
const fallen = ({ boss, walk }: Room): boolean =>
	!walk && boss.status === 'finished' && boss.winner !== 'village' && !!campOf(boss.bossId)
/** 在最近的營火醒來，再走過去打一次 */
function wakeUp(room: Room, by: Client, now: number): boolean {
	const { boss } = room
	if (!boss.players[by.uid] || !fallen(room)) return false
	resetBossToLobby(boss)
	setOut(room, campOf(boss.bossId), now, true)
	return true
}
/** 走完了就到下一場的大廳 */
function arrive(room: Room): boolean {
	if (!room.walk?.over) return false
	room.walk = null
	return true
}
/** 正在走，不是停下來打 */
const afoot = (room: Room): boolean => !!room.walk && !room.walk.battle
/** 每個人背著自己撿來的東西開打 */
function begin({ boss }: Room, by: Client, now: number): boolean {
	for (const uid of humanSeats(boss)) carryBossBag(boss, uid, vault.of(uid).bag)
	return startBossMatch(boss, by, now)
}
/** 路上被攔下來：整隊換到那一場，不經過大廳直接開打 */
function waylay(room: Room, by: Client, now: number): void {
	const { battle } = room.walk ?? {}
	if (!battle || room.boss.bossId === battle.stage) return
	travelBossRoom(room.boss, battle.stage)
	if (begin(room, by, now)) awaitLoading(room.boss, now)
}
/** 路上那一場已經打贏了：除了繼續走，沒有別的事可做，勝利不能被重來洗掉 */
const wonDetour = ({ boss, walk }: Room): boolean =>
	!!walk?.battle && boss.status === 'finished' && boss.winner === 'village'
/** 路上那一場打贏了：回到停下來的地方，前面等著的還是原來那一場 */
function goOn(room: Room, by: Client): boolean {
	const { boss, walk } = room
	if (!walk || !wonDetour(room) || !boss.players[by.uid]) return false
	travelBossRoom(boss, walk.area.def.leads)
	walk.resume()
	arrive(room)
	return true
}
/** 只送位置，不帶整場的狀態 */
function pushSteps(room: Room): void {
	if (!room.walk || !afoot(room)) return
	const msg = JSON.stringify({ type: 'steps', people: room.walk.where() })
	for (const c of room.clients) c.send(msg)
}

export function push(room: Room, now = Date.now()): void {
	award(room)
	const shared = {
		type: 'tugboss',
		serverNow: now,
		tugBoss: publicBossView(room.boss),
		walk: afoot(room) ? room.walk!.view() : null,
		/** 打完要回去的那段路 */
		detour: room.walk?.battle ? room.walk.area.id : null,
	}
	// 收藏只給本人
	for (const c of room.clients) {
		const { gear, bag, found } = vault.of(c.uid)
		c.send(JSON.stringify({ ...shared, own: gear, bag, ...(afoot(room) ? { found } : {}) }))
	}
}

/** stage 只在開新房時有用，沒指定就從塔的第一站開始；房間已經在了，就照房間的 */
export function enter(id: string, client: Client, stage = ''): Room | null {
	let room = rooms.get(id)
	if (!room) {
		if (rooms.size >= MAX_ROOMS) return null
		const area = areaOf(stage),
			to = area?.def.leads ?? stage
		room = {
			boss: newBossRoom(Object.hasOwn(ENCOUNTERS, to) ? to : TOWER.first.stage),
			walk: null,
			clients: new Set(),
			leaving: new Map(),
		}
		setOut(room, area?.id)
		rooms.set(id, room)
	}
	clearTimeout(room.leaving.get(client.uid))
	room.leaving.delete(client.uid)
	room.clients.add(client)
	return room
}

export function exit(id: string, room: Room, client: Client, delay = LEAVE_MS): void {
	room.clients.delete(client)
	if ([...room.clients].some((c) => c.uid === client.uid)) return
	// 斷線當成離開視窗：一個人玩的話，敵人等他回來
	submitBossBeat(room.boss, client.uid, { kind: 'pace', pace: 'away' })
	clearTimeout(room.leaving.get(client.uid))
	room.leaving.set(
		client.uid,
		setTimeout(() => {
			room.leaving.delete(client.uid)
			leaveBossRoom(room.boss, client.uid)
			room.walk?.drop(client.uid)
			arrive(room)
			push(room)
			if (!room.clients.size && !room.leaving.size) rooms.delete(id)
		}, delay),
	)
}

export function act(
	room: Room,
	client: Client,
	action: string,
	body: Record<string, unknown>,
	now = Date.now(),
): Reply {
	const { boss } = room
	const done = (ok: boolean, error: string): Reply => {
		if (ok) push(room, now)
		return ok ? { ok } : { ok, error }
	}
	switch (action) {
		case 'join': {
			const ok = joinBossRoom(boss, client)
			if (ok) room.walk?.join(client.uid, now)
			return done(
				ok,
				boss.status === 'playing' ? '戰鬥進行中，結束後才能加入' : '隊伍已滿（上限 4 人）',
			)
		}
		case 'hero':
			return done(chooseBossHero(boss, client.uid, body.hero), '現在不能換角色')
		case 'bots':
			return done(setBossBots(boss, client.uid, body.count), '現在不能調整 AI 隊友')
		case 'calm':
			return done(setBossCalm(boss, client.uid, body.on, now), '只有房主能改節奏')
		case 'wear': {
			const own = body.gear === null ? null : vault.find(client.uid, body.gear)
			return done(own !== undefined && wearBossGear(boss, client.uid, own), '現在不能換裝備')
		}
		case 'evolve': {
			// 開打後不能動，否則身上那件會跟收藏對不起來
			const p = boss.players[client.uid]
			if (!p || boss.status === 'playing') return done(false, '現在不能演化')
			const next = vault.evolve(client.uid, body.gear, body.branch)
			if (next && p.gear?.some((o) => o.def === next.def)) wearBossGear(boss, client.uid, next)
			return done(!!next, '不能這樣演化')
		}
		case 'step': {
			const ok = !!room.walk?.move(client.uid, { x: body.x, z: body.z, turn: body.turn }, now)
			const past = room.walk?.past.length
			waylay(room, client, now)
			if (arrive(room) || !afoot(room) || past !== room.told) push(room, now)
			else pushSteps(room)
			room.told = past
			return { ok }
		}
		case 'touch':
			return done(!!room.walk?.touch(client.uid, body.id), '')
		case 'start':
			if (afoot(room)) return done(false, '還沒走到')
			if (wonDetour(room)) return done(goOn(room, client), '你不在隊伍裡')
			if (fallen(room)) return done(wakeUp(room, client, now), '你不在隊伍裡')
			return done(begin(room, client, now), '戰鬥進行中，或人數不足')
		case 'leave':
			leaveBossRoom(boss, client.uid)
			room.walk?.drop(client.uid)
			arrive(room)
			return done(true, '')
		case 'reset':
			// 旁觀的人不能中斷別人的戰鬥
			if (!boss.players[client.uid]) return done(false, '你不在隊伍裡')
			if (wonDetour(room)) return done(goOn(room, client), '')
			if (fallen(room)) return done(wakeUp(room, client, now), '')
			resetBossToLobby(boss)
			return done(true, '')
		case 'climb': {
			if (room.walk?.battle) return done(goOn(room, client), '打贏了才能繼續走')
			const stop = nextStop(boss),
				ok = climbBossRoom(boss, client.uid)
			if (ok) setOut(room, stop?.way, now)
			return done(ok, '打贏這一層才能往上走')
		}
		case 'beat':
			submitBossBeat(boss, client.uid, parseBeat(body), now)
			if (body.kind === 'item') {
				const left = boss.players[client.uid]?.bag
				if (left) vault.spend(client.uid, left)
			}
			tickBossRoom(boss, now)
			return done(true, '')
		default:
			return done(false, '未知的操作')
	}
}

/** AI 出手與逾時都不是由請求觸發 */
export function tick(now = Date.now()): void {
	for (const room of rooms.values())
		if (room.boss.status === 'playing' && tickBossRoom(room.boss, now)) push(room, now)
}
