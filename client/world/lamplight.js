// 會熄、會移動的燈光：幾塊圓形的光池，規則說哪裡照得到，這裡就亮哪裡。
// 不加燈：主光只從這些地方漏得下來。每一幀只改數值，不重編著色器。
import * as THREE from 'three/webgpu'
import { float, positionWorld, uniform, vec3 } from 'three/tsl'
import { cloud } from '../gfx/cloud.js'

/** 同時最多幾塊 */
const MOST = 7
/** 光的邊緣比規則說的範圍多出多少（公尺），影子才拖得完整 */
const SPILL = 0.7
/** 亮起來與熄掉各要多久（毫秒） */
const RISE = 500
const FALL = 900

/** 一塊光池。和 air.js 的 Beam 一樣給得出 at(p)，光柱能用的地方它都能用 */
export class Pool {
	/** xz：中心，y：半徑 */
	place = uniform(new THREE.Vector3(0, 1, 0))
	level = uniform(0)
	/** 現在照著的是哪一盞；null 是空的 */
	key = null
	at(p) {
		const off = p.xz.sub(this.place.xz).length()
		return off
			.smoothstep(this.place.y.mul(0.55), this.place.y.add(SPILL))
			.oneMinus()
			.mul(this.level)
	}
}
export const POOLS = Array.from({ length: MOST }, () => new Pool())
/** 某一處有多亮 0～1（TSL 節點） */
export const poolsAt = (p) => POOLS.reduce((sum, q) => sum.add(q.at(p)), float(0)).min(1)

/** 主光的形狀：只從光池漏下來，邊緣被石頭的稜角咬得不整齊。
 * leak：照不到的地方剩多少；top：多高以上是沒挖過的岩體，燈照不到 */
export function lamplight({ color, power, leak, top }) {
	const p = positionWorld
	const ragged = cloud(p.xz.add(p.y.mul(0.6)).mul(1.1))
		.sub(0.5)
		.mul(0.9)
	const c = new THREE.Color(color).multiplyScalar(power)
	return vec3(c.r, c.g, c.b).mul(
		poolsAt(p.add(ragged))
			.mul(p.y.smoothstep(top, top + 0.8).oneMinus())
			.mul(1 - leak)
			.add(leak),
	)
}

/** 貼著人的點光：near 公尺以內不再越近越亮，提燈的人才不會被照成一片白。強度照樣改 light.intensity */
export function closeLight(light, near) {
	const lit = uniform(new THREE.Color()).onRenderUpdate((_, self) =>
		self.value.copy(light.color).multiplyScalar(light.intensity),
	)
	const far = positionWorld.sub(uniform(light.position)).lengthSq()
	light.colorNode = lit.mul(far.div(far.add(near * near)))
	return light
}

/** 掛著的燈用位置認，提著走的用名字認：人走動時光跟著滑過去，不是舊的熄掉、新的亮起 */
const keyOf = (l) => l.id ?? `${l.x.toFixed(1)},${l.z.toFixed(1)}`
/** lights：規則的 lightsOf()；time：秒 */
export function stepPools(lights, dv, time) {
	const wanted = new Map(lights.map((l) => [keyOf(l), l]))
	for (const q of POOLS) if (wanted.has(q.key)) wanted.get(q.key).pool = q
	for (const [key, l] of wanted) {
		const q = l.pool || POOLS.find((o) => o.key === null)
		if (!q) continue
		q.key = key
		q.place.value.set(l.x, l.r, l.z)
	}
	POOLS.forEach((q, i) => {
		const on = wanted.has(q.key),
			// 燈芯的火苗：小小地晃，偶爾沉一下
			waver = 0.93 + 0.05 * Math.sin(time * 5.1 + i * 2) + 0.04 * Math.sin(time * 13.7 + i * 5)
		q.glow = Math.max(0, Math.min(1, (q.glow || 0) + (on ? dv / RISE : -dv / FALL)))
		q.level.value = q.glow * waver
		if (!q.glow && !on) q.key = null
	})
}
/** 這一盞現在多亮 */
export const levelOf = (lamp) => POOLS.find((q) => q.key === keyOf(lamp))?.level.value || 0
export function resetPools() {
	for (const q of POOLS) {
		q.key = null
		q.glow = q.level.value = 0
	}
}
