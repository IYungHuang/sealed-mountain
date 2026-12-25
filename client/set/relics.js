// 多節點裝飾擺設組件基底：載入一份多節點 .glb、套一次風格化材質，依資料清單擺放並隨地形階段自動顯隱。
// 新增其他關卡的裝飾擺設＝繼承 RelicPiece（或直接給資料）並在 PIECES 登記，不改核心。
import { inkModel } from '../gfx/ink.js'
import { overhead } from '../gfx/matter/shy.js'
import { Piece } from './piece.js'

/** 場地離世界原點多高 */
const BASE = 0.45

const DRESSED = new WeakSet()

export class RelicPiece extends Piece {
	later = true
	model = ''
	ink = { flat: 0.35, sat: 0.65, gain: 1.5, brush: 7, rim: 1.0 }
	/** { node, x, y, z, yaw, scale, scope, hung }；hung：嵌在高處岩壁或頂板上的 */
	placements = []

	constructor(opts = {}) {
		super()
		Object.assign(this, opts)
		this.placed = []
	}

	visibleIn(_kit, _scope) {
		return true
	}

	dress(res) {
		if (DRESSED.has(res)) return
		DRESSED.add(res)
		inkModel(res.scene, this.ink)
	}

	build(kit) {
		this.placed = []
		return kit.fetch(this.model).then((res) => {
			if (!res?.scene) return
			this.dress(res)
			for (const item of this.placements) {
				const proto = res.scene.getObjectByName(item.node)
				if (!proto) throw new Error(`${this.model} 裡沒有「${item.node}」`)
				const m = proto.clone()
				m.name = item.name || `${item.node}_${this.placed.length}`
				m.position.set(item.x, item.y, item.z)
				m.rotation.set(item.pitch || 0, item.yaw || 0, item.roll || 0, 'YXZ')
				const s = item.scale ?? 1
				if (Array.isArray(s)) m.scale.set(...s)
				else m.scale.setScalar(s)
				m.traverse((o) => {
					if (!o.isMesh) return
					o.castShadow = o.receiveShadow = !item.hung
					// 俯視時不畫高處掛著的東西，見 shy.js
					if (item.hung) o.material = overhead(o.material, item.y + BASE)
				})
				kit.stageRig.add(m)
				this.placed.push({ mesh: m, scope: item.scope || 'core' })
			}
			this.settle(kit)
		})
	}

	settle(kit) {
		for (const { mesh, scope } of this.placed) {
			mesh.visible = this.visibleIn(kit, scope)
		}
	}

	on(event) {
		if (event.type === 'reshape') this.settle(event.kit)
	}
}
