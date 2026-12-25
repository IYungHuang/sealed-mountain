// 卸貨場：跟走路時是同一間（tools/world/build_haulway.py），只是搬到戰場的原點。
import { attribute } from 'three/tsl'
import { FREIGHT, FREIGHT_AT } from '../../src/rules/arenas/freight.ts'
import { flames } from '../world/world.js'
import { hotSeams } from '../gfx/matter/hot.js'
import { heatAt } from '../world/heat.js'
import { Room, RoomFloor, RoomParts, TOP } from './borrowed.js'
import { BRAZIER_TOP, FREIGHT_GOODS } from './freightGoods.js'
import { copy, mess } from './goods.js'
import { Piece } from './piece.js'

export const FREIGHT_ROOM = new Room('haulway.glb', FREIGHT_AT)

export class FreightFloor extends RoomFloor {
	id = 'freightfloor'
	room = FREIGHT_ROOM
	floors = ['hall', 'road', 'ramp']
	/** 越往裡石縫越燙 */
	material(kit) {
		this.hot ??= hotSeams(kit.stone.clone(), attribute('color'), heatAt(FREIGHT_AT.z))
		return this.hot
	}
}
export class FreightWorks extends RoomParts {
	id = 'freightworks'
	room = FREIGHT_ROOM
	parts = [
		['wood_hall', 'plank'],
		['track_hall', 'plank'],
		['track_road', 'plank'],
		['track_ramp', 'plank'],
		['iron_hall', 'plank'],
		['dock', 'masonry'],
	]
}
export class FreightGoods extends Piece {
	id = 'freightgoods'
	later = true
	build(kit) {
		return mess(kit).then((res) => {
			if (!res) return
			for (const [name, x, y, z, turn, size] of FREIGHT_GOODS)
				kit.stageRig.add(copy(res, name, x, y + TOP, z, turn, size))
		})
	}
}
/** 兩座火盆的火 */
export class FreightFire extends Piece {
	id = 'freightfire'
	build(kit) {
		kit.stageRig.add(flames(fireOf(FREIGHT.flames, { x: 0, y: TOP, z: 0 })))
	}
}
/** 火盆裡的火：三撮，中間高 */
export const fireOf = (list, at) =>
	list.flatMap(({ x, z }) =>
		[
			[-0.12, 0.05, 0.36, 0.6],
			[0.03, -0.05, 0.46, 0.9],
			[0.14, 0.08, 0.32, 0.55],
		].map(([dx, dz, w, h]) => ({
			x: at.x + x + dx,
			y: at.y + BRAZIER_TOP - 0.06,
			z: at.z + z + dz,
			w,
			h,
			gain: 0.75,
		})),
	)
