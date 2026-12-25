// 伸手拿得到的東西：擺在哪、現在搆得到哪一樣、畫面上的提示（一個按鍵與一張圖，沒有說明）。
import * as THREE from 'three/webgpu'
import { Find, Rest } from '../../src/rules/walk/index.ts'
import { picOf } from '../game/gearPick.js'

/** 坐在哪一種地方 → 提示的圖 */
const SEATS = { stool: '/ui/gear_windingKey.png', campfire: '/ui/seat_campfire.png' }
const itemPic = (id) => `/ui/item_${id}.png`
/** 這一樣東西的圖 */
export const picsOf = ({ gear, items = {} }) => [
	...(gear ? [picOf(gear)] : []),
	...Object.keys(items).map(itemPic),
]

export class Finds {
	/** found：已經撿過的 id；props：{ 觸發的 id: Object3D } */
	constructor({ area, el, camera, press }) {
		Object.assign(this, { area, el, camera })
		this.props = {}
		this.taken = new Set()
		this.near = null
		el.addEventListener('click', press)
		this.v = new THREE.Vector3()
	}
	sync(found) {
		const { id: area, def } = this.area
		for (const t of def.triggers) {
			if (!(t instanceof Find) || !found.includes(`${area}/${t.id}`)) continue
			this.taken.add(t.id)
			if (this.props[t.id]) this.props[t.id].visible = false
		}
	}
	/** 搆得到、還沒拿、而且離得最近的那一樣 */
	pick(at) {
		let best = null,
			far = Infinity
		for (const t of this.area.def.triggers) {
			if (t.by !== 'touch' || this.taken.has(t.id) || !t.reaches(at)) continue
			const d = Math.hypot(t.at.x - at.x, t.at.z - at.z)
			if (d < far) [best, far] = [t, d]
		}
		return best
	}
	step(at, open) {
		this.near = open ? this.pick(at) : null
		const { el, near, camera, v } = this
		el.classList.toggle('on', !!near)
		if (!near) return
		if (this.shown !== near.id) {
			this.shown = near.id
			el.innerHTML =
				'<kbd>E</kbd>' +
				(near instanceof Rest
					? `<img src="${SEATS[near.seat]}" alt="">`
					: picsOf(near.what)
							.map((p) => `<img src="${p}" alt="">`)
							.join(''))
		}
		const prop = this.props[near.id]
		if (prop) prop.getWorldPosition(v)
		else v.set(near.at.x, this.area.height(near.at) + 0.5, near.at.z)
		v.y += 0.32
		v.project(camera)
		el.style.left = `${((v.x + 1) / 2) * 100}%`
		el.style.top = `${((1 - v.y) / 2) * 100}%`
	}
}
