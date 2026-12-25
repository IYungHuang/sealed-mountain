// 道具演出抽象基底與模型池。核心不認得任何一種道具或英雄的名字。
import * as THREE from 'three/webgpu'
import { inkModel } from '../../gfx/ink.js'
import { smooth } from '../ease.js'

/** 單一道具的演出規則（抽象類別）：決定拿哪個模型、哪隻手、怎麼動、什麼時候生效與收起來 */
export class ItemAct {
	constructor(spec) {
		if (new.target === ItemAct) throw new Error('ItemAct 是抽象的')
		this.id = spec.id
		this.node = spec.node ?? spec.id
		// 由原本 ITEM_LOOKS 併入：只留一份資料表
		this.color = spec.color
		this.rise = spec.rise ?? 1.6
		this.sound = spec.sound ?? 'ui'
		/** 'free'：用空著那隻手；'both'：收起武器，雙手一起拿 */
		this.hand = spec.hand ?? 'free'
		/** 總演出時間（毫秒） */
		this.duration = spec.duration ?? 820
		/** 拿出來結束、主要動作結束、生效點（0～1） */
		this.drawEnd = spec.drawEnd ?? 0.22
		this.actEnd = spec.actEnd ?? 0.78
		this.effectAt = spec.effectAt ?? 0.52
		/** 手上道具的縮放與握持修正角度 */
		this.scale = spec.scale ?? 1.0
		this.gripTurn = spec.gripTurn ?? [0, 0, 0]
		this.gripOffset = spec.gripOffset ?? [0, 0, 0]
		/** 是否像原本 gust 那樣佔住角色的投擲鎖（其餘維持不拖慢節奏） */
		this.blocksTurn = spec.blocksTurn ?? false
		/** 遠程目標類型：'self' | 'mate' | 'foe'，供測試與姿勢推算使用 */
		this.targetMode = spec.targetMode ?? 'ally'
		/** 是否為雙手工具（需要收起原本的武器） */
		this.stowAll = this.hand === 'both'
	}

	/** 搭配哪一段既有動作骨架作為底層 */
	baseClip(_heroKind, _run) {
		return { clip: 'Ward', clipT: (k) => 0.1 + k * 0.42 }
	}

	/** 這一刻需要姿勢層把手帶到哪裡（回傳 null 代表只照動作檔） */
	poseAt(_run, _k, _rig) {
		return null
	}

	/** 擺放、旋轉、縮放與淡入淡出道具網格 */
	placeProp(_run, _k, _dt, _env) {}

	/** 跨過關鍵時間點或持續區間時的粒子／光效 */
	stepFx(_run, _k, _prevK, _dt, _env) {}

	/** 武器塗層進度（只有 CoatWeaponAct 會回傳 { element, progress, base, tip }） */
	wipeOf(_run, _k, _env) {
		return null
	}

	/** 對象是隊友時，暫時往隊友方向跨出幾公尺（不改動 home） */
	stepOffset(run, k, heroes) {
		if (run.foeId || run.toSeat === run.seat) return { x: 0, z: 0 }
		const from = heroes[run.seat]?.home
		const to = heroes[run.toSeat]?.home
		if (!from || !to) return { x: 0, z: 0 }
		const dx = to.x - from.x
		const dz = to.z - from.z
		const d = Math.hypot(dx, dz)
		if (d <= 0.95) return { x: 0, z: 0 }
		const reach = Math.min(d - 0.85, 2.4) * smooth(0.08, 0.32, k) * (1 - smooth(0.72, 1.0, k))
		return { x: (dx / d) * reach, z: (dz / d) * reach }
	}

	/** 預設的淡入淡出縮放曲線：拿出來長大、收起來縮回 */
	drawScale(k) {
		if (k <= 0 || k >= 1) return 0
		if (k < this.drawEnd) return Math.min(1, k / Math.max(0.05, this.drawEnd))
		if (k > this.actEnd) return Math.max(0, (1 - k) / Math.max(0.05, 1 - this.actEnd))
		return 1
	}

	/** 設定網格整體透明度（含 alphaHash 材質） */
	setOpacity(mesh, opacity) {
		if (!mesh) return
		mesh.visible = opacity > 0.01
		mesh.traverse((o) => {
			if (!o.isMesh) return
			for (const m of [].concat(o.material)) {
				if (m && 'opacity' in m) m.opacity = opacity
			}
		})
	}
}

/** 載入器快取：同一個 load 函式只抓一次 items.glb */
const KIT_CACHE = new WeakMap()

/** 載入並快取 items.glb 的 17 個道具節點，以物件池重用，換場時一併釋放 */
export class ItemKit {
	constructor(source = null) {
		this.source = source
		/** nodeName -> Array<{ mesh, busy }> */
		this.pools = new Map()
	}

	static forLoader(load) {
		if (!load) return new ItemKit(null)
		if (KIT_CACHE.has(load)) return KIT_CACHE.get(load)
		const kit = new ItemKit(null)
		kit.ready = Promise.resolve(load('items.glb')).then((res) => {
			if (res && res.scene) kit.load(res.scene)
			return kit
		})
		KIT_CACHE.set(load, kit)
		return kit
	}

	load(scene) {
		if (!scene) return
		this.source = scene
	}

	dress(node) {
		const g = node.clone(true)
		g.position.set(0, 0, 0)
		g.rotation.set(0, 0, 0)
		g.scale.setScalar(1)
		// 小東西離燈近，不壓一點會亮得像在發光
		inkModel(g, { brush: 9, rim: 0.8, metal: 0, bump: false, glow: 0, gain: 0.7 })
		g.traverse((o) => {
			if (!o.isMesh) return
			// 小型手持道具不切換 castShadow，避免執行中變動陰影狀態
			o.castShadow = false
			o.receiveShadow = false
			const mats = [].concat(o.material).map((m) => {
				const c = m.clone()
				c.alphaHash = true
				c.opacity = 1
				return c
			})
			o.material = Array.isArray(o.material) ? mats : mats[0]
		})
		return g
	}

	/** 取得一個可用的道具網格（優先從物件池取出）；若尚未載入或找不到節點則回傳 null */
	acquire(nodeName, parent) {
		if (!this.source) return null
		let pool = this.pools.get(nodeName)
		if (!pool) {
			pool = []
			this.pools.set(nodeName, pool)
		}
		let slot = pool.find((s) => !s.busy)
		if (!slot) {
			const src = this.source.getObjectByName(nodeName)
			if (!src) return null
			const mesh = this.dress(src)
			mesh.name = 'item_prop_' + nodeName
			slot = { mesh, busy: false }
			pool.push(slot)
		}
		slot.busy = true
		slot.mesh.visible = true
		slot.mesh.scale.setScalar(1)
		slot.mesh.rotation.set(0, 0, 0)
		if (parent && slot.mesh.parent !== parent) parent.add(slot.mesh)
		return slot.mesh
	}

	/** 歸還道具網格並隱藏 */
	release(mesh) {
		if (!mesh) return
		mesh.visible = false
		mesh.removeFromParent()
		for (const pool of this.pools.values()) {
			const slot = pool.find((s) => s.mesh === mesh)
			if (slot) {
				slot.busy = false
				return
			}
		}
	}

	/** 換場或離開房間時清除全部已建立的網格與材質 */
	dispose() {
		for (const pool of this.pools.values()) {
			for (const slot of pool) {
				slot.mesh.removeFromParent()
				slot.mesh.traverse((o) => {
					if (!o.isMesh) return
					for (const m of [].concat(o.material)) m?.dispose?.()
				})
				slot.busy = false
			}
		}
		this.pools.clear()
	}
}
