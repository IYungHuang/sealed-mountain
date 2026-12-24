// 反擊時人站在哪、什麼時候動：每種站法一個類別，core.js 依角色挑一個。純計算，不碰 THREE。
// 新增一種站法：繼承 Staging，實作 spot 與 at；鏡頭、特效與測試都只透過這兩個方法問位置。
import { clamp, lerp, smooth } from './ease.js'

export class Staging {
	/** 出手時會不會衝過去：決定殘影、速度線，以及鏡頭跟不跟著離開陣位 */
	rushes = false

	/**
	 * T：core.js 的時間常數；hold：命中後停多久才退回陣位
	 * who.room：身後還有多少空地可以退
	 */
	constructor(T, hold) {
		if (new.target === Staging) throw new Error('Staging 是抽象類別')
		this.T = T
		this.hold = hold
	}
	/** 命中當下的位置 */
	spot(_who) {
		throw new Error('spot 未實作')
	}
	/** t 毫秒時的位置與動作；mv 是招式表的那一列 */
	at(_t, _who, _mv) {
		throw new Error('at 未實作')
	}
}

/** 躍過去打：騎士、聖騎士 */
export class LeapStaging extends Staging {
	rushes = true
	/** land：命中後幾毫秒著地；z／leap：命中當下的站位與騰空高度；lanes：主角與隊友各站哪一條線 */
	constructor(T, hold, { land, z, leap, lanes }) {
		super(T, hold)
		Object.assign(this, { land, z, leap, lanes })
	}
	spot({ slot }) {
		return { x: this.lanes[slot], y: this.leap, z: this.z + (slot < 2 ? 0 : 0.35) }
	}
	at(t, who, mv) {
		const { home, slot } = who,
			hit = this.T.COUNTER_IMPACT,
			c = this.spot(who),
			start = 560 + slot * 25
		if (t < hit) {
			const k = clamp((t - start) / (hit - start), 0, 1),
				crouch = smooth(180, 520, t) * (1 - smooth(560, 680, t)),
				e = k * k * (2 - k)
			return {
				pos: {
					x: lerp(home.x, c.x, e),
					y: c.y * smooth(0.35, 0.95, k),
					z: lerp(home.z, c.z, e) + crouch * 0.28,
				},
				clip: mv.clip,
				clipT:
					t < start
						? 0.3 * smooth(80, 520, t)
						: k < 0.82
							? lerp(0.3, mv.raise, k / 0.82)
							: lerp(mv.raise, mv.contact - 0.015, (k - 0.82) / 0.18),
				lean: 0.25 * (crouch * 0.2 + smooth(0, 0.3, k) * 0.45),
				snap: false,
				dash: k > 0.02 && k < 0.8,
			}
		}
		const q = t - hit,
			e = smooth(this.hold, 1260, q)
		return {
			pos: {
				x: lerp(c.x, home.x, e),
				y: c.y * (1 - smooth(10, this.land, q)),
				z: lerp(c.z, home.z, e),
			},
			clip: q < (mv.end - mv.contact) * 1000 ? mv.clip : null,
			clipT: Math.min(mv.end, mv.contact + q / 1000),
			lean: 0.08 * (1 - smooth(60, 380, q)),
			snap: q < 40,
			dash: q > this.hold + 40 && q < 1180,
		}
	}
}

/** 站在自己的位置打：法師、弓手。動捕照原速播，往後讓一步的位移只在雙腳離地時發生 */
export class StandingStaging extends Staging {
	/** back：往後讓多遠；air：雙腳離地的起迄（動作檔的秒數，見 tools/rigging/captured.py 的 Hop） */
	constructor(T, hold, { back = 0, air = [0, 1] } = {}) {
		super(T, hold)
		Object.assign(this, { back, air })
	}
	away({ room = Infinity }) {
		return Math.min(this.back, room)
	}
	spot(who) {
		return { x: who.home.x, y: 0, z: who.home.z + this.away(who) }
	}
	at(t, who, mv) {
		const q = t - this.T.COUNTER_IMPACT,
			clipT = clamp(mv.contact + q / 1000, 0, mv.end),
			[a, b] = this.air,
			// 收完勢再走回來
			home = smooth(this.hold, 1260, q),
			walking = this.away(who) > 0.05 && q > this.hold
		return {
			pos: {
				x: who.home.x,
				y: 0,
				z: who.home.z + this.away(who) * clamp((clipT - a) / (b - a), 0, 1) * (1 - home),
			},
			clip: walking ? (home < 1 ? 'Run' : null) : clipT < mv.end ? mv.clip : null,
			clipT: walking ? (q - this.hold) / 1000 : clipT,
			lean: 0,
			snap: q >= 0 && q < 40,
			dash: false,
			// 沒離開自己的地方：保持腳下的高度，身體完全轉向對手
			grounded: true,
		}
	}
}
