// 火門：山裡面最大的那一扇。遠遠看得到，走到跟前打一場，都是同一份模型與同一團火。
import * as THREE from 'three/webgpu'
import {
	float,
	luminance,
	mix,
	mx_noise_float,
	positionGeometry,
	texture,
	uv,
	vec3,
} from 'three/tsl'
import { fxTime } from '../gfx/fx.js'
import { matterOf } from '../gfx/matter/index.js'

/** 山門：門板的紋路裡透出火光，中縫與四邊最亮 */
function lightDoor(root, blaze) {
	root.traverse((o) => {
		if (!o.isMesh) return
		const m = o.material
		const p = positionGeometry
		const x = p.x.sub(0.01).abs()
		const door = x
			.smoothstep(0.285, 0.305)
			.oneMinus()
			.mul(p.y.smoothstep(-0.8, -0.76))
			.mul(p.y.smoothstep(0.25, 0.27).oneMinus())
		const dark = luminance(texture(m.map, uv()).bias(3).rgb).smoothstep(0.012, 0.06).oneMinus()
		const boil = mx_noise_float(vec3(p.x.mul(9), p.y.mul(6).sub(fxTime.mul(0.35)), fxTime.mul(0.2)))
			.mul(0.5)
			.add(0.5)
		const wob = mx_noise_float(vec3(0, p.y.mul(26), 2)).mul(0.006)
		const seam = p.x.sub(0.01).add(wob).abs().smoothstep(0.004, 0.022).oneMinus()
		const frame = x
			.smoothstep(0.255, 0.29)
			.max(p.y.smoothstep(0.2, 0.25))
			.max(p.y.smoothstep(-0.77, -0.68).oneMinus())
		const heat = dark.mul(boil).mul(0.55).add(seam.mul(1.5)).add(frame.mul(boil).mul(0.9)).mul(door)
		m.emissiveNode = mix(vec3(0.9, 0.1, 0.012), vec3(1, 0.5, 0.13), heat.smoothstep(0.3, 1.7))
			.mul(heat)
			.mul(blaze)
			.mul(4.2)
		m.name = 'gate'
	})
}

/** 立在 (x, y, z)、放大 scale 倍；blaze：門縫裡的火多亮（TSL 節點） */
export async function fireGate(load, { x, y, z, scale, blaze = float(1) }) {
	const res = await load('gate.glb')
	if (!res) return null
	const door = res.scene
	matterOf('gate').paint(door)
	lightDoor(door, blaze)
	door.position.set(x, y + 0.884 * scale, z)
	door.scale.setScalar(scale)
	// 門本身不投影：火光要能從門縫穿出來
	door.traverse((o) => (o.castShadow = false))
	return door
}
