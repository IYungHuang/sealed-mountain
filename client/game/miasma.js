// 貼著地的毒氣：每一塊是一張貼地的薄層加上幾片低矮、面向鏡頭的霧。全部一次畫完，數量固定。
import * as THREE from 'three/webgpu'
import {
	attribute,
	cameraProjectionMatrix,
	Fn,
	mix,
	modelViewMatrix,
	mx_noise_float,
	positionGeometry,
	varying,
	vec2,
	vec3,
	vec4,
} from 'three/tsl'
import { fxTime } from '../gfx/fx.js'

/** 每一塊除了貼地那張，再立幾片霧 */
const WISPS = 5
const SHEETS = WISPS + 1
/** 貼地那張離地多高：蓋得過地縫，又低於腳踝 */
const SKIM = 0.13

/** count：最多幾塊。set(i, 哪一塊, 現在的半徑, 是不是特寫) */
export function createMiasma({ count }) {
	const geo = new THREE.InstancedBufferGeometry()
	geo.setAttribute(
		'position',
		new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
	)
	geo.setIndex([0, 1, 2, 0, 2, 3])
	const n = count * SHEETS,
		at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4),
		size = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4)
	geo.setAttribute('aAt', at)
	geo.setAttribute('aSize', size)
	geo.instanceCount = n

	// aAt：位置與濃度；aSize：半寬、半高（0 是貼地）、種子、還沒用
	const A = attribute('aAt', 'vec4'),
		Z = attribute('aSize', 'vec4')
	const m = new THREE.NodeMaterial()
	Object.assign(m, {
		name: 'miasma',
		transparent: true,
		depthWrite: false,
		fog: false,
		lights: false,
		side: THREE.DoubleSide,
		blending: THREE.CustomBlending,
		blendSrc: THREE.OneFactor,
		blendDst: THREE.OneMinusSrcAlphaFactor,
	})
	const p = positionGeometry
	m.vertexNode = Fn(() => {
		const lying = Z.y.lessThan(0.001).toFloat()
		const flat = modelViewMatrix.mul(vec4(A.xyz.add(vec3(p.x, 0, p.y).mul(Z.x)), 1))
		const root = modelViewMatrix.mul(vec4(A.xyz, 1))
		const up = modelViewMatrix.mul(vec4(0, 1, 0, 0)).xyz
		const side = up.cross(root.xyz).normalize()
		const stood = root.xyz.add(side.mul(p.x.mul(Z.x))).add(up.mul(p.y.add(1).mul(Z.y)))
		return cameraProjectionMatrix.mul(vec4(mix(stood, flat.xyz, lying), 1))
	})()
	const q = varying(p.xy),
		seed = varying(Z.z),
		thick = varying(A.w),
		lying = varying(Z.y.lessThan(0.001).toFloat()),
		wide = varying(Z.x),
		ground = varying(A.xz)
	const world = ground.add(q.mul(wide))
	const drift = vec2(fxTime.mul(0.07), fxTime.mul(-0.05))
	// 貼地：慢慢捲的雲紋，邊緣被雜訊咬開；相鄰兩塊用同一張世界座標的花紋，接得起來
	const curl = mx_noise_float(world.mul(0.9).add(drift))
	const veil = mx_noise_float(world.mul(2.3).add(curl.mul(0.9)).sub(drift.mul(2)))
	const low = q
		.length()
		.add(curl.mul(0.28))
		.smoothstep(0.45, 1.02)
		.oneMinus()
		.mul(veil.mul(0.22).add(0.72))
	// 立著：下緣貼地最濃，往上散掉
	const s = vec2(q.x.mul(1.2).add(seed), q.y.mul(0.8).sub(fxTime.mul(0.1)))
	const puff = mx_noise_float(s.mul(1.3))
		.mul(0.6)
		.add(mx_noise_float(s.mul(3.1)).mul(0.35))
	const tall = q.x
		.abs()
		.smoothstep(0.35, 1)
		.oneMinus()
		.mul(q.y.smoothstep(-1, -0.72))
		.mul(q.y.add(puff.mul(0.9)).smoothstep(-0.5, 0.85).oneMinus())
		.mul(puff.add(0.6))
	const a = mix(tall.mul(0.75), low, lying).mul(thick).clamp(0, 0.86)
	const tone = mix(
		vec3(0.075, 0.082, 0.03),
		vec3(0.25, 0.26, 0.075),
		veil.mul(0.7).add(0.5).mul(a).clamp(),
	)
	m.fragmentNode = vec4(tone.mul(a), a.mul(0.8))
	const mesh = new THREE.Mesh(geo, m)
	mesh.frustumCulled = false
	mesh.renderOrder = 4

	const none = (k) => at.setXYZW(k, 0, -50, 0, 0)
	return {
		mesh,
		set(i, q, r, close) {
			const k = i * SHEETS
			if (!q) {
				for (let j = 0; j < SHEETS; j++) none(k + j)
				return
			}
			// 一份淡，三份濃到看不清地磚
			const deep = q.on * (0.36 + 0.2 * Math.min(3, q.dense))
			at.setXYZW(k, q.x, q.y + SKIM, q.z, deep)
			size.setXYZW(k, r * 1.12, 0, i * 3.1, 0)
			for (let j = 0; j < WISPS; j++) {
				const a = j * 2.4 + i,
					d = r * (j ? 0.62 : 0.1)
				at.setXYZW(k + 1 + j, q.x + Math.cos(a) * d, q.y, q.z + Math.sin(a) * d, deep)
				size.setXYZW(
					k + 1 + j,
					r * 0.62,
					(close ? 0.24 : 0.42) + 0.06 * Math.min(3, q.dense),
					i * 3.1 + j * 7.7,
					0,
				)
			}
		},
		flush() {
			at.needsUpdate = size.needsUpdate = true
		},
	}
}
