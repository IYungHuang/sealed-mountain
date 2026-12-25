// 第 5 層山門大廳的布景：砌好的地面與哨台、拱頂與走道屋頂、門下等人的行李、東側柱廊塌下來的石堆。模型在 tools/world/build_hall.py 做，座標就是場上的位置
import { openBreach } from '../world/hall.js'
import { copy, mess } from './goods.js'
import { VIGIL_GOODS } from './hallGoods.js'
import { Overhead } from './overhead.js'
import { DeckSkin, Piece } from './piece.js'

/** 大廳的一份模型，裡面每個節點是一件 */
const HALL = 'hall.glb'
const WOOD = 'hall_wood.glb'
/** 地面在舞台裡的高度 */
const FLOOR = 0.35
const FLOORS = ['nave', 'west', 'east', 'postL', 'postR', 'endL', 'endR']

/** 從模型裡拿一件出來，換上會吃地面元素的石頭 */
function lay(kit, res, name, material = kit.stone) {
	const m = res.scene.getObjectByName(name)
	if (!m) return null
	m.material = material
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
	/** 先晃一下才垮：柱子先斷，鏡頭也剛好看過來（毫秒） */
	wait = 420
	build(kit) {
		return kit.fetch(HALL).then((res) => {
			this.heap = res && lay(kit, res, 'fallen', kit.masonry)
			if (!this.heap) return
			// 高度圖只會越蓋越高；記住塌之前的樣子，重打時才回得去
			this.before = kit.relief.top.slice()
			this.heap.visible = false
			this.down = false
			this.home = this.heap.position.y
			this.settle(kit)
			this.left = 0
			this.fx = kit.fx
		})
	}
	/** 走道還在不在，看規則現在能走的地 */
	static open(kit) {
		return kit.def.floor.some((r) => r.x0 > 4 && r.z0 < 0)
	}
	settle(kit) {
		const down = !FallenAisle.open(kit)
		if (!this.heap || this.down === down) return
		this.down = down
		this.heap.visible = down
		this.left = down ? this.fall + this.wait : 0
		kit.relief.top.set(this.before)
		if (down) kit.relief.stamp(kit.THREE, kit.stageRig, this.heap)
	}
	on(event) {
		if (event.type === 'reshape') this.settle(event.kit)
	}
	step(dv) {
		if (!this.heap || !this.left) return
		this.left = Math.max(0, this.left - dv)
		const k = Math.min(1, this.left / this.fall)
		// 還沒垮之前石堆藏在樑的高度以上
		this.heap.visible = this.left < this.fall
		this.heap.position.y = this.home + this.drop * k * (2 - k)
		if (!this.left) this.land()
	}
	/** 落地：一整排塵土與悶響 */
	land() {
		const { fx } = this
		if (!fx) return
		for (let z = -4; z <= 2.6; z += 1.3) {
			fx.smoke({ x: 5.4, y: 0.8, z, size: 2.6, color: 0x7c858f, vy: 0.7, life: 1700 })
			fx.smoke({ x: 6.8, y: 2, z: z + 0.5, size: 2.2, color: 0x68717a, vy: 0.5, life: 1500 })
		}
		fx.sound('collapse')
		fx.onRubble(true, null)
	}
}

/** 柱廊的拱、拱頂與走道的木屋頂；東邊那一半跟著柱廊一起垮，破口照進來一道天光 */
export class HallRoof extends Overhead {
	id = 'hallroof'
	wait = 420
	get parts() {
		const stone = (name, when) => ({ file: HALL, name, matter: 'masonry', when }),
			wood = (name, when) => ({ file: WOOD, name, matter: 'plank', when })
		return [
			...['arcL', 'pierL', 'pierR', 'vaultL'].map((n) => stone(n)),
			stone('arcR', 'whole'),
			stone('vaultR', 'whole'),
			stone('arcTorn', 'torn'),
			stone('vaultTorn', 'torn'),
			wood('roofL'),
			wood('roofR', 'whole'),
			wood('roofTorn', 'torn'),
		]
	}
	torn(kit) {
		return !FallenAisle.open(kit)
	}
	show() {
		super.show()
		this.day = this.now ? 0 : null
		openBreach(0)
	}
	step(dv) {
		super.step(dv)
		if (this.day === null || this.day >= 1) return
		// 塵土先揚起來，光才透得進來
		this.day = Math.min(1, this.day + dv / 1600)
		openBreach(this.day * this.day * (3 - 2 * this.day))
	}
}

/** 門底下：等開門的人留下的東西。撞過門的坑木斷了頭，人就在旁邊坐著等 */
export class GateVigil extends Piece {
	id = 'vigil'
	later = true
	build(kit) {
		return Promise.all([kit.fetch(WOOD), mess(kit)]).then(([wood, goods]) => {
			for (const name of ['ram', 'bench']) {
				const m = wood && lay(kit, wood, name, kit.plank)
				if (m) m.position.y += FLOOR
			}
			for (const [name, x, y, z, turn, size] of goods ? VIGIL_GOODS : [])
				kit.stageRig.add(copy(goods, name, x, FLOOR + y, z, turn, size))
		})
	}
}
