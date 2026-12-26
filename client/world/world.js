// 戰場外圍的共同骨架：空氣、固定的四盞燈、火、飄塵、岩壁。新場景＝新的子類別，舞台不認得任何一個。
// 燈光在建構時一次放好，執行中只改強度與位置，不增減（否則會重編著色器）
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
import { useBounces } from '../gfx/matter/bounce.js'
import { closeLight } from './lamplight.js'
import { matterOf } from '../gfx/matter/index.js'
import { aboveSeen, Settled } from '../game/camera/clearance.js'
import { space } from '../game/camera/space.js'

export const additive = (m) =>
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

/** 餘燼或飄塵：rise 是上升速度，貼近鏡頭時縮小，特寫不會變成大色塊 */
export function motes(count, color = [1, 0.3, 0.06], glow = 9, rise = 1) {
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
	const life = fxTime.mul(s.w.mul(0.05).add(0.03).mul(rise)).add(s.y).fract()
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
	m.fragmentNode = vec4(
		vec3(...color)
			.mul(d.mul(d).mul(-3).exp())
			.mul(bright)
			.mul(glow),
		0,
	)
	const mesh = new THREE.Mesh(geo, m)
	mesh.frustumCulled = false
	mesh.renderOrder = 4
	return mesh
}

/** 換成自己的一份、可以淡出的材質。載入時就開，之後只改透明度，不重編著色器 */
export function fadeable(object) {
	const mats = []
	object.traverse((o) => {
		if (!o.isMesh) return
		o.material = o.material.clone()
		o.material.alphaHash = true
		mats.push(o.material)
	})
	return mats
}

/** 往某個方向看出去的空氣顏色由子類別給；越低越濃 */
export class World {
	/** 岩壁材質 */
	rock = { ...matterOf('fieldRock').ink }
	/** 半球光 [天, 地, 強度] */
	sky = [0x5f86d8, 0x4a1a0a, 0.8]
	/** 唯一投影的主光；shape：照在哪裡、多亮（TSL 節點），沒有就整片都照 */
	key = { color: 0xff8238, power: 8.5, at: [4.5, 14, -19] }
	/** 照出面向玩家那一側的形體 */
	fill = { color: 0x7fa8ff, power: 1.9, at: [-7, 12, 12] }
	/** 會閃爍的火光 */
	glow = { color: 0xff6a22, power: 60, reach: 15, at: [0, -1.5, -7.5] }
	/** 特寫時打在主角與近處牆面上的補光 */
	spot = 0xbcd0ff
	/** 霧濃度：底部額外、全體 */
	haze = [0.05, 0.017]
	/** 被照亮的地面把光反到哪，見 gfx/matter/bounce.js */
	bounces = []
	/** 空氣裡有什麼，見 air.js */
	airs = []
	/** 鏡頭升到這麼高之前，橫過上空的東西要全部淡掉 */
	aloft = 15.6
	overhead = new Settled()
	clearedAt = 0

	/** 玩家能轉的視角：正面朝哪、左右各幾度（弧度）、[最近, 最遠]、俯仰能加減多少。由場地空間給 */
	get view() {
		return space().orbit
	}

	constructor({ scene, load, above = [] }) {
		this.scene = scene
		this.load = load
		this.root = new THREE.Group()
		scene.add(this.root)
		/** 右側靠鏡頭、特寫時要收起來的東西 */
		this.sides = []
		/** 靠鏡頭這一側的岩塊，看全場時會淡出：[{ object, mats }] */
		this.near = []
		/** 橫過場地上空的東西，俯得越低越會擋住魔王，鏡頭升到上方前先淡出：[{ object, mats }] */
		this.above = above
		/** 甩出去的鎖鏈；沒有的場景 mesh 是 null */
		this.drag = { mesh: null, link: 1, size: 1 }
	}
	/** 往 dir 看出去的顏色（TSL 節點） */
	airColor(_dir) {
		throw new Error('World.airColor 要由子類別實作')
	}
	/** 擺東西；回傳要等的載入 */
	build() {
		throw new Error('World.build 要由子類別實作')
	}
	/** 子類別的欄位都設好之後才能擺，所以不放在建構式 */
	open() {
		const away = positionWorld.sub(cameraPosition)
		const thick = smoothstep(-7, 3, positionWorld.y).oneMinus().mul(this.haze[0]).add(this.haze[1])
		const amount = away.length().sub(5).max(0).mul(thick).pow(1.25).negate().exp().oneMinus()
		this.scene.fogNode = fog(this.airColor(away.normalize()), amount.min(0.96))
		this.scene.backgroundNode = vec4(this.airColor(positionWorldDirection), 1)
		this.lights = this.light()
		useBounces(this.bounces)
		for (const air of this.airs) this.root.add(air.build())
		this.ready = Promise.all(this.build())
		return this
	}
	light() {
		const { scene, sky, key, fill, glow } = this
		const dome = new THREE.HemisphereLight(...sky)
		scene.add(dome)
		const fire = new THREE.DirectionalLight(key.color, key.power)
		if (key.shape) fire.colorNode = key.shape
		fire.position.set(...key.at)
		fire.target.position.set(0, 1.5, 0)
		fire.castShadow = true
		fire.shadow.mapSize.set(2048, 2048)
		Object.assign(fire.shadow.camera, space().shadow)
		fire.shadow.bias = -0.0006
		fire.shadow.normalBias = 0.03
		fire.shadow.radius = 3
		scene.add(fire, fire.target)
		const cold = new THREE.DirectionalLight(fill.color, fill.power)
		cold.position.set(...fill.at)
		scene.add(cold)
		const ember = new THREE.PointLight(glow.color, glow.power, glow.reach, 1.7)
		ember.position.set(...glow.at)
		if (glow.near) closeLight(ember, glow.near)
		scene.add(ember)
		// 主角的補光：跟著特寫的人走，從鏡頭那側打
		const star = new THREE.PointLight(this.spot, 0, 9, 1.4)
		scene.add(star)
		return { fire, cold, ember, star, dome }
	}
	/** 每幀：火光閃爍。heat 是魔王此刻多激動，0～1 以上 */
	flicker(t, heat) {
		this.lights.ember.intensity =
			this.glow.power * (1 + heat * 0.65) + Math.sin(t * 2.4) * 6 + Math.sin(t * 7.1) * 3
	}
	/** 有人提著走的燈現在在哪（世界座標）、多亮 0～1；場上有這種燈的世界自己接 */
	carry(_at, _k) {}
	/** 鏡頭離地 y：越過上空的東西之前先讓它們消失。預設俯視時它們本來就在畫面外 */
	clearAbove(y, now = performance.now()) {
		const seen = this.overhead.step(aboveSeen(y, this.aloft), (now - this.clearedAt) / 1000)
		this.clearedAt = now
		for (const { object, mats } of this.above) {
			object.visible = seen > 0
			for (const m of mats) m.opacity = seen
		}
	}
	/** 用同一塊岩石擺一圈；shade 是投不投影。[x, z, 高, 轉角, 底, 前傾] */
	rocks(list, wide = 1.12, shade = true) {
		return this.load('cliff.glb').then((res) => {
			if (!res) return
			inkModel(res.scene, this.rock)
			for (const [x, z, h, ry, y = -9, lean = 0] of list) {
				const c = res.scene.clone()
				const s = h / 1.913
				c.scale.set(s * wide, s, s * wide)
				c.position.set(x, y + 0.961 * s, z)
				c.rotation.set(lean, ry, 0, 'YXZ')
				if (!shade) c.traverse((o) => (o.castShadow = false))
				this.root.add(c)
				if (x > 0 && z > 0 && z < 8) this.sides.push(c)
				// 懸在頭頂上的不算
				if (z > -5 && y < 5) this.near.push({ object: c, mats: fadeable(c) })
			}
		})
	}
	/** 沿著弧線掛鎖鏈。[起點, 終點, 垂多少, 大小]；回傳 { geo, material, link } */
	chains(list) {
		return this.load('chain.glb').then((res) => {
			if (!res) return null
			matterOf('chain').paint(res.scene)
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
			for (const [a, b, sag, s] of list) {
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
			this.root.add(chain)
			return { geo, material: mesh.material, link, mesh: chain }
		})
	}
}
