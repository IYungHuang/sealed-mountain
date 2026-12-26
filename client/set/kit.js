import { fadeable } from '../world/world.js'
import { groundAt } from '../../src/rules/heights.js'
import { heartOf } from '../../src/rules/outline.js'

/** 這塊能走的地多高。疊在上面的自己記得，其餘問底下那層 */
export const topOf = (kit, r) => r.y ?? groundAt(kit.def, heartOf(r))

/** 載入、換材質、合併、快取。零件都從這裡拿模型 */
export class SetKit {
	constructor(env) {
		Object.assign(this, env)
		this.cache = new Map()
	}
	fetch(name) {
		if (!this.cache.has(name)) this.cache.set(name, this.load(name))
		return this.cache.get(name)
	}
	/** 告訴場上每一件零件發生了什麼，見 Piece.on */
	tell(event) {
		for (const piece of this.pieces ?? []) piece.on(event)
	}
}

/** 登記一個會整組淡出的東西，佔地是 at；之後靠著它放的都跟它一起淡出 */
export function host(kit, at) {
	const it = { at, object: new kit.THREE.Group(), mats: [], people: true }
	;(kit.hosts ??= []).push(it)
	return it
}
/** 放一件靠在 spot 旁邊的東西：那裡有主人就歸主人，沒有就直接放在場上 */
export function lean(kit, object, spot) {
	const it = kit.hosts?.find(
		({ at }) =>
			spot.x > at.x0 - 0.05 &&
			spot.x < at.x1 + 0.05 &&
			spot.z > at.z0 - 0.05 &&
			spot.z < at.z1 + 0.05,
	)
	if (!it) return kit.stageRig.add(object)
	it.mats.push(...fadeable(object))
	it.object.add(object)
}
