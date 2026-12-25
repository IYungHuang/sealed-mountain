// 一件裝備在每個演化階段的外觀資料與穿戴工廠。只是資料，不寫行為。
import { Garment } from './garment.js'
import { Held } from './held.js'
import { Hung } from './hung.js'

export const WEARABLE_KINDS = {
	held: Held,
	garment: Garment,
	hung: Hung,
}

/** 擴充新的穿戴類別時呼叫，不必改核心 */
export function registerWearableKind(kind, Ctor) {
	WEARABLE_KINDS[kind] = Ctor
}

export function createWearable(part) {
	const Ctor = WEARABLE_KINDS[part.kind]
	if (!Ctor) throw new Error('不認得的穿戴種類 ' + part.kind)
	return new Ctor(part)
}

export function lookKey(path = []) {
	return path.length ? path.join('/') : ''
}

export class Look {
	/**
	 * @param {{ id: string, name?: string, slot: string, heroes?: string[], handling?: string, stages: Record<string, { name?: string, parts: object[] }> }} spec
	 */
	constructor(spec) {
		this.id = spec.id
		this.name = spec.name || spec.id
		this.slot = spec.slot
		this.heroes = [...(spec.heroes || [])]
		/** 用哪一種拿法，見 pose/handling.ts；沒寫就是英雄原本的 */
		this.handling = spec.handling || null
		this.stages = spec.stages
	}

	/** path：演化選過的路；空陣列代表原樣 */
	stage(path = []) {
		const exact = lookKey(path)
		const hit = this.stages[exact] ?? (path.length ? this.stages[path[path.length - 1]] : undefined)
		if (!hit) throw new Error(this.id + ' 沒有這一階的外觀 ' + exact)
		return hit
	}

	parts(path = []) {
		return this.stage(path).parts
	}

	stageIds() {
		return Object.keys(this.stages)
	}
}
