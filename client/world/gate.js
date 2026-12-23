// 赫蘭的門前：被封住的山門、兩側岩壁、垂下的鐵鍊、門縫與深淵的火。燈光在這裡一次建好，執行中不增減
import * as THREE from 'three/webgpu'
import {
	attribute,
	cameraPosition,
	cameraProjectionMatrix,
	Fn,
	fog,
	luminance,
	mix,
	modelViewMatrix,
	mx_noise_float,
	positionGeometry,
	positionWorld,
	positionWorldDirection,
	smoothstep,
	texture,
	uv,
	varying,
	vec3,
	vec4,
} from 'three/tsl'
import { fxTime } from '../gfx/fx.js'
import { blaze, flame } from '../gfx/fx.tsl.js'
import { inkModel } from '../gfx/ink.js'

const GATE = { x: 0, y: -10, z: -21, scale: 23 }

/** 某個方向看出去的空氣顏色：朝門是火，朝來路是冷的豎井，往下是深淵的餘光 */
const airColor = Fn(([dir]) => {
	const toGate = dir.dot(vec3(0, 0.06, -1).normalize())
	const heat = smoothstep(0.8, 1, toGate).pow(1.6)
	const cold = mix(vec3(0.006, 0.01, 0.022), vec3(0.024, 0.05, 0.11), smoothstep(-0.15, 0.7, dir.y))
	const warm = vec3(0.3, 0.062, 0.012).mul(heat)
	const below = vec3(0.26, 0.05, 0.01).mul(smoothstep(-0.7, -0.08, dir.y).oneMinus())
	return cold.add(warm).add(below)
})

function addAir(scene) {
	const away = positionWorld.sub(cameraPosition)
	const dist = away.length()
	// 越低越濃：橋下是熱霧，上半身留得住輪廓
	const thick = smoothstep(-7, 3, positionWorld.y).oneMinus().mul(0.05).add(0.017)
	const amount = dist.sub(5).max(0).mul(thick).pow(1.25).negate().exp().oneMinus()
	scene.fogNode = fog(airColor(away.normalize()), amount.min(0.96))
	scene.backgroundNode = vec4(airColor(positionWorldDirection), 1)
}

function addLights(scene) {
	scene.add(new THREE.HemisphereLight(0x5f86d8, 0x4a1a0a, 0.8))
	// 門縫的火：唯一投影的主光，在赫蘭背後
	const fire = new THREE.DirectionalLight(0xff8238, 8.5)
	fire.position.set(4.5, 14, -19)
	fire.target.position.set(0, 1.5, 0)
	fire.castShadow = true
	fire.shadow.mapSize.set(2048, 2048)
	Object.assign(fire.shadow.camera, {
		left: -13,
		right: 13,
		top: 13,
		bottom: -13,
		near: 2,
		far: 52,
	})
	fire.shadow.bias = -0.0006
	fire.shadow.normalBias = 0.03
	fire.shadow.radius = 3
	scene.add(fire, fire.target)
	// 來路的冷光：照出面向玩家那一側的形體
	const cold = new THREE.DirectionalLight(0x7fa8ff, 1.9)
	cold.position.set(-7, 12, 12)
	scene.add(cold)
	const ember = new THREE.PointLight(0xff6a22, 60, 15, 1.7)
	ember.position.set(0, -1.5, -7.5)
	scene.add(ember)
	// 主角的補光：跟著特寫的人走，從鏡頭那側打。只移動位置與強度，燈數不變
	const star = new THREE.PointLight(0xbcd0ff, 0, 9, 1.4)
	scene.add(star)
	return { fire, cold, ember, star }
}

const additive = (m) =>
	Object.assign(m, {
		transparent: true,
		depthWrite: false,
		fog: false,
		lights: false,
		side: THREE.DoubleSide,
		blending: THREE.CustomBlending,
		blendSrc: THREE.OneFactor,
		blendDst: THREE.OneMinusSrcAlphaFactor,
	})

/** 一排火：實例化面片，只繞垂直軸面向鏡頭 */
export function flames(list) {
	const geo = new THREE.InstancedBufferGeometry()
	geo.setAttribute(
		'position',
		new THREE.Float32BufferAttribute([-0.5, 0, 0, 0.5, 0, 0, 0.5, 1, 0, -0.5, 1, 0], 3),
	)
	geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2))
	geo.setIndex([0, 1, 2, 0, 2, 3])
	geo.setAttribute(
		'aAt',
		new THREE.InstancedBufferAttribute(new Float32Array(list.flatMap((f) => [f.x, f.y, f.z])), 3),
	)
	geo.setAttribute(
		'aSize',
		new THREE.InstancedBufferAttribute(
			new Float32Array(list.flatMap((f, i) => [f.w, f.h, i * 3.71, f.gain ?? 1])),
			4,
		),
	)
	geo.instanceCount = list.length
	const size = attribute('aSize', 'vec4')
	const m = additive(new THREE.NodeMaterial())
	m.name = 'flames'
	m.vertexNode = Fn(() => {
		const root = modelViewMatrix.mul(vec4(attribute('aAt', 'vec3'), 1))
		const up = modelViewMatrix.mul(vec4(0, 1, 0, 0)).xyz
		const side = up.cross(root.xyz).normalize()
		const p = positionGeometry
		return cameraProjectionMatrix.mul(
			vec4(root.xyz.add(side.mul(p.x.mul(size.x))).add(up.mul(p.y.mul(size.y))), 1),
		)
	})()
	const seed = varying(size.z)
	const c = flame(uv(), fxTime, seed)
	m.fragmentNode = vec4(c.rgb.pow(2.2).mul(5).mul(varying(size.w)), c.a)
	const mesh = new THREE.Mesh(geo, m)
	mesh.frustumCulled = false
	mesh.renderOrder = 3
	return mesh
}

/** 餘燼：從深淵往上飄，貼近鏡頭時縮小，特寫不會變成大色塊 */
function embers(count) {
	const geo = new THREE.InstancedBufferGeometry()
	geo.setAttribute(
		'position',
		new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
	)
	geo.setIndex([0, 1, 2, 0, 2, 3])
	const seeds = new Float32Array(count * 4)
	for (let i = 0; i < seeds.length; i++) seeds[i] = Math.random()
	geo.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seeds, 4))
	geo.instanceCount = count
	const s = attribute('aSeed', 'vec4')
	const life = fxTime.mul(s.w.mul(0.05).add(0.03)).add(s.y).fract()
	const m = additive(new THREE.NodeMaterial())
	m.name = 'embers'
	const quad = varying(positionGeometry.xy)
	const bright = varying(
		life
			.smoothstep(0, 0.12)
			.mul(life.smoothstep(0.55, 1).oneMinus())
			.mul(fxTime.mul(s.x.mul(5).add(3)).add(s.z.mul(40)).sin().mul(0.35).add(0.65)),
	)
	m.vertexNode = Fn(() => {
		const t = fxTime.mul(0.5).add(s.x.mul(60))
		const at = vec3(
			s.x.sub(0.5).mul(26).add(t.sin().mul(1.3)).add(t.mul(2.3).sin().mul(0.4)),
			life.mul(20).sub(7),
			s.z.mul(30).sub(16).add(t.mul(0.8).cos()),
		)
		const mv = modelViewMatrix.mul(vec4(at, 1))
		const near = mv.z.negate().smoothstep(1.5, 5)
		const size = s.w.mul(0.028).add(0.012).mul(near)
		return cameraProjectionMatrix.mul(vec4(mv.xy.add(positionGeometry.xy.mul(size)), mv.zw))
	})()
	const d = quad.length()
	m.fragmentNode = vec4(vec3(1, 0.3, 0.06).mul(d.mul(d).mul(-3).exp()).mul(bright).mul(9), 0)
	const mesh = new THREE.Mesh(geo, m)
	mesh.frustumCulled = false
	mesh.renderOrder = 4
	return mesh
}

/** 山門：門板的紋路裡透出火光，中縫與四邊最亮 */
function lightDoor(root) {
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
			.mul(4.2)
		m.name = 'gate'
	})
}

/**
 * parent 跟著舞台輕微擺動；load(file) 回傳 { scene }。
 * 回傳的 sides：右側靠鏡頭、特寫時要收起來的東西
 */
export function createGate({ scene, load }) {
	addAir(scene)
	const lights = addLights(scene)
	const root = new THREE.Group()
	scene.add(root)
	const sides = [],
		drag = { mesh: null, link: 1, size: 1 }

	const sea = new THREE.Mesh(new THREE.PlaneGeometry(70, 80), additive(new THREE.NodeMaterial()))
	const glare = blaze(uv(), fxTime)
	sea.material.fragmentNode = vec4(glare.rgb.pow(2.2).mul(3.2), glare.a)
	sea.material.name = 'blaze'
	sea.rotation.x = -Math.PI / 2
	sea.position.set(0, -8.5, -4)
	sea.renderOrder = 1
	root.add(sea)

	const fires = []
	for (const [x, z, w, h, y = -5.5, gain] of [
		[-6.6, -13, 4.6, 10.5],
		[6.4, -13.6, 4.8, 9.6],
		[-9.4, -12, 4.6, 8],
		[9.6, -12.4, 4.6, 8.6],
		[-4.2, -15, 3.6, 8.4],
		[4.4, -15, 3.4, 9],
		[-7.4, -8.4, 3, 7],
		[7.6, -7.6, 3, 6.6],
		[-6.6, -4.4, 2.4, 5.8],
		[6.8, -3.8, 2.4, 6],
		[-6.2, -0.8, 1.9, 4.8],
		[6.3, -0.4, 1.9, 4.6],
	])
		fires.push({ x, y, z, w, h, gain })
	root.add(flames(fires), embers(260))

	const gate = load('gate.glb').then((res) => {
		if (!res) return
		inkModel(res.scene, {
			flat: 0.45,
			sat: 0.7,
			tint: 0x7f8dab,
			tintBy: 0.5,
			gain: 0.85,
			brush: 9,
			bump: false,
			metal: 0,
			rim: 0.4,
		})
		lightDoor(res.scene)
		res.scene.position.set(GATE.x, GATE.y + 0.884 * GATE.scale, GATE.z)
		res.scene.scale.setScalar(GATE.scale)
		// 門本身不投影：火光要能從門縫穿出來
		res.scene.traverse((o) => (o.castShadow = false))
		root.add(res.scene)
	})

	const cliffs = load('cliff.glb').then((res) => {
		if (!res) return
		inkModel(res.scene, {
			flat: 0.5,
			sat: 0.25,
			tint: 0x5f78a8,
			tintBy: 0.85,
			gain: 0.8,
			brush: 3,
			rim: 0.5,
			bump: false,
			metal: 0,
		})
		// [x, z, 高, 轉角, 底]
		for (const [x, z, h, ry, y = -9] of [
			[-10.8, 4.5, 17, 0.4],
			[11, 5.5, 18, 2.3],
			[-12.6, -3.5, 21, 1.7],
			[12.8, -3, 20, 4.1],
			[-17, -12, 30, 3.0],
			[17.4, -11.5, 31, 0.2],
			[-10.8, 13, 22, 5.0],
			[11, 14, 23, 3.6],
			[-9.6, 22, 26, 2.2],
			[9.8, 23, 25, 1.1],
			[-16.5, 17, 34, 0.8],
			[16.6, 18, 35, 4.6],
			[-5.5, 32, 30, 1.9],
			[6.5, 33, 27, 5.4],
		]) {
			const c = res.scene.clone()
			const s = h / 1.913
			c.scale.set(s * 1.12, s, s * 1.12)
			c.position.set(x, y + 0.961 * s, z)
			c.rotation.y = ry
			root.add(c)
			if (x > 0 && z > 0 && z < 8) sides.push(c)
		}
	})

	// 門前拉緊的封鍊：從門框兩側斜拉到岩壁
	const chains = load('chain.glb').then((res) => {
		if (!res) return
		inkModel(res.scene, { flat: 0.3, sat: 0.4, gain: 0.5, brush: 8, rim: 1.5 })
		let mesh = null
		res.scene.traverse((o) => o.isMesh && (mesh = o))
		mesh.updateWorldMatrix(true, false)
		const geo = mesh.geometry.clone().applyMatrix4(mesh.matrixWorld)
		// 模型已轉正到 x 軸並置中（tools/world/build_chain.py）；相鄰兩節略為重疊才扣得住
		geo.computeBoundingBox()
		const link = geo.boundingBox.getSize(new THREE.Vector3()).x * 0.95
		const at = []
		const m = new THREE.Matrix4()
		const q = new THREE.Quaternion()
		const X = new THREE.Vector3(1, 0, 0)
		for (const [a, b, sag, s] of [
			[[-8.4, 15, -18.4], [-15, 21, -5], 1.6, 1.3],
			[[8.6, 14.5, -18.4], [15, 22, -4.5], 1.8, 1.3],
			[[-7.8, 7.6, -18.6], [-13, 11, -5], 1.4, 1.15],
			[[8, 8, -18.6], [13.4, 12, -5], 1.5, 1.15],
			[[-10.5, 13.4, 3], [10.6, 14.8, 4], 2.6, 1.1],
		]) {
			const p0 = new THREE.Vector3(...a)
			const p2 = new THREE.Vector3(...b)
			const curve = new THREE.QuadraticBezierCurve3(
				p0,
				p0
					.clone()
					.lerp(p2, 0.5)
					.setY((p0.y + p2.y) / 2 - sag * 2),
				p2,
			)
			const n = Math.ceil(curve.getLength() / (link * s))
			for (let i = 0; i < n; i++) {
				const t = (i + 0.5) / n
				q.setFromUnitVectors(X, curve.getTangentAt(t))
				at.push(m.clone().compose(curve.getPointAt(t), q, new THREE.Vector3(s, s, s)))
			}
		}
		const chain = new THREE.InstancedMesh(geo, mesh.material, at.length)
		at.forEach((mat, i) => chain.setMatrixAt(i, mat))
		chain.castShadow = true
		chain.frustumCulled = false
		root.add(chain)
		// 赫蘭甩出去的那一條：平常藏著，由舞台擺位
		drag.link = link
		drag.mesh = new THREE.InstancedMesh(geo, mesh.material, Math.ceil(16 / link))
		drag.mesh.frustumCulled = false
		drag.mesh.castShadow = true
		drag.mesh.visible = false
		drag.size = 1.3
		root.add(drag.mesh)
	})

	return { root, lights, sides, drag, ready: Promise.all([gate, cliffs, chains]) }
}
