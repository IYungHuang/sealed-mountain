// 開槍：人不靠近，槍口一亮，火光沿著那一路竄到底。哪一路就是規則畫好的範圍；範圍壓著哪條弦，那條弦就跟著顫。
import { Reach } from './reach.js'

const FLASH = 0xffb45a
const TRAIL = 0xe07a2c
const SMOKE = 0x6f675c
/** 火光一公尺撒幾點 */
const FINE = 2.2

/** 從 at 沿著這一路打到多遠：[終點 x, 終點 z] */
export function endOf(shape, at) {
	if (shape.type === 'slab') {
		// 弦有兩頭：往離自己遠的那一頭打
		const alongX = shape.hx > shape.hz
		const far = (mid, half, from) => (from > mid ? mid - half : mid + half)
		return alongX
			? [far(shape.x, shape.hx, at.x), shape.z]
			: [shape.x, far(shape.z, shape.hz, at.z)]
	}
	if (shape.type === 'beam')
		return [at.x + Math.sin(shape.angle) * 9, at.z + Math.cos(shape.angle) * 9]
	return [shape.x ?? at.x, shape.z ?? at.z]
}
/** 這條弦在不在這一路上 */
export const along = (shape, { from, to }) =>
	shape.type === 'slab' &&
	Math.abs((from[0] + to[0]) / 2 - shape.x) < 1.2 + shape.hx * 0.2 &&
	Math.abs((from[2] + to[2]) / 2 - shape.z) < 1.2 + shape.hz * 0.2 &&
	Math.abs(to[0] - from[0]) > Math.abs(to[2] - from[2]) === shape.hx > shape.hz

export class Fired extends Reach {
	/** muzzle：槍口在哪根骨頭的哪裡 { bone, at } */
	constructor(actor, { muzzle }) {
		super(actor)
		this.muzzle = muzzle
		this.shot = -1
	}
	dress(model) {
		this.bone = model.getObjectByName(this.muzzle.bone)
		this.from = new this.env.THREE.Vector3()
	}
	begin() {
		this.shot = -1
	}
	step(D, el) {
		while (this.shot + 1 < D.hits.length && el >= D.hits[this.shot + 1]) this.fire(D, ++this.shot)
	}
	/** 槍口現在在哪（舞台座標） */
	tip() {
		const { env, from } = this
		if (!this.bone) return from.set(this.actor.at.x, 1.6, this.actor.at.z)
		this.bone.updateWorldMatrix(true, false)
		return env.parent.worldToLocal(this.bone.localToWorld(from.fromArray(this.muzzle.at)))
	}
	fire(D, i) {
		const { env } = this,
			{ sparks, smoke, sound } = env.fx,
			at = this.tip(),
			shape = D.shapes?.[Math.min(i, D.shapes.length - 1)],
			[x, z] = shape ? endOf(shape, this.actor.at) : [D.aim?.x ?? at.x, D.aim?.z ?? at.z]
		sound?.('gunshot')
		sparks({
			x: at.x,
			y: at.y,
			z: at.z,
			count: 16,
			speed: 4.2,
			color: FLASH,
			life: 0.16,
			size: 0.1,
			spread: 0.12,
		})
		smoke({ x: at.x, y: at.y, z: at.z, size: 1.1, color: SMOKE, vy: 0.5, life: 900 })
		const far = Math.hypot(x - at.x, z - at.z),
			n = Math.round(far * FINE)
		for (let k = 1; k <= n; k++) {
			const t = k / n
			sparks({
				x: at.x + (x - at.x) * t,
				y: at.y + (1.5 - at.y) * Math.min(1, t * 1.6),
				z: at.z + (z - at.z) * t,
				count: 2,
				speed: 0.7,
				color: TRAIL,
				life: 0.14 + 0.24 * t,
				size: 0.045,
				spread: 0.08,
			})
		}
		for (const w of env.wires?.() ?? [])
			if (D.shapes?.some((s) => along(s, w))) env.tell?.({ type: 'pluck', string: w.id, power: 1 })
	}
}
