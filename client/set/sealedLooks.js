// 砌死坑道裡會被規則立起、推倒的東西：撐木與新砌的矮牆。站哪、倒了沒由規則決定，這裡只管樣子。
import { Group } from 'three/webgpu'
import { PropLook } from '../game/propLooks.js'
import { ashlarOf, craftOf } from './sealed.js'

/** 檔案裡的東西是連地板的高度一起做的；道具自己會站到地上，要扣掉 */
const BAKED = 0.29

/** 跟布景同一個檔案，只拿其中一件；換上材質，大小照原樣 */
function pick(scene, name, material) {
	const m = scene.getObjectByName(name)
	if (!m) throw new Error(`sealed.glb 裡沒有「${name}」`)
	const one = m.clone()
	one.material = material
	one.castShadow = one.receiveShadow = true
	one.position.y -= BAKED
	const g = new Group()
	g.add(one)
	return g
}
class SealedLook extends PropLook {
	file = 'sealed.glb'
	drops = false
}
/** 撐著頂板的坑木 */
export class BraceLook extends SealedLook {
	dust = 0x8d8578
	sound = 'splinter'
	/** 橫木朝坑道中央：規則由左至右交錯著排 */
	turn(i) {
		return i % 2 ? 0 : Math.PI
	}
	dress(scene, tools) {
		return pick(scene, 'brace', craftOf(tools.matters))
	}
	ruin(scene, tools) {
		return pick(scene, 'brace_fallen', craftOf(tools.matters))
	}
}
/** 議會的石工砌的矮牆：一層一層從地上升起來，不是憑空變大 */
export class CourseLook extends SealedLook {
	dust = 0xa9a294
	grows = 620
	layers = 3
	turn() {
		return 0
	}
	dress(scene, tools) {
		return pick(scene, 'course', ashlarOf(tools.matters))
	}
	ruin(scene, tools) {
		return pick(scene, 'course_fallen', ashlarOf(tools.matters))
	}
	grow(group, q, y, tall) {
		// 每頂上來一層就頓一下
		const at = Math.min(q, 1) * this.layers,
			n = Math.floor(at)
		group.position.y = y - tall * (1 - (n + Math.min(1, (at - n) * 1.7)) / this.layers)
	}
}
