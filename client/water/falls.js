// 往下掉的水：一片水幕照重力越掉越快、越拉越細，最後碎成一顆顆；打到水面或木頭就濺出水珠。
// 全部在著色器裡依時間算，flow 是還剩幾成水：關小時先變細、斷成幾股，再剩水滴。
import * as THREE from 'three/webgpu'
import {
	cameraProjectionMatrix,
	float,
	hash,
	instanceIndex,
	mix,
	modelViewMatrix,
	positionGeometry,
	uv,
	varying,
	vec2,
	vec3,
	vec4,
} from 'three/tsl'
import { cloud } from '../gfx/cloud.js'
import { fxTime } from '../gfx/fx.js'
import { additive } from '../world/world.js'

const G = 9.81

/** 一段拋物線：從 at 以 out（公尺／秒，沿 z）離開，掉到 floor。回傳 [{ y, z, t }]，t 是掉了幾秒 */
export function arc({ y, z, out = 0.4, floor, n = 16 }) {
	const long = Math.sqrt((2 * (y - floor)) / G)
	return Array.from({ length: n + 1 }, (_, i) => {
		const t = (long * i) / n
		return { y: y - 0.5 * G * t * t, z: z + out * t, t }
	})
}

/** 一片水幕。line：arc 的那串點（或自己給 { y, z, t }）；x：中心；wide：多寬；tint：被什麼光照著 */
export function sheet(line, { x, wide, flow, thick = 1, tint = [0.62, 0.76, 0.8] }) {
	const pos = [],
		tex = [],
		idx = []
	line.forEach(({ y, z, t }, i) => {
		// 越掉越快，同樣的水量就越窄
		const w = wide * (0.78 + 0.22 / (1 + t * 2))
		for (const s of [-1, 1]) {
			pos.push(x + (s * w) / 2, y, z)
			tex.push(s, t)
		}
		if (i) idx.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1)
	})
	const geo = new THREE.BufferGeometry()
	geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
	geo.setAttribute('uv', new THREE.Float32BufferAttribute(tex, 2))
	geo.setIndex(idx)
	const m = new THREE.MeshBasicNodeMaterial({
		transparent: true,
		depthWrite: false,
		side: THREE.DoubleSide,
	})
	// 縱座標是「掉了幾秒」：同一團水在圖上等速走，在畫面上就會照重力加速、被拉長
	const side = uv().x.mul(wide),
		t = uv().y,
		run = t.sub(fxTime),
		ropes = cloud(vec2(side.mul(3.2), run.mul(1.3))),
		strands = cloud(vec2(side.mul(11), run.mul(2.6).add(5))),
		beads = cloud(vec2(side.mul(22), run.mul(16))),
		water = ropes.mul(0.62).add(strands.mul(0.38)).mul(0.5).add(0.5),
		// 剛離開槽口是整片透明的水，掉一陣子才裂成一股股、再碎成水珠
		torn = t.smoothstep(0.05, 0.75),
		body = mix(water.mul(0.35).add(0.5), water.add(beads.mul(0.24)), torn),
		cut = mix(float(0.12), float(0.42), torn).add(flow.oneMinus().mul(0.5)),
		rim = uv().x.abs().add(ropes.mul(0.16)).smoothstep(1, 0.8),
		air = body.smoothstep(cut, cut.add(0.34)).mul(rim).mul(flow.smoothstep(0, 0.3)),
		bright = strands.mul(0.5).add(0.5).pow(2)
	m.colorNode = vec4(
		vec3(...tint).mul(mix(bright.mul(0.4).add(0.1), bright.mul(0.8).add(0.26), torn)),
		air.mul(mix(float(0.42), float(0.72), torn)).mul(thick),
	)
	const mesh = new THREE.Mesh(geo, m)
	mesh.renderOrder = 2
	return mesh
}

/** 濺起來的水珠：從 box 那一塊往上彈，照拋物線落回去。up：彈多高的速度，out：往旁邊噴多快 */
export function splash({
	box,
	up = 2.2,
	out = 0.8,
	count = 160,
	flow,
	size = 0.02,
	tint = [0.6, 0.74, 0.78],
}) {
	const [x0, z0, x1, z1, y] = box
	const geo = new THREE.InstancedBufferGeometry()
	geo.setAttribute(
		'position',
		new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
	)
	geo.setIndex([0, 1, 2, 0, 2, 3])
	geo.instanceCount = count
	const m = additive(new THREE.NodeMaterial()),
		pick = (k) => hash(instanceIndex.mul(7).add(k)),
		speed = pick(1).mul(0.75).add(0.25).mul(up),
		life = speed.mul(2 / G),
		beat = fxTime.div(life.add(pick(2).mul(0.3))).add(pick(3)),
		// 每一輪換一個地方起跳
		turn = beat.floor(),
		pickNow = (k) => hash(instanceIndex.mul(7).add(k).add(turn.mul(131))),
		t = beat.fract().mul(life),
		angle = pickNow(4).mul(Math.PI * 2),
		go = pickNow(5).mul(out),
		vy = speed.sub(t.mul(G)),
		at = vec3(
			mix(float(x0), float(x1), pickNow(6)).add(angle.cos().mul(go).mul(t)),
			float(y)
				.add(speed.mul(t))
				.sub(t.mul(t).mul(G / 2)),
			mix(float(z0), float(z1), pickNow(8)).add(angle.sin().mul(go).mul(t)),
		),
		alive = pick(9).mul(0.96).add(0.03).lessThan(flow).select(1, 0),
		view = modelViewMatrix.mul(vec4(at, 1)),
		// 飛得快的拉長成一道
		grow = vec2(1, vy.abs().mul(0.5).add(1)).mul(size).mul(pick(10).mul(0.8).add(0.5)).mul(alive)
	m.vertexNode = cameraProjectionMatrix.mul(view.add(vec4(positionGeometry.xy.mul(grow), 0, 0)))
	const spot = varying(positionGeometry.xy),
		a = spot.length().oneMinus().clamp(0, 1).mul(0.75)
	m.fragmentNode = vec4(vec3(...tint).mul(a), a.mul(0.6))
	const mesh = new THREE.Mesh(geo, m)
	mesh.frustumCulled = false
	mesh.renderOrder = 3
	return mesh
}
