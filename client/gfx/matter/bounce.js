// 間接光：被照亮的那塊地會把光反到牆上、屋簷底下與人的背光面。
// 每一塊是一筆資料，全部材質都讀同一組 uniform；換場地只改數值，不加燈、不重編著色器。
import * as THREE from 'three/webgpu'
import { float, normalWorldGeometry, positionWorld, uniform, vec3 } from 'three/tsl'

/** 一塊被照亮的面（世界座標） */
export class Bounce {
	/** at：中心；r：多大一塊；tint：反出來的光（線性 RGB，可大於 1）；face：朝哪邊反 */
	constructor({ at, r = 2, tint, face = [0, 1, 0] }) {
		Object.assign(this, { at, r, tint, face })
	}
}

/** 同時最多幾塊 */
const MOST = 5
const slots = Array.from({ length: MOST }, () => ({
	at: uniform(new THREE.Vector3()),
	face: uniform(new THREE.Vector3(0, 1, 0)),
	tint: uniform(new THREE.Vector3()),
	r2: uniform(1),
}))

export function useBounces(list = []) {
	if (list.length > MOST) throw new Error(`間接光最多 ${MOST} 塊`)
	slots.forEach((s, i) => {
		const b = list[i]
		s.tint.value.set(...(b ? b.tint : [0, 0, 0]))
		if (!b) return
		s.at.value.set(...b.at)
		s.face.value.set(...b.face).normalize()
		s.r2.value = b.r * b.r
	})
}

/** 這個點收到多少反射光（TSL 節點）。背對光源的面也收得到一點，才不會死黑 */
export function bounced() {
	let sum = vec3(0)
	for (const { at, face, tint, r2 } of slots) {
		const way = at.sub(positionWorld)
		const d2 = way.dot(way)
		const dir = way.div(d2.max(0.01).sqrt())
		const facing = normalWorldGeometry.dot(dir).mul(0.5).add(0.5).pow(2)
		const leaving = dir.dot(face).negate().smoothstep(-0.25, 0.85)
		sum = sum.add(
			tint
				.mul(facing)
				.mul(leaving)
				.mul(float(r2).div(r2.add(d2))),
		)
	}
	return sum
}
