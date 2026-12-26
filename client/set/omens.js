// 預兆：規則說「下一回合有事」（events.ts 的 omen），布景先動起來，不寫字。
// 每一種樣子是 Omen 的子類別；哪件事配哪一種、在哪裡，由各場地的布景資料寫，這裡不認得任何一關。
import { Piece } from './piece.js'

/** 一種預兆：每隔一段時間動一下，直到事情發生 */
export class Omen {
	/** 每兩下之間最短與最長隔多久（毫秒） */
	every = [500, 900]
	/** @param {{ at: number[][] }} spec at：哪些地方 [x, 離街面多高, z]，每一下挑一個 */
	constructor({ at, every }) {
		if (new.target === Omen) throw new Error('Omen 是抽象的')
		this.at = at
		if (every) this.every = every
		this.left = 0
		this.beat = 0
	}
	/** 動一下。stage：{ fx, tell }；spot：這一下在哪裡；n：第幾下 */
	stir(_stage, _spot, _n) {
		throw new Error('Omen.stir 要由子類別實作')
	}
	step(dv, stage, rand = Math.random) {
		this.left -= dv
		if (this.left > 0) return
		const [least, most] = this.every
		this.left = least + (most - least) * rand()
		const [x, y, z] = this.at[Math.floor(rand() * this.at.length)]
		this.stir(stage, { x, y, z }, this.beat++, rand)
	}
	/** 事情發生了或這一場結束：下一次從頭來 */
	rest() {
		this.left = 0
		this.beat = 0
	}
}

/** 震下來的灰，與跟著掉的碎屑 */
const DUST = 0xc4b9a2,
	GRIT = 0x2e2920

/** 水底冒泡，一次比一次急 */
export class Bubbles extends Omen {
	every = [130, 420]
	stir({ tell }, { x, z }, n, rand) {
		const spread = 0.5,
			at = { x: x + (rand() - 0.5) * spread, z: z + (rand() - 0.5) * spread }
		tell({ type: 'stir', at, r: 0.2 + 0.14 * rand(), push: Math.min(2, 1 + n * 0.06) })
	}
}

/** 有人在另一邊敲：三下一組，縫裡震出灰 */
export class Knocks extends Omen {
	every = [330, 380]
	stir({ fx }, { x, y, z }, n) {
		const beat = n % 6
		if (beat > 2) return
		fx.sparks?.({
			x,
			y,
			z,
			count: 5 + 2 * beat,
			speed: 1.6,
			dy: 1,
			color: GRIT,
			life: 0.6,
			size: 0.06,
			spread: 0.3,
		})
		fx.sound?.('knock', { gain: 0.4 + 0.1 * beat })
		fx.smoke?.({ x, y, z, size: 1.1 + 0.2 * beat, color: DUST, vy: 0.35, life: 900 })
	}
}

/** 頭上有東西在動：灰和碎屑一把一把往下掉 */
export class Trickle extends Omen {
	every = [240, 620]
	stir({ fx }, { x, y, z }, n, rand) {
		const side = (rand() - 0.5) * 0.7
		const at = { x: x + side, y, z }
		fx.smoke?.({ ...at, size: 1 + 0.6 * rand(), color: DUST, vy: -1.1, life: 1200 })
		fx.sparks?.({
			...at,
			count: 7,
			speed: 0.6,
			dy: -1,
			color: GRIT,
			life: 0.9,
			size: 0.05,
			spread: 0.4,
		})
		if (n % 4 === 0) fx.sound?.('grit', { gain: 0.5 })
	}
}

export const OMENS = { bubbles: Bubbles, knocks: Knocks, trickle: Trickle }

/** 這一場現在有預兆、還沒發生的事 */
export const pendingIn = (log) =>
	Object.entries(log ?? {})
		.filter(([, { done }]) => done === undefined)
		.map(([id]) => id)

/** 一場的預兆。signs：事件 id → { sign, at, every? } */
export class Omens extends Piece {
	id = 'omens'
	/** @type {Record<string, { sign: string, at: number[][], every?: number[] }>} */
	signs = {}
	build(kit) {
		this.stage = { fx: kit.fx ?? {}, tell: (e) => kit.tell(e) }
		this.active = new Set()
		this.omens = new Map(
			Object.entries(this.signs).map(([id, { sign, ...spec }]) => {
				const Kind = OMENS[sign]
				if (!Kind) throw new Error(`沒有叫「${sign}」的預兆`)
				return [id, new Kind(spec)]
			}),
		)
	}
	on(event) {
		if (event.type !== 'events') return
		this.active = new Set(pendingIn(event.log))
		for (const [id, omen] of this.omens) if (!this.active.has(id)) omen.rest()
	}
	step(dv) {
		for (const id of this.active) this.omens.get(id)?.step(dv, this.stage)
	}
}
