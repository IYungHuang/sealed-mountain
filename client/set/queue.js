// 封牆前面的矮廳：跟走路時是同一間，同一份模型（tools/world/build_dimming.py），只是搬到戰場的原點。
import { QUEUE_AT, QUEUE_HALL } from '../../src/rules/arenas/queue.ts'
import { Room, RoomFloor, RoomParts, TOP } from './borrowed.js'
import { mess, copy } from './goods.js'
import { HungLamps } from './hungLamps.js'
import { Piece } from './piece.js'
import { HALL_GOODS } from './queueGoods.js'

export const QUEUE_ROOM = new Room('dimming.glb', QUEUE_AT)

export class QueueFloor extends RoomFloor {
	id = 'queuefloor'
	room = QUEUE_ROOM
	floors = ['hall', 'gap', 'drift']
}
export class QueueTimber extends RoomParts {
	id = 'queuetimber'
	room = QUEUE_ROOM
	parts = [['wood_hall', 'plank']]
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
