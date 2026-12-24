// 第 5 層山門大廳的布景：砌好的地面與哨台，東側柱廊塌下來的石堆。模型在 tools/world/build_hall.py 做，座標就是場上的位置
import { DeckSkin, Piece } from './piece.js'

/** 大廳的一份模型，裡面每個節點是一件 */
const HALL = 'hall.glb'
const FLOORS = ['nave', 'west', 'east', 'postL', 'postR', 'endL', 'endR']

/** 從模型裡拿一件出來，換上會吃地面元素的石頭 */
function lay(kit, res, name) {
	const m = res.scene.getObjectByName(name)
	if (!m) return null
	m.material = kit.stone
	m.castShadow = m.receiveShadow = true
	kit.stageRig.add(m)
	return m
}

/** 石板地與兩座哨台 */
export class HallFloor extends DeckSkin {
	id = 'hallfloor'
	later = true
	build(kit) {
		return kit.fetch(HALL).then((res) => {
			if (!res) return
			for (const name of FLOORS) {
				const m = lay(kit, res, name)
				if (m && name.startsWith('post')) kit.relief.stamp(kit.THREE, kit.stageRig, m)
			}
		})
	}
}

/** 東側柱廊：完好時是空的走道，換成 fallen 之後被石堆壓住 */
export class FallenAisle extends Piece {
	id = 'fallen'
	later = true
	/** 從多高的地方砸下來、砸多久（毫秒） */
	drop = 3.4
	fall = 460
	build(kit) {
		return kit.fetch(HALL).then((res) => {
			this.heap = res && lay(kit, res, 'fallen')
			if (!this.heap) return
			// 高度圖只會越蓋越高；記住塌之前的樣子，重打時才回得去
			this.before = kit.relief.top.slice()
			this.heap.visible = false
			this.home = this.heap.position.y
			this.settle(kit)
			this.left = 0
		})
	}
	/** 走道還在不在，看規則現在能走的地 */
	static open(kit) {
		return kit.def.floor.some((r) => r.x0 > 4 && r.z0 < 0)
	}
	settle(kit) {
		const down = !FallenAisle.open(kit)
		if (!this.heap || this.heap.visible === down) return
		this.heap.visible = down
		this.left = down ? this.fall : 0
		kit.relief.top.set(this.before)
		if (down) kit.relief.stamp(kit.THREE, kit.stageRig, this.heap)
	}
	on(event) {
		if (event.type === 'reshape') this.settle(event.kit)
	}
	step(dv) {
		if (!this.heap || !this.left) return
		this.left = Math.max(0, this.left - dv)
		const k = this.left / this.fall
		this.heap.position.y = this.home + this.drop * k * (2 - k) * (k > 0 ? 1 : 0)
	}
}
