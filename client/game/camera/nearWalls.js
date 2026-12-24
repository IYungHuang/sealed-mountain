import { Relief } from '../relief.js'

/** 看全場時，擋在鏡頭與地面之間的岩壁淡出。沒擋到的留著，畫面才有框 */
export class NearWalls {
	/** 擋到幾個取樣點才算擋路；一兩個在邊角，留著比較好看 */
	static ENOUGH = 3
	/** rocks：場景的岩塊；ground：地面取樣點（世界座標） */
	constructor(THREE, root, rocks, ground) {
		this.ground = ground
		const box = new THREE.Box3()
		this.list = rocks.map(({ object, mats }) => {
			const { min, max } = box.setFromObject(object),
				top = new Relief(min.x, max.x, min.z, max.z)
			top.stamp(THREE, root, object)
			return { object, mats, top, min: { ...min }, max: { ...max }, seen: 1 }
		})
	}
	/** 從 eye 看 p，有沒有被這一塊擋住 */
	static blocks({ top, min, max }, eye, p) {
		const far = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z),
			n = Math.ceil(far / 0.5)
		for (let i = 0; i < n; i++) {
			const k = i / n,
				x = eye.x + (p.x - eye.x) * k,
				z = eye.z + (p.z - eye.z) * k
			if (x < min.x || x > max.x || z < min.z || z > max.z) continue
			if (top.at(x, z) > eye.y + (p.y - eye.y) * k) return true
		}
		return false
	}
	/** 從 eye 看出去，這一塊擋不擋路 */
	inWay(w, eye, hero) {
		const inside =
			eye.x > w.min.x &&
			eye.x < w.max.x &&
			eye.z > w.min.z &&
			eye.z < w.max.z &&
			w.top.at(eye.x, eye.z) + 0.6 > eye.y
		if (inside || NearWalls.blocks(w, eye, hero)) return true
		let n = 0
		for (const p of this.ground)
			if (NearWalls.blocks(w, eye, p) && ++n >= NearWalls.ENOUGH) return true
		return false
	}
	/** eyes：鏡頭現在在哪、正要去哪。hero：自己站哪，被擋到一點都不行。on：現在是看全場的鏡頭；cut：直接切過去，不慢慢變 */
	step(eyes, hero, on, cut, dt) {
		for (const w of this.list) {
			const to = on && eyes.some((eye) => this.inWay(w, eye, hero)) ? 0 : 1
			w.seen = cut ? to : w.seen + (to - w.seen) * (1 - Math.exp(-dt * 11))
			if (Math.abs(w.seen - to) < 0.02) w.seen = to
			for (const m of w.mats) m.opacity = w.seen
		}
	}
}
