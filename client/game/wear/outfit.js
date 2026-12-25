// 一位英雄身上正在穿的所有裝備：依欄位管理替換、卸除、淡出、事件轉送與面數統計。
import { createWearable } from './look.js'

export class Outfit {
	/**
	 * @param {import('./rig.js').Rig} rig
	 * @param {Record<string, import('./look.js').Look>} defaults
	 */
	constructor(rig, defaults = {}) {
		this.rig = rig
		this.defaults = { ...defaults }
		this.slots = new Map()
	}

	/** 非同步載入並穿上某一欄位的外觀 */
	async wear(look, path = [], loadScene) {
		const parts = look.parts(path)
		const loaded = await Promise.all(
			parts.map(async (part) => ({
				part,
				scene: await loadScene(part.file, part),
			})),
		)
		return this._equipItems(look, path, loaded)
	}

	/** 同步穿上已經載好的場景（供測試與試衣台切換使用） */
	wearLoaded(look, path = [], scenesByFile = {}) {
		const parts = look.parts(path)
		const loaded = parts.map((part) => {
			const scene = scenesByFile[part.file]
			if (!scene) throw new Error('缺少模型 ' + part.file)
			return { part, scene }
		})
		return this._equipItems(look, path, loaded)
	}

	_equipItems(look, path, loaded) {
		this.strip(look.slot)
		const items = loaded.map(({ part, scene }) => {
			const item = createWearable(part)
			item.don(this.rig, scene)
			return item
		})
		this.slots.set(look.slot, { look, path: [...path], items })
		return items
	}

	strip(slot) {
		const prev = this.slots.get(slot)
		if (!prev) return
		for (const item of prev.items) item.doff()
		this.slots.delete(slot)
	}

	clear() {
		for (const slot of [...this.slots.keys()]) this.strip(slot)
	}

	all() {
		const out = []
		for (const entry of this.slots.values()) out.push(...entry.items)
		return out
	}

	/** 取得第一個符合條件的 Held 穿戴；不傳 socket 就取武器欄 */
	held(socket) {
		if (socket) {
			for (const entry of this.slots.values()) {
				const hit = entry.items.find(
					(it) => it.socket === socket && typeof it.tipWorld === 'function',
				)
				if (hit) return hit
			}
			return null
		}
		return this.weapon()
	}

	weapon() {
		const entry = this.slots.get('weapon')
		if (!entry) return null
		return entry.items.find((it) => typeof it.tipWorld === 'function') || null
	}

	fade(opacity) {
		for (const item of this.all()) item.fade(opacity)
	}

	react(event) {
		for (const item of this.all()) item.react(event)
	}

	triangleCount() {
		let total = 0
		for (const item of this.all()) {
			for (const mesh of item.meshes()) {
				const g = mesh.geometry
				if (!g) continue
				total += g.index ? g.index.count / 3 : (g.attributes?.position?.count || 0) / 3
			}
		}
		return total
	}
}
