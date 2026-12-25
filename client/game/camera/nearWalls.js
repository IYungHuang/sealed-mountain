import { Relief } from '../relief.js'

/** 看全場時，擋在鏡頭與地面之間的岩壁淡出。沒擋到的留著，畫面才有框 */
export class NearWalls {
	/** 擋到幾個取樣點才算擋路；一兩個在邊角，留著比較好看 */
	static ENOUGH = 3
	/** rocks：場景的岩塊；people 的只在擋到人時才讓開；solid：真正擋得住視線的那一部分，沒寫就是整個。ground：地面取樣點（世界座標） */
	constructor(THREE, root, rocks, ground) {
		this.ground = ground
		const box = new THREE.Box3()
		this.list = rocks.map(({ object, mats, people = false, solid = object }) => {
			const { min, max } = box.setFromObject(solid),
				top = new Relief(min.x, max.x, min.z, max.z)
			top.stamp(THREE, root, solid)
			return { object, mats, people, top, min: { ...min }, max: { ...max }, seen: 1 }
		})
	}
	/** 從 eye 到 p 的線有哪一段（0～1）在這一塊的範圍裡；沒經過是 null */
	static span({ min, max }, eye, p) {
		let from = 0,
			to = 1
		for (const k of ['x', 'z']) {
			const d = p[k] - eye[k]
			if (Math.abs(d) < 1e-6) {
				if (eye[k] < min[k] || eye[k] > max[k]) return null
				continue
			}
			const a = (min[k] - eye[k]) / d,
				b = (max[k] - eye[k]) / d
			from = Math.max(from, Math.min(a, b))
			to = Math.min(to, Math.max(a, b))
		}
		return from < to ? [from, to] : null
	}
	/** 從 eye 看 p，有沒有被這一塊擋住。只看經過它的那一段，再薄的牆也不會漏掉 */
	static blocks(w, eye, p) {
		const span = NearWalls.span(w, eye, p)
		if (!span) return false
		const [from, to] = span,
			far = Math.hypot(p.x - eye.x, p.y - eye.y, p.z - eye.z) * (to - from),
			n = Math.max(3, Math.ceil(far / 0.5))
		for (let i = 0; i <= n; i++) {
			const k = from + ((to - from) * i) / n
			if (
				w.top.at(eye.x + (p.x - eye.x) * k, eye.z + (p.z - eye.z) * k) >
				eye.y + (p.y - eye.y) * k
			)
				return true
		}
		return false
	}
	/** 從 eye 看出去，這一塊擋不擋路 */
	inWay(w, eye, hero, foes = []) {
		const inside =
			eye.x > w.min.x &&
			eye.x < w.max.x &&
			eye.z > w.min.z &&
			eye.z < w.max.z &&
			w.top.at(eye.x, eye.z) + 0.6 > eye.y
		if (inside || NearWalls.blocks(w, eye, hero)) return true
		if (w.people) return foes.some((p) => NearWalls.blocks(w, eye, p))
		let n = 0
		for (const p of this.ground)
			if (NearWalls.blocks(w, eye, p) && ++n >= NearWalls.ENOUGH) return true
		return false
	}
	/** eyes：鏡頭現在在哪、正要去哪。hero：自己站哪，被擋到一點都不行。on：現在是看全場的鏡頭；cut：直接切過去，不慢慢變。focus：特寫中拍的是誰、從哪拍，只有屋子照它；屋子讓開之後就不再回來，免得一個鏡頭裡忽有忽無 */
	step(eyes, hero, on, cut, dt, foes, focus = null) {
		for (const w of this.list) {
			// 場中的屋子在特寫裡也會擋到人，隨時都要看
			const at = (w.people && focus) || { eyes, hero }
			let to = (on || w.people) && at.eyes.some((eye) => this.inWay(w, eye, at.hero, foes)) ? 0 : 1
			w.gone = !!focus && w.people && !cut && (w.gone || !to)
			if (w.gone) to = 0
			w.seen = cut ? to : w.seen + (to - w.seen) * (1 - Math.exp(-dt * 11))
			if (Math.abs(w.seen - to) < 0.02) w.seen = to
			for (const m of w.mats) m.opacity = w.seen
		}
	}
}
