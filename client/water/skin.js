// 水面長什麼樣：斜著看像鏡子、垂直看得到水裡；越深吸掉越多光；燈火在水裡是被漣漪拉長扯碎的倒影；白沫跟著水走。
// 高低與白沫來自 shallows.js，這裡只多加解不出來的細紋。
import * as THREE from 'three/webgpu'
import {
	cameraPosition,
	Fn,
	float,
	max,
	mix,
	positionLocal,
	positionWorld,
	texture,
	uniform,
	varying,
	vec2,
	vec3,
	vec4,
} from 'three/tsl'
import { cloud } from '../gfx/cloud.js'
import { fxTime } from '../gfx/fx.js'

const half = THREE.DataUtils.toHalfFloat

/** 映在水裡的一盞燈：at 世界座標，color 線性 RGB，wide 倒影多散（越大越糊） */
export class Glint {
	constructor({ at, color, wide = 1 }) {
		Object.assign(this, { at, color, wide })
	}
}

export class WaterSheet {
	/**
	 * sim：Shallows；y：水面多高；look：
	 * deep、murk：深處的顏色與每公尺吸掉多少；depth：看起來多深；glow：頭上那片暗處映下來的光；
	 * glints：[Glint]；froth：白沫的顏色；bed：看不看得到底（true 就半透明）；drift：細紋往哪漂
	 */
	constructor(sim, { y = 0, ...look }) {
		this.sim = sim
		const { cols, rows, box } = sim
		this.data = new Uint16Array(cols * rows * 4)
		this.map = new THREE.DataTexture(this.data, cols, rows, THREE.RGBAFormat, THREE.HalfFloatType)
		this.map.magFilter = this.map.minFilter = THREE.LinearFilter
		const [x0, z0, x1, z1] = box,
			geo = new THREE.PlaneGeometry(x1 - x0, z1 - z0, Math.ceil(cols / 1.5), Math.ceil(rows / 1.5))
		geo.rotateX(-Math.PI / 2)
		geo.translate((x0 + x1) / 2, 0, (z0 + z1) / 2)
		this.pull = uniform(1)
		this.mesh = new THREE.Mesh(geo, this.skin(look))
		this.mesh.position.y = y
		this.mesh.frustumCulled = false
		this.mesh.renderOrder = 1
		this.paint()
	}
	paint() {
		const { data, sim } = this,
			{ cols, rows, h, foam, wet, dx, dz } = sim
		for (let j = 0, i = 0; j < rows; j++)
			for (let c = 0; c < cols; c++, i++) {
				const at = (n, ok) => (ok && wet[n] ? h[n] : h[i])
				data[i * 4] = half(h[i])
				data[i * 4 + 1] = half((at(i + 1, c < cols - 1) - at(i - 1, c > 0)) / (2 * dx))
				data[i * 4 + 2] = half((at(i + cols, j < rows - 1) - at(i - cols, j > 0)) / (2 * dz))
				data[i * 4 + 3] = half(foam[i])
			}
		this.map.needsUpdate = true
	}
	step(s) {
		this.pull.value = this.sim.pull
		if (this.sim.step(s)) this.paint()
	}
	skin({
		deep = [0.008, 0.016, 0.019],
		murk = [2.6, 1.5, 1.25],
		depth = 1.2,
		glow = [0.05, 0.07, 0.08],
		glints = [],
		froth = [0.55, 0.66, 0.7],
		bed = false,
		drift = [0, 0.3],
		chop = 1,
	}) {
		const { box } = this.sim,
			[x0, z0, x1, z1] = box,
			m = new THREE.MeshBasicNodeMaterial({ transparent: bed, depthWrite: !bed }),
			seen = varying(positionLocal.xz.sub(vec2(x0, z0)).div(vec2(x1 - x0, z1 - z0)))
		m.positionNode = positionLocal.add(vec3(0, texture(this.map, seen).level(0).r, 0))
		/** 順著水漂的細紋：兩張互相接力，才不會被越拉越長 */
		const fine = Fn(([p]) => {
			const e = 0.05,
				way = vec2(...drift),
				one = (k) => {
					const age = fxTime.mul(0.4).add(k).fract(),
						q = p.sub(way.mul(age.div(0.4)).mul(this.pull)).add(k * 3.7),
						f = (o) =>
							cloud(q.add(o).mul(3.1)).add(
								cloud(q.add(o).mul(7.3).add(fxTime.mul(0.24))).mul(0.45),
							),
						a = f(vec2(0))
					return vec3(
						f(vec2(e, 0)).sub(a),
						f(vec2(0, e)).sub(a),
						age.sub(0.5).abs().mul(2).oneMinus(),
					)
				},
				a = one(0),
				b = one(0.5)
			return a.xy.mul(a.z).add(b.xy.mul(b.z)).div(e)
		})
		m.colorNode = Fn(() => {
			const p = positionWorld,
				w = texture(this.map, seen),
				foam = w.a.clamp(0, 1),
				near = p.distance(cameraPosition),
				// 遠處一格像素裝不下細紋，淡掉才不會閃
				slope = w.gb
					.mul(1.5)
					.add(
						fine(p.xz)
							.mul(0.024 * chop)
							.mul(near.smoothstep(38, 8)),
					)
					.toVar(),
				n = vec3(slope.x.negate(), 1, slope.y.negate()).normalize(),
				eye = cameraPosition.sub(p).normalize(),
				facing = max(n.dot(eye), 0.02),
				mirror = float(0.02).add(facing.oneMinus().pow(5).mul(0.98)),
				back = eye.negate().reflect(n).toVar()
			// 光進水再出來走多長的路，就被吃掉多少
			const long = float(depth).div(facing.mul(0.75).add(0.25)),
				through = vec3(...murk)
					.mul(long)
					.negate()
					.exp()
			let light = vec3(...glow)
				.mul(back.y.smoothstep(-0.1, 1).mul(0.7).add(0.3))
				.mul(mirror.mul(6).min(1))
			for (const g of glints) {
				const hit = back
					.dot(
						vec3(...g.at)
							.sub(p)
							.normalize(),
					)
					.max(0)
				light = light.add(
					vec3(...g.color).mul(
						hit
							.pow(260 / g.wide)
							.mul(1.2)
							.add(hit.pow(26 / g.wide).mul(0.05)),
					),
				)
			}
			// 波面往眼睛這邊抬起來的那一側透出一點水色
			const lift = w.r
					.mul(5)
					.clamp(0, 1)
					.mul(vec3(0.03, 0.055, 0.06)),
				body = vec3(...deep)
					.mul(through.oneMinus())
					.add(lift)
			// 白沫：多的地方連成一片，少的地方剩一圈圈的花邊
			const q = p.xz.sub(
					vec2(...drift)
						.mul(fxTime)
						.mul(0.5),
				),
				lace = cloud(q.mul(2.6))
					.add(cloud(q.mul(6.1).add(3)).mul(0.6))
					.abs()
					.oneMinus(),
				grain = cloud(q.mul(13)).mul(0.5).add(0.5),
				white = lace
					.mul(0.62)
					.add(grain.mul(0.3))
					.smoothstep(foam.oneMinus().mul(0.95), foam.oneMinus().mul(0.95).add(0.3))
					.mul(foam.smoothstep(0.02, 0.3)),
				skin = mix(body.add(light), vec3(...froth).mul(grain.mul(0.5).add(0.6)), white.mul(0.9))
			if (!bed) return vec4(skin, 1)
			const hide = through.dot(vec3(0.3, 0.5, 0.2)).oneMinus()
			return vec4(skin, max(max(hide, mirror), white.mul(0.85)).clamp(0, 1))
		})()
		return m
	}
}
