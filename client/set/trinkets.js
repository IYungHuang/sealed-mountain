// 小擺設的模型：提燈、水桶、推車。材質只換一次，哪個場景要用都從這裡拿
import { inkModel } from '../gfx/ink.js'

const dressed = new WeakSet()
export const trinkets = (kit) =>
	kit.fetch('trinkets.glb').then((res) => {
		if (res && !dressed.has(res)) {
			dressed.add(res)
			inkModel(res.scene, { flat: 0.35, sat: 0.6, gain: 1.5, brush: 7, rim: 1.1 })
		}
		return res
	})
/** [名字, x, y, z, 轉角] */
export function trinket(res, [name, x, y, z, turn]) {
	const m = res.scene.getObjectByName(name).clone()
	m.position.set(x, y, z)
	m.rotation.y = turn
	m.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))
	return m
}
