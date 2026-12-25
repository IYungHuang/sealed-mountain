// 更衣：一位英雄身上該穿什麼（預設的加上玩家裝備的）、載入、穿上、換下與回收。
// 載入期間又換了，舊的那一批直接作廢，不會蓋掉新的。
import { GEAR_LOOKS, HERO_RIGS, lookOf, rigOf } from './catalog.js'
import { lookKey } from './look.js'
import { Outfit } from './outfit.js'

/** 收掉一整棵模型的幾何、骨架、材質與貼圖 */
export function discard(root) {
	root.traverse((o) => {
		if (!o.isMesh) return
		o.geometry.dispose()
		if (o.skeleton) o.skeleton.dispose()
		for (const m of [].concat(o.material)) {
			for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'emissiveMap'])
				if (m[k]) m[k].dispose()
			m.dispose()
		}
	})
}

/** gear：玩家裝備著的（Owned[]）。同一個欄位，裝備蓋過預設 */
export function wardrobeOf(hero, gear = []) {
	const out = new Map()
	for (const id of Object.values(HERO_RIGS[hero].defaults)) {
		const look = lookOf(id)
		out.set(look.slot, { look, path: [] })
	}
	for (const { def, path } of gear) {
		const look = GEAR_LOOKS[def]
		if (look?.heroes.includes(hero)) out.set(look.slot, { look, path: [...path] })
	}
	return out
}
const keyOf = ({ look, path }) => look.id + ':' + lookKey(path)

export class Dresser {
	/**
	 * @param {string} hero
	 * @param {{ load: (file: string) => Promise<{ scene: any } | null>, finish: (scene: any) => void }} kit
	 *   finish：上色；每一件載好後各跑一次
	 */
	constructor(hero, { load, finish }) {
		this.hero = hero
		this.load = load
		this.finish = finish
		this.outfit = null
		this.ticket = 0
		this.asked = null
	}
	/** 身體載好了 */
	mount(root) {
		this.outfit = new Outfit(rigOf(this.hero, root), {})
	}
	/** 先載好還沒穿在身上的。載不到的那一件就維持原樣 */
	async prepare(gear) {
		const want = wardrobeOf(this.hero, gear)
		this.asked = [...want.values()].map(keyOf).join()
		const ticket = ++this.ticket,
			fresh = [...want.values()].filter((w) => {
				const on = this.outfit?.slots.get(w.look.slot)
				return !on || keyOf(on) !== keyOf(w)
			})
		const pieces = await Promise.all(
			fresh.map(async (w) => ({
				...w,
				scenes: await Promise.all(
					w.look
						.parts(w.path)
						.map(async (part) => [part.file, (await this.load(part.file))?.scene]),
				),
			})),
		)
		return { ticket, want, pieces }
	}
	/** 穿上準備好的；過期的作廢，回傳有沒有換 */
	wear({ ticket, want, pieces }) {
		if (ticket !== this.ticket || !this.outfit) {
			for (const { scenes } of pieces) for (const [, s] of scenes) if (s) discard(s)
			return false
		}
		for (const slot of [...this.outfit.slots.keys()]) if (!want.has(slot)) this.strip(slot)
		for (const { look, path, scenes } of pieces) {
			if (scenes.some(([, s]) => !s)) continue
			for (const [, s] of scenes) this.finish(s)
			this.strip(look.slot)
			this.outfit.wearLoaded(look, path, Object.fromEntries(scenes))
		}
		return true
	}
	strip(slot) {
		const roots = this.outfit.slots.get(slot)?.items.map((it) => it.root) ?? []
		this.outfit.strip(slot)
		for (const r of roots) discard(r)
	}
	/** 裝備變了才動。before／after：真的要換的那一刻前後 */
	async sync(gear, { before, after }) {
		if (!this.outfit || [...wardrobeOf(this.hero, gear).values()].map(keyOf).join() === this.asked)
			return
		const ready = await this.prepare(gear)
		if (ready.ticket === this.ticket) before()
		if (this.wear(ready)) after()
	}
	/** 身體要整個換掉了：還在路上的也作廢 */
	retire() {
		this.ticket++
		this.outfit = null
	}
	fade(opacity) {
		this.outfit?.fade(opacity)
	}
	/** 骨頭算完之後呼叫：垂著的東西擺一下。dt 秒 */
	sway(dt) {
		this.outfit?.react({ type: 'sway', dt })
	}
	/** 手上的武器要用哪一種拿法；沒有寫就是這位英雄原本的 */
	handling() {
		return this.outfit?.slots.get('weapon')?.look.handling ?? null
	}
	weapon() {
		return this.outfit?.weapon() ?? null
	}
}
