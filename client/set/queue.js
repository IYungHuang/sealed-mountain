// 封牆前面的矮廳：跟走路時是同一間，同一份模型（tools/world/build_dimming.py），只是搬到戰場的原點。
import { QUEUE_AT, QUEUE_HALL } from '../../src/rules/arenas/queue.ts'
import { inkModel } from '../gfx/ink.js'
import { HungLamps } from './hungLamps.js'
import { DeckSkin, Piece } from './piece.js'
import { HALL_GOODS } from './queueGoods.js'

const MODEL = 'dimming.glb'
/** 戰場的地面高度 */
const TOP = 0.35
/** 從走路的座標搬到戰場 */
export const toStage = (m) => {
	m.position.x -= QUEUE_AT.x
	m.position.y += TOP - QUEUE_AT.y
	m.position.z -= QUEUE_AT.z
	return m
}
const lay = (kit, res, name, material, shade = true) => {
	const m = res.scene.getObjectByName(name)
	if (!m) throw new Error(`${MODEL} 裡沒有「${name}」`)
	m.material = material
	m.castShadow = shade
	m.receiveShadow = true
	kit.stageRig.add(toStage(m))
}

export class QueueFloor extends DeckSkin {
	id = 'queuefloor'
	later = true
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			for (const room of ['hall', 'gap', 'drift']) lay(kit, res, 'floor_' + room, kit.stone, false)
		})
	}
}
export class QueueTimber extends Piece {
	id = 'queuetimber'
	later = true
	build(kit) {
		return kit.fetch(MODEL).then((res) => res && lay(kit, res, 'wood_hall', kit.plank))
	}
}

const DRESSED = new WeakSet()
const mess = (kit) =>
	kit.fetch('mess.glb').then((res) => {
		if (res && !DRESSED.has(res)) {
			DRESSED.add(res)
			inkModel(res.scene, { flat: 0.4, sat: 0.7, gain: 1.5, brush: 7, rim: 0.9 })
		}
		return res
	})
const copy = (res, name, x, y, z, turn, size) => {
	const m = res.scene.getObjectByName(name).clone()
	m.position.set(x, y, z)
	m.rotation.set(0, turn, 0)
	m.scale.set(...size)
	m.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))
	return m
}
/** 行李與碗：沿著牆，不擋路 */
export class QueueGoods extends Piece {
	id = 'queuegoods'
	later = true
	build(kit) {
		return mess(kit).then((res) => {
			if (!res) return
			for (const [name, x, y, z, turn, size] of HALL_GOODS)
				kit.stageRig.add(copy(res, name, x, y + TOP, z, turn, size))
		})
	}
}
/** 掛在矮樁上的兩盞，位置與 build_dimming.py 的樁一致 */
export class QueueLamps extends HungLamps {
	id = 'queuelamps'
	layouts = [QUEUE_HALL]
	hooks = [
		{ x: 4.54, z: 4.4 },
		{ x: -3.34, z: -4.8 },
	]
	hang = 2.06
	lantern(kit) {
		return mess(kit).then(
			(res) => res && (({ x, z }) => copy(res, 'lamp', x, this.hang - 0.13, z, x, [1, 1, 1])),
		)
	}
}
