// 暗處反光的眼睛：一對對貼著頭的光點，會眨、會閉。離得再遠也留幾個像素，才看得到有東西在看。
// 長在哪裡由 EyeSocket 的子類別說，亮什麼顏色由外面給的 uniform 決定。
import * as THREE from 'three/webgpu'
import {
	attribute,
	cameraProjectionMatrix,
	float,
	Fn,
	hash,
	instanceIndex,
	mix,
	modelViewMatrix,
	screenSize,
	uniform,
	varying,
	vec3,
	vec4,
} from 'three/tsl'
import { additive } from '../world/world.js'
import { fxTime } from './fx.js'

/** 眼神：顏色與多亮。同一個來源可以給好幾種眼睛一起用 */
export const makeShine = () => ({ color: uniform(new THREE.Color(1, 1, 1)), power: uniform(1) })

/** 眼皮。awake：幾成睜著；steady：1 是不眨眼；since：上次一起閉上過了幾秒；all：還要全部睜開幾秒 */
export const makeLids = () => ({
	awake: uniform(1),
	steady: uniform(0),
	since: uniform(99),
	all: uniform(0),
})

/** 眼睛長在哪裡 */
export class EyeSocket {
	/** 有幾對 */
	count = 1
	/** 光點半徑（公尺）與最小半徑（像素） */
	radius = 0.1
	pixels = 3
	constructor() {
		if (new.target === EyeSocket) throw new Error('EyeSocket 是抽象的')
	}
	/** 共用的實例屬性：名稱 → attribute */
	slots() {
		return {}
	}
	/** left：0 或 1 的節點；回傳眼睛的位置節點 */
	at(_left) {
		throw new Error('EyeSocket.at 要由子類別實作')
	}
	/** 臉朝哪裡（節點） */
	ahead() {
		throw new Error('EyeSocket.ahead 要由子類別實作')
	}
}

/** 固定的一對，掛在骨頭底下用 */
export class FixedSocket extends EyeSocket {
	/** eyes：[左, 右]；ahead：臉的方向，都是骨頭自己的座標 */
	constructor({ eyes, ahead, radius, pixels }) {
		super()
		Object.assign(this, { eyes, face: ahead, radius, pixels })
	}
	at(left) {
		const [a, b] = this.eyes.map((p) => vec3(p.x, p.y, p.z))
		return mix(a, b, left)
	}
	ahead() {
		return vec3(this.face.x, this.face.y, this.face.z)
	}
}

/** 每個實例兩個面片，第三個分量說是哪一眼 */
function pairs(socket) {
	const geo = new THREE.InstancedBufferGeometry(),
		quad = (e) => [-1, -1, e, 1, -1, e, 1, 1, e, -1, 1, e]
	geo.setAttribute('position', new THREE.Float32BufferAttribute([...quad(0), ...quad(1)], 3))
	geo.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7])
	for (const [name, a] of Object.entries(socket.slots())) geo.setAttribute(name, a)
	geo.instanceCount = socket.count
	return geo
}

/** near：鏡頭多近時跟著身體一起讓開（公尺） */
export function eyeshine(socket, { shine, lids, near = [2.6, 5] }) {
	const m = additive(new THREE.NodeMaterial()),
		corner = attribute('position', 'vec3'),
		id = hash(instanceIndex.add(17)),
		id2 = hash(instanceIndex.add(911))
	m.name = 'eyeshine'
	const mv = modelViewMatrix.mul(vec4(socket.at(corner.z), 1)).xyz,
		away = mv.length(),
		facing = modelViewMatrix
			.mul(vec4(socket.ahead(), 0))
			.xyz.normalize()
			.dot(mv.normalize().negate())
	const awake = lids.awake.mul(1.1).sub(id).mul(12).clamp(0, 1).max(lids.all.min(1)),
		t = fxTime.div(id2.mul(5).add(2.6)).add(id.mul(7)).fract(),
		blink = t.sub(0.03).abs().smoothstep(0.008, 0.03).max(lids.steady),
		// 一起閉上之後，一隻一隻慢慢睜開
		back = lids.since.smoothstep(id2.mul(2.2).add(0.5), id2.mul(2.2).add(0.8)),
		open = awake.mul(blink).mul(back)
	m.vertexNode = Fn(() => {
		const px = float(2)
				.mul(mv.z.negate())
				.div(cameraProjectionMatrix.element(1).y.mul(screenSize.y)),
			r = px.mul(socket.pixels).max(socket.radius)
		// 往鏡頭靠一點，才不會埋進頭裡
		const p = mv.sub(mv.normalize().mul(socket.radius * 1.2))
		return cameraProjectionMatrix.mul(
			vec4(p.xy.add(corner.xy.mul(vec3(r, r.mul(open.mul(0.75).add(0.25)), 0).xy)), p.z, 1),
		)
	})()
	const seen = varying(
			open
				.mul(facing.smoothstep(-0.05, 0.4))
				.mul(away.smoothstep(...near))
				.mul(away.smoothstep(18, 60).oneMinus()),
		),
		d = varying(corner.xy).length()
	m.fragmentNode = vec4(
		shine.color
			.mul(d.smoothstep(0.22, 0.5).oneMinus().add(d.mul(d).mul(-5).exp().mul(0.3)))
			.mul(d.smoothstep(0.8, 1).oneMinus())
			.mul(shine.power)
			.mul(seen),
		0,
	)
	const mesh = new THREE.Mesh(pairs(socket), m)
	mesh.name = 'eyeshine'
	mesh.frustumCulled = false
	mesh.renderOrder = 5
	return mesh
}

/** 骨架上的一雙眼：eyes 是綁定姿勢下、模型座標裡的位置。沒有那根骨頭就回傳 null */
export function boneEyes(model, { bone, eyes, radius, pixels = 4 }, opts) {
	let skin = null
	model.traverse((o) => {
		if (o.isSkinnedMesh) skin ??= o
	})
	const i = skin ? skin.skeleton.bones.findIndex((b) => b.name === bone) : -1
	if (i < 0) return null
	const into = skin.skeleton.boneInverses[i]
	const mesh = eyeshine(
		new FixedSocket({
			eyes: eyes.map((p) => new THREE.Vector3(...p).applyMatrix4(into)),
			ahead: new THREE.Vector3(0, 0, 1).transformDirection(into),
			radius,
			pixels,
		}),
		opts,
	)
	skin.skeleton.bones[i].add(mesh)
	return mesh
}
