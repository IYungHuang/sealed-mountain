// 擺設箱（mess.glb）在戰場上的用法：上一次墨，之後照名字複製
import { inkModel } from '../gfx/ink.js'

const DRESSED = new WeakSet()
export const mess = (kit) =>
	kit.fetch('mess.glb').then((res) => {
		if (res && !DRESSED.has(res)) {
			DRESSED.add(res)
			inkModel(res.scene, { flat: 0.4, sat: 0.7, gain: 1.5, brush: 7, rim: 0.9 })
		}
		return res
	})
export const copy = (res, name, x, y, z, turn, size) => {
	const m = res.scene.getObjectByName(name).clone()
	m.position.set(x, y, z)
	m.rotation.set(0, turn, 0)
	m.scale.set(...size)
	m.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))
	return m
}
