// AI 隊友的個性：同樣的局勢，每位英雄想站的地方不同。只加偏好，不寫死動作，救人與保命照舊。
import { coverFor, dist, type Vec } from './arena.js'
import {
	activeSeats,
	type BossRoomState,
	defOf,
	levelAt,
	isNear,
	kindOf,
	livingFoes,
	nearestFoe,
	SETTLED,
} from './battle.js'
import type { Hero } from './heroes.js'
import { loadoutOf } from './loadout.js'

export abstract class Nature {
	/** 多怕受傷：1 是一點血換一點傷害 */
	abstract readonly fear: number
	/** 輪到自己之後多久才動（毫秒）：衝動的先走，謹慎的先看 */
	readonly pause: number = 0
	/** 比一般 AI 多擋得住幾成；出手與評估用同一個數字，才不會高估自己 */
	readonly nerve: number = 0
	/** 有多想在這裡過這一回合，以傷害點數計。每個落腳點都會問，不能找路 */
	abstract lean(room: BossRoomState, uid: string, at: Vec): number
}

/** 有沒有貼在任何一個敵人身邊 */
const besideAny = (room: BossRoomState, at: Vec): boolean =>
	livingFoes(room).some((f) => isNear(room, f, at))

/** 搶到魔王面前，敢賭整套格擋 */
class Bold extends Nature {
	readonly fear = 1.2
	override readonly nerve = 0.12
	lean(room: BossRoomState, _uid: string, at: Vec): number {
		return besideAny(room, at) ? 8 : 0
	}
}

/** 守在隊友身旁，近到擋得住刀；血越少的越想守 */
class Warden extends Nature {
	readonly fear = 1.4
	override readonly pause = 1200
	override readonly nerve = 0.06
	lean(room: BossRoomState, uid: string, at: Vec): number {
		const mates = activeSeats(room)
			.map((u) => room.players[u])
			.filter((m) => m.uid !== uid && !loadoutOf(m).ward)
		const { ward } = loadoutOf(room.players[uid])
		return Math.max(
			0,
			...mates.map((m) => {
				const gap = Math.max(0, dist(m, at) - ward * 0.9)
				return (6 + 34 * (1 - m.hp / m.maxHp)) * Math.max(0, 1 - gap / 4)
			}),
		)
	}
}

/** 每回合換地方，有高處就上去，不讓魔王近身 */
class Roamer extends Nature {
	readonly fear = 1.6
	override readonly pause = 600
	lean(room: BossRoomState, uid: string, at: Vec): number {
		const moved = dist(at, room.players[uid].from) >= SETTLED
		return (moved ? 6 : 0) + this.climbing(room, at) - (besideAny(room, at) ? 12 : 0)
	}
	/** 高處最好；還上不去就先往梯腳靠 */
	private climbing(room: BossRoomState, at: Vec): number {
		const def = defOf(room)
		if (levelAt(def, at)) return 24
		const ladders = def.floor.flatMap((r) => r.ladders ?? [])
		return Math.max(0, ...ladders.map((l) => 16 - dist(at, l) * 2))
	}
}

/** 離得遠遠的，躲在東西後面 */
class Schemer extends Nature {
	readonly fear = 1.9
	override readonly pause = 1800
	lean(room: BossRoomState, _uid: string, at: Vec): number {
		const foe = nearestFoe(room, at)
		const far = Math.min(6, Math.max(0, dist(foe, at) - kindOf(room, foe).near))
		return far * 1.5 + (coverFor(room.props, foe, at) >= 0 ? 8 : 0) - (besideAny(room, at) ? 14 : 0)
	}
}

const PLAIN = new (class extends Nature {
	readonly fear = 1.6
	lean(): number {
		return 0
	}
})()
const NATURES: Record<string, Nature> = {
	knight: new Bold(),
	mage: new Schemer(),
	archer: new Roamer(),
	paladin: new Warden(),
}
/** 新英雄還沒寫個性時，先照一般人的想法 */
export const natureOf = (hero: Hero): Nature => NATURES[hero.id] ?? PLAIN
