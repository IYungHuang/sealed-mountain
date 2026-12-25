// 我方留在場上的假人。規則在 src/rules/decoys.ts：誰在哪裡、還剩多久、身上帶著什麼都問那邊。
// 一種假人一個 Figure：長什麼樣、怎麼出現、怎麼散掉。新的一種＝新的子類別，加進 FIGURES。
import * as THREE from 'three/webgpu'
import { luminance, vec3, vec4 } from 'three/tsl'
import { clone } from 'three/examples/jsm/utils/SkeletonUtils.js'
import { STATUSES } from '../../src/rules/status.ts'
import { CoatLayer } from './coats.js'

/** 沾著這種元素時，身上是哪一種狀態的樣子 */
const coatOf = (element) => Object.keys(STATUSES).find((id) => STATUSES[id].coat === element)

export class Figure {
	/** 多快現身、多快散掉（毫秒） */
	rise = 420
	fall = 320
	/** 最濃的時候多實 */
	body = 0.95
	constructor(state, fx) {
		this.state = state
		this.fx = fx
		this.group = new THREE.Group()
		this.mats = []
		this.shown = 0
		this.leaving = false
		this.coats = new CoatLayer(fx)
	}
	/** from：留下他的那個人此刻的模型 */
	pose(_from) {
		throw new Error('Figure.pose 要由子類別實作')
	}
	/** 剛現身、剛散掉的那一下 */
	appear() {}
	vanish() {}
	/** 回傳還在不在 */
	step(dt) {
		this.shown = Math.max(
			0,
			Math.min(1, this.shown + (this.leaving ? -dt / this.fall : dt / this.rise)),
		)
		for (const m of this.mats) m.opacity = this.shown * this.body
		const { carry } = this.state
		if (carry && !this.leaving) {
			const { x, z } = this.group.position
			this.coats.step(dt, [{ id: coatOf(carry), grip: 1 }], { x, y: 1.1, z, w: 0.6, h: 1.2 })
		}
		return this.shown > 0 || !this.leaving
	}
	dispose() {
		this.group.removeFromParent()
		// 幾何與貼圖是本人的，只收自己複製的材質
		for (const m of this.mats) m.dispose()
	}
}

/** 只留明暗，顏色全換成灰 */
const ashen = (node) =>
	vec4(vec3(0.3, 0.285, 0.34).mul(luminance(node.rgb).mul(2.2).add(0.42)), node.a)

/** 影灰：定在留下那一刻的姿勢，灰灰的，沒有影子；現身時從地上的灰裡升起來 */
export class AshFigure extends Figure {
	inner = null
	lead = 0
	pose(from) {
		const body = clone(from)
		body.traverse((o) => {
			o.castShadow = false
			if (!o.isMesh) return
			const own = [].concat(o.material).map((m) => {
				const c = m.clone()
				if (c.colorNode) c.colorNode = ashen(c.colorNode)
				c.alphaHash = true
				c.opacity = 0
				this.mats.push(c)
				return c
			})
			o.material = Array.isArray(o.material) ? own : own[0]
		})
		this.inner = body
		this.group.add(body)
	}
	step(dt) {
		if (!this.leaving && this.lead > 0) {
			this.lead = Math.max(0, this.lead - dt)
			if (this.inner) {
				this.inner.position.y = -0.42
				this.inner.scale.y = 0.38
			}
			for (const m of this.mats) m.opacity = 0
			return true
		}
		const alive = super.step(dt)
		if (this.inner) {
			const e = this.leaving ? this.shown : 1 - Math.pow(1 - this.shown, 2)
			this.inner.position.y = -0.42 * (1 - e)
			this.inner.scale.y = 0.38 + 0.62 * e
		}
		return alive
	}
	puff(count, vy) {
		const { x, z } = this.group.position
		for (let i = 0; i < count; i++)
			this.fx.smoke({
				x: x + (Math.random() - 0.5) * 0.8,
				y: 0.5 + Math.random() * 1.6,
				z: z + (Math.random() - 0.5) * 0.6,
				size: 0.7 + Math.random() * 0.5,
				color: 0x6f6a78,
				vy: vy * (0.6 + Math.random() * 0.8),
				life: 900,
			})
		this.fx.sparks({
			x,
			y: 1.1,
			z,
			count: count * 3,
			speed: 0.8,
			dy: vy,
			color: 0xb9b2c6,
			life: 0.9,
			size: 0.026,
			spread: 0.6,
		})
	}
	appear() {
		// 先等影灰袋子倒出一層灰，再從灰中升起
		this.lead = 200
		this.puff(9, 0.9)
	}
	vanish() {
		this.puff(16, -0.3)
	}
}
export const FIGURES = { likeness: AshFigure }

/** 場上全部的假人。照狀態增減，畫面自己淡入淡出 */
export class Troupe {
	/** bodyOf(uid)：那個人的 { group, body }，還沒載完就是空的 */
	constructor({ parent, fx, bodyOf, lift = () => 0 }) {
		Object.assign(this, { parent, fx, bodyOf, lift })
		this.figures = new Map()
	}
	sync(list = [], instant = false) {
		const ids = new Set(list.map((d) => d.id + d.by))
		for (const [key, f] of this.figures) {
			if (ids.has(key) || f.leaving) continue
			f.leaving = true
			if (instant) f.shown = 0
			else f.vanish()
		}
		for (const d of list) {
			const key = d.id + d.by,
				had = this.figures.get(key)
			if (had && !had.leaving) {
				had.state = d
				continue
			}
			const who = this.bodyOf(d.by)
			if (!who?.body) continue
			had?.dispose()
			const f = new FIGURES[d.kind](d, this.fx)
			f.pose(who.body)
			f.group.position.set(d.x, 0.35 + this.lift(d.x, d.z), d.z)
			f.group.rotation.copy(who.group.rotation)
			f.group.scale.copy(who.group.scale)
			this.parent.add(f.group)
			this.figures.set(key, f)
			if (instant) f.shown = 1
			else f.appear()
		}
	}
	step(dt) {
		for (const [key, f] of this.figures) {
			if (f.step(dt)) continue
			f.dispose()
			this.figures.delete(key)
		}
	}
}
