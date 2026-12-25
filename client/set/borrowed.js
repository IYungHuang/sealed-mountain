// 跟走路時是同一間：同一份模型，搬到戰場的原點。新的一間＝一份位置，零件照名字拿。
import { DeckSkin, Piece } from './piece.js'

/** 戰場的地面高度 */
export const TOP = 0.35

export class Room {
	/** model：走路那一段的模型；at：這一間在那裡的中心 */
	constructor(model, at) {
		Object.assign(this, { model, at })
	}
	/** 從走路的座標搬到戰場 */
	toStage(m) {
		m.position.x -= this.at.x
		m.position.y += TOP - this.at.y
		m.position.z -= this.at.z
		return m
	}
	/** 反過來：戰場的零件搬到走路的座標 */
	toWalk(m) {
		m.position.x += this.at.x
		m.position.y += this.at.y - TOP
		m.position.z += this.at.z
		return m
	}
	part(res, name) {
		const m = res.scene.getObjectByName(name)
		if (!m) throw new Error(`${this.model} 裡沒有「${name}」`)
		return m
	}
	lay(kit, res, name, material, shade = true) {
		const m = this.part(res, name)
		m.material = material
		m.castShadow = shade
		m.receiveShadow = true
		kit.stageRig.add(this.toStage(m))
		return m
	}
}
/** 借來的地面 */
export class RoomFloor extends DeckSkin {
	/** @type {Room} */
	room
	/** 哪幾段的地看得到 */
	floors = []
	later = true
	material(kit) {
		return kit.stone
	}
	build(kit) {
		return kit.fetch(this.room.model).then((res) => {
			if (res)
				for (const id of this.floors)
					this.room.lay(kit, res, 'floor_' + id, this.material(kit), false)
		})
	}
}
/** 借來的其他零件：[名字, 材料] */
export class RoomParts extends Piece {
	/** @type {Room} */
	room
	parts = []
	later = true
	build(kit) {
		return kit.fetch(this.room.model).then((res) => {
			if (res) for (const [name, stuff] of this.parts) this.room.lay(kit, res, name, kit[stuff])
		})
	}
}
