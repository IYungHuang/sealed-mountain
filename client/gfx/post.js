// 後期：環境光遮蔽、體積光、泛光、調色、暗角與電影黑邊。介面層另外畫，不受調色影響
import { LIT } from './matter/light.js'
import * as THREE from 'three/webgpu'
import {
	acesFilmicToneMapping,
	Fn,
	float,
	interleavedGradientNoise,
	luminance,
	mix,
	pass,
	screenCoordinate,
	smoothstep,
	sRGBTransferOETF,
	uniform,
	uv,
	vec2,
	vec3,
	vec4,
} from 'three/tsl'
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js'
import { godrays } from 'three/examples/jsm/tsl/display/GodraysNode.js'
import { ao } from 'three/examples/jsm/tsl/display/GTAONode.js'
import { overlay } from './fx.tsl.js'
import { fxTime } from './fx.js'

export function createPost(renderer, { scene, camera, uiScene, sun }) {
	// 後期不會自己抗鋸齒：兩層都要指定多重取樣
	const main = pass(scene, camera, { samples: 4 })
	const ui = pass(uiScene, camera, { samples: 4 })
	const depth = main.getTextureNode('depth')
	const beauty = main.getTextureNode()

	const shade = ao(depth, null, camera)
	shade.resolutionScale = 0.5
	shade.radius.value = 0.7
	shade.scale.value = 1.4
	const rays = godrays(depth, camera, sun)
	rays.resolutionScale = 0.4
	rays.raymarchSteps.value = 32
	rays.density.value = 0.85
	rays.maxDensity.value = 0.55
	rays.distanceAttenuation.value = 1.4

	const u = {
		exposure: uniform(1.15),
		rays: uniform(0.2),
		// 演出疊層，由 stage 每幀寫入
		uVig: uniform(0),
		uBar: uniform(0),
		uFlash: uniform(0),
		uSpeed: uniform(0),
		uAspect: uniform(1.6),
		uTint: uniform(new THREE.Color(0.1, 0, 0.015)),
		uFlashCol: uniform(new THREE.Color(1, 0.86, 0.55)),
	}

	const lit = Fn(() => {
		const c = beauty.rgb.toVar()
		// 發光體不被遮蔽壓暗
		const dark = mix(shade.getTextureNode().r, 1, smoothstep(0.7, 2, luminance(c)))
		c.mulAssign(dark)
		c.addAssign(rays.getTextureNode().r.mul(u.rays).mul(LIT.ray))
		return vec4(c, 1)
	})()
	const halo = bloom(lit, 0.42, 0.55, 1.0)

	const grade = Fn(() => {
		const hdr = lit.rgb.add(halo.rgb)
		const c = sRGBTransferOETF(acesFilmicToneMapping(hdr, u.exposure)).toVar()
		// 暗部推冷、亮部推暖，再加一點對比
		const l = luminance(c)
		c.addAssign(vec3(-0.012, -0.002, 0.03).mul(smoothstep(0, 0.35, l).oneMinus()))
		c.mulAssign(mix(vec3(1), vec3(1.05, 1.0, 0.93), smoothstep(0.35, 0.9, l)))
		c.assign(mix(c, smoothstep(0, 1, c), 0.35))
		const q = uv().sub(0.5).mul(vec2(1.05, 1.15))
		c.mulAssign(smoothstep(0.3, 0.95, q.length()).oneMinus().mul(0.45).add(0.55))
		const o = overlay(
			uv(),
			fxTime,
			u.uVig,
			u.uBar,
			u.uFlash,
			u.uSpeed,
			u.uAspect,
			u.uTint,
			u.uFlashCol,
		)
		c.assign(o.rgb.add(c.mul(o.a.oneMinus())))
		const menu = ui.getTextureNode()
		c.assign(menu.rgb.add(c.mul(menu.a.oneMinus())))
		c.addAssign(interleavedGradientNoise(screenCoordinate.xy).sub(0.5).div(200))
		return vec4(c, float(1))
	})()

	const pipe = new THREE.RenderPipeline(renderer)
	pipe.outputColorTransform = false
	pipe.outputNode = grade
	return { uniforms: u, render: () => pipe.render(), nodes: { shade, rays, halo } }
}
