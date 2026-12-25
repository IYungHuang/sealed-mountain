// 頭頂上的東西：拱頂、拱廊、屋頂。鏡頭升到上空之前淡掉；會垮的準備兩套，跟著地形換。
// 新的一間＝一個子類別，寫模型、零件名與什麼算垮了。
import { fadeable } from '../world/world.js'
import { Piece } from './piece.js'

/** 收起來的那一套沉到地板下：看不看得見由鏡頭高度管，這裡只管在不在 */
const AWAY = -40

export class Overhead extends Piece {
	id = 'overhead'
	later = true
	/** 垮之前先晃多久（毫秒） */
	wait = 0
	constructor() {
		super()
		if (new.target === Overhead) throw new Error('Overhead 是抽象的')
	}
	/** 有哪些：[{ file, name, matter, when }]。matter：kit 裡的材質名；when：'always'、'whole' 或 'torn' */
	get parts() {
		throw new Error('Overhead.parts 要由子類別實作')
	}
	/** 照規則現在的地形，垮了沒 */
	torn(_kit) {
		return false
	}
	async build(kit) {
		this.left = 0
		this.pieces = []
		for (const { file, name, matter, when = 'always' } of this.parts) {
			const object = (await kit.fetch(file))?.scene.getObjectByName(name)
			if (!object) continue
			object.traverse((o) => {
				if (!o.isMesh) return
				o.material = kit[matter]
				// 主光在屋頂外面，投影的話整間都是黑的；光從哪裡漏進來由世界的 leaking 決定
				o.castShadow = false
				o.receiveShadow = true
			})
			kit.stageRig.add(object)
			kit.above?.push({ object, mats: fadeable(object) })
			this.pieces.push({ object, when, home: object.position.y })
		}
		this.now = this.torn(kit)
		this.show()
	}
	show() {
		for (const { object, when, home } of this.pieces) {
			const on = when === 'always' || (when === 'torn') === this.now
			object.position.y = on ? home : AWAY
		}
	}
	on(event) {
		if (event.type !== 'reshape' || !this.pieces) return
		const next = this.torn(event.kit)
		if (next === this.now) return
		this.now = next
		// 垮下去之前先晃一下；重打時馬上復原
		this.left = next ? this.wait : 0
		if (!this.left) this.show()
	}
	step(dv) {
		if (!this.left) return
		this.left = Math.max(0, this.left - dv)
		if (!this.left) this.show()
	}
}
