// 對戰座標：每一招的動作、特效與鏡頭都以「對手在正前方」設計。這裡決定那套座標怎麼落到場上。
// 對上巨型魔王就是場景本身（STRAIGHT）；對上人形大小的敵人，把整套轉到牠的方向，打在身上的部分縮到牠的大小。
import { BossCine } from './core.js'
import { space } from './camera/space.js'

const { clamp, lerp, smooth } = BossCine
const FLOOR = 0.35

export class Frame {
	/** 對手轉到正前方要轉多少 */
	yaw = 0
	duel = false
	/** 場上 → 對戰座標 */
	into(p) {
		return p
	}
	/** 對戰座標 → 場上，大小不變：人與鏡頭用 */
	out(p) {
		return p
	}
	/** 打在對手身上的位置：高度與深淺配合牠的體型 */
	spot(p) {
		return p
	}
	/** 特效參數：位置、大小與噴濺方向 */
	fx(o) {
		return o
	}
	/** 照這些機位（對戰座標）決定從哪一側拍 */
	from(_spots) {
		return this
	}
	/** 騰空高度 */
	leap(y) {
		return y
	}
	push = 1
	/** 鏡頭關鍵格的構圖 */
	lens = null
	camera(c) {
		return c
	}
}
export const STRAIGHT = new Frame()

/** 對手中心在對戰座標裡的位置；分鏡裡近戰的接觸點在 -2.75 */
const FOE_Z = -4.25
/** 分鏡裡魔王胸口的高度 */
const BOSS_CHEST = 3.6

/** 進攻分鏡大致會用到的機位 */
const ATTACK_SPOTS = [
	{ x: 2.3, y: 1.2, z: -4.2 },
	{ x: 3.7, y: 1.2, z: -2.8 },
	{ x: 3.5, y: 1.2, z: -1.2 },
]
/** 為了越過岩塊，鏡頭最多抬高多少 */
const RISE = 1.7

export class Duel extends Frame {
	duel = true
	/**
	 * home：自己的位置；foe：對手的位置；chest：對手胸口高度；
	 * sight：{ crowd(x, z)：鏡頭放在那裡多擠，0 最好；clear(pos, targets)：要看得到他們至少得多高 }
	 */
	constructor(home, foe, chest, sight) {
		super()
		const dx = home.x - foe.x,
			dz = home.z - foe.z
		this.yaw = Math.hypot(dx, dz) > 0.05 ? Math.atan2(dx, dz) : 0
		this.foe = { x: foe.x, z: foe.z }
		this.sin = Math.sin(this.yaw)
		this.cos = Math.cos(this.yaw)
		this.scale = (chest - FLOOR) / (BOSS_CHEST - FLOOR)
		this.side = 1
		this.sight = sight
		this.marks = [
			{ x: home.x, y: 1.2, z: home.z },
			{ x: foe.x, y: 1.2, z: foe.z },
		]
		this.from(ATTACK_SPOTS)
	}
	from(spots) {
		const cost = (s) =>
			spots.reduce((n, p) => {
				const q = this.inside(this.out({ x: p.x * s, y: p.y, z: p.z })),
					up = this.sight.clear(q, this.marks) - q.y
				return n + (this.sight.crowd(q.x, q.z) + Math.min(up, 4)) / spots.length
			}, 0)
		// 英雄在左、對手在右；那一側明顯比較擠才整個鏡像
		this.side = cost(-1) + 0.2 < cost(1) ? -1 : 1
		return this
	}
	inside(p) {
		p.x = clamp(p.x, -space().duelEdge, space().duelEdge)
		return p
	}
	into(p) {
		const x = p.x - this.foe.x,
			z = p.z - this.foe.z
		return {
			x: x * this.cos - z * this.sin,
			y: p.y,
			z: x * this.sin + z * this.cos + FOE_Z,
		}
	}
	out(p) {
		const z = p.z - FOE_Z
		return {
			x: this.foe.x + p.x * this.cos + z * this.sin,
			y: p.y,
			z: this.foe.z - p.x * this.sin + z * this.cos,
		}
	}
	/** 0 在自己這邊，1 在對手身上 */
	reach(z) {
		return smooth(-2.5, -3.2, z)
	}
	spot(p) {
		const k = this.reach(p.z),
			s = lerp(1, this.scale, k)
		return this.out({
			x: p.x * s,
			y: p.y > FLOOR ? FLOOR + (p.y - FLOOR) * s : p.y,
			// 魔王很厚，貫穿的光可以拉長；人形的只穿過去一點
			z: Math.max(p.z, FOE_Z - 2.4),
		})
	}
	fx(o) {
		const at = this.spot(o),
			k = this.reach(o.z),
			dx = o.dx || 0,
			dz = o.dz || 0
		return Object.assign({}, o, at, {
			size: o.speed === undefined && o.size ? o.size * lerp(1, 0.58, k) : o.size,
			speed: o.speed && o.speed * lerp(1, 0.7, k),
			spread: o.spread && o.spread * lerp(1, 0.6, k),
			dx: dx * this.cos + dz * this.sin,
			dz: dz * this.cos - dx * this.sin,
		})
	}
	leap(y) {
		return y * 0.5
	}
	// 對手不是巨人：不用仰拍，兩個人撐滿畫面。貼著臉拍的特寫維持原樣
	lens = (g) => {
		const k = smooth(1.7, 3, g.d)
		return Object.assign({}, g, {
			fov: lerp(g.fov, Math.max(36, g.fov - 11), k),
			y: g.y + 0.25 * k,
			n: [clamp(g.n[0] * 0.95, -0.42, 0.42), lerp(g.n[1], clamp(g.n[1] * 0.4, -0.16, 0.1), k)],
		})
	}
	/** 最後一刀格擋後推近多少：對手跟人一樣近，推到底會整個被他擋住 */
	push = 0.4
	camera(c) {
		const s = this.side,
			turn = (p) => this.out({ x: p.x * s, y: p.y, z: p.z })
		const pos = this.inside(turn(c.pos))
		pos.y = Math.min(pos.y + RISE, this.sight.clear(pos, this.marks))
		return Object.assign({}, c, { pos, look: turn(c.look), roll: c.roll * s })
	}
}

/** 巨型敵人：座標跟著英雄與目標轉，體型、焦段與距離都不改 */
export class GiantFrame extends Duel {
	constructor(home, foe, chest, sight) {
		super(home, foe, chest, sight)
		this.scale = 1
	}
	leap(y) {
		return y
	}
	lens = null
	push = 1
	fx(o) {
		const at = this.spot(o),
			dx = o.dx || 0,
			dz = o.dz || 0
		return Object.assign({}, o, at, {
			dx: dx * this.cos + dz * this.sin,
			dz: dz * this.cos - dx * this.sin,
		})
	}
}

/** 對手在天上：鏡頭放低、退開、往上仰，人站在畫面下緣，把上面讓給牠 */
export class SkyDuel extends Duel {
	/** alt：牠離地多高；bulk：體型倍率，越大退得越開 */
	constructor(home, foe, chest, sight, alt, bulk = 1) {
		super(home, foe, chest, sight)
		this.bulk = bulk - 1
		this.high = smooth(0.8, 4, alt)
	}
	lens = (g) => {
		const wide = smooth(1.7, 3, g.d),
			k = this.high * wide,
			big = this.bulk * wide
		return Object.assign({}, g, {
			d: g.d + 1.1 * k + 2.2 * big,
			fov: g.fov + 9 * k + 14 * big,
			y: lerp(g.y, Math.min(g.y, 0.9), k),
			n: [lerp(g.n[0], g.n[0] * 1.1, k), lerp(g.n[1], -0.52, k)],
		})
	}
	push = 0.16
}

/** 被一群東西圍住：人往畫面中間站、鏡頭退一點，留出頭上那一團的位置 */
export class SwarmDuel extends Duel {
	lens = (g) => {
		const k = smooth(1.7, 3, g.d)
		return Object.assign({}, g, {
			d: g.d + 1.3 * k,
			fov: g.fov + 6 * k,
			n: [lerp(g.n[0], g.n[0] * 0.55, k), lerp(g.n[1], -0.42, k)],
		})
	}
	push = 0.12
}
