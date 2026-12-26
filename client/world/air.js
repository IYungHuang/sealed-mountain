// 空氣裡的東西：懸浮的塵、貼著地的微霧。每一種是一個 AirLayer，場景在 World.airs 列出要哪幾種；全部在著色器裡動。
import * as THREE from 'three/webgpu'
import {
	attribute,
	cameraProjectionMatrix,
	float,
	Fn,
	modelViewMatrix,
	positionGeometry,
	positionWorld,
	uniform,
	varying,
	vec2,
	vec3,
	vec4,
} from 'three/tsl'
import { cloud } from '../gfx/cloud.js'
import { fxTime } from '../gfx/fx.js'
import { skyShade } from '../gfx/matter/skyShade.js'
import { additive } from './world.js'

/** 空氣被風帶走了多遠（公尺，一直累加）；沒風的場景永遠是 0。由 set/wind.js 的 AirDrift 推 */
export const drift = uniform(new THREE.Vector3())

/** 正在吹的風：xz 是方向，y 是多強 0～1。沒風的場景是 0 */
export const gale = uniform(new THREE.Vector3())

/** 一道從 from 照到 to 的光柱（世界座標），r 是半徑 */
export class Beam {
	constructor({ from, to, r = 1.4, gain = 1 }) {
		this.to = new THREE.Vector3(...to)
		this.dir = new THREE.Vector3(...from).sub(this.to).normalize()
		this.r = r
		this.gain = gain
	}
	/** p 在光柱裡多少 0～1（TSL 節點） */
	at(p) {
		const way = p.sub(vec3(...this.to))
		const dir = vec3(...this.dir)
		const off = way.sub(dir.mul(way.dot(dir))).length()
		return off
			.smoothstep(this.r * 0.35, this.r)
			.oneMinus()
			.mul(this.gain)
	}
}
/** 從天上照下來的光柱：有東西飛過上空，這一道就跟著斷 */
export class SkyBeam extends Beam {
	at(p) {
		return super.at(p).mul(skyShade.over(p))
	}
}
/** 主光只從幾道縫漏進來：照到的地方全亮，其他地方剩 dim。over：漏進來之前被天上的東西擋掉多少，見 SkyBeam。邊緣有岩縫的缺口，不是乾淨的圓 */
export function leaking(color, power, beams, dim, over = float(1)) {
	const p = positionWorld
	const ragged = cloud(p.xz.add(p.y.mul(0.6)).mul(1.3)).mul(0.7)
	const c = new THREE.Color(color).multiplyScalar(power)
	return vec3(c.r, c.g, c.b).mul(
		lit(beams, p.add(ragged))
			.min(1)
			.mul(1 - dim)
			.add(over.mul(dim)),
	)
}
const lit = (beams, p) => beams.reduce((sum, b) => sum.add(b.at(p)), float(0))

/** 四個角的面片，實例化 */
function sheets(count, name, make, size) {
	const geo = new THREE.InstancedBufferGeometry()
	geo.setAttribute(
		'position',
		new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
	)
	geo.setIndex([0, 1, 2, 0, 2, 3])
	const data = new Float32Array(count * size)
	for (let i = 0; i < count; i++) data.set(make(i), i * size)
	geo.setAttribute(name, new THREE.InstancedBufferAttribute(data, size))
	geo.instanceCount = count
	return geo
}

export class AirLayer {
	name = ''
	order = 4
	constructor() {
		if (new.target === AirLayer) throw new Error('AirLayer 是抽象的')
	}
	/** 回傳 { geo, material } */
	make() {
		throw new Error('AirLayer.make 要由子類別實作')
	}
	build() {
		const { geo, material } = this.make()
		material.name = this.name
		const mesh = new THREE.Mesh(geo, material)
		mesh.frustumCulled = false
		mesh.renderOrder = this.order
		return mesh
	}
}

/** 懸浮的塵：慢慢飄，進到光柱裡才亮；離鏡頭近的幾顆失焦成一團柔光 */
export class Dust extends AirLayer {
	name = 'dust'
	/** box：[x0, y0, z0, x1, y1, z1]；faint：光柱外還看得見多少 */
	constructor({ count, box, color, beams = [], gain = 1, faint = 0.08, size = 1 }) {
		super()
		Object.assign(this, { count, box, color, beams, gain, faint, size })
	}
	make() {
		const [x0, y0, z0, x1, y1, z1] = this.box
		const geo = sheets(this.count, 'aSeed', () => [0, 0, 0, 0].map(() => Math.random()), 4)
		const s = attribute('aSeed', 'vec4')
		const m = additive(new THREE.NodeMaterial())
		const t = fxTime.add(s.w.mul(200))
		const wander = vec3(
			t.mul(0.11).sin().mul(0.7).add(t.mul(0.31).sin().mul(0.16)),
			t.mul(0.17).cos().mul(0.22),
			t.mul(0.09).cos().mul(0.7).add(t.mul(0.27).cos().mul(0.16)),
		)
		// 很慢地往下落，落到底從頭來過
		const fall = s.y.sub(fxTime.mul(s.w.mul(0.006).add(0.004))).fract()
		const at = vec3(
			// 被風帶出去的從另一頭回來
			s.x
				.add(drift.x.div(x1 - x0))
				.fract()
				.mul(x1 - x0)
				.add(x0),
			fall.mul(y1 - y0).add(y0),
			s.z
				.add(drift.z.div(z1 - z0))
				.fract()
				.mul(z1 - z0)
				.add(z0),
		).add(wander)
		const mv = modelViewMatrix.mul(vec4(at, 1))
		const away = mv.z.negate()
		const blur = away.smoothstep(1.2, 5).oneMinus()
		m.vertexNode = Fn(() => {
			const r = s.w.pow(3).mul(0.017).add(0.007).mul(this.size).mul(blur.mul(2.6).add(1))
			return cameraProjectionMatrix.mul(vec4(mv.xy.add(positionGeometry.xy.mul(r)), mv.zw))
		})()
		// 翻身的時候閃一下
		const glint = t.mul(s.x.mul(1.6).add(0.7)).sin().mul(0.5).add(0.5).pow(3).mul(0.8).add(0.35)
		const seen = fall
			.smoothstep(0, 0.1)
			.mul(fall.smoothstep(0.9, 1).oneMinus())
			.mul(away.smoothstep(0.5, 1.6))
			.div(blur.mul(16).add(1))
		const bright = varying(
			lit(this.beams, at).min(1.4).add(this.faint).mul(glint).mul(seen).mul(this.gain),
		)
		const d = varying(positionGeometry.xy).length()
		m.fragmentNode = vec4(
			vec3(...this.color)
				.mul(d.mul(d).mul(-3).exp())
				.mul(bright),
			0,
		)
		return { geo, material: m }
	}
}

/** 微霧：一團團低低的薄霧慢慢流過去；光柱照到的地方亮一點。離鏡頭太近的先散掉，不會糊住人 */
export class Mist extends AirLayer {
	name = 'mist'
	order = 3
	/** banks：[x, y, z, 半寬, 半高]；thick：最濃多不透明 */
	constructor({ banks, color, glow = [0, 0, 0], beams = [], thick = 0.2, flow = 0.05 }) {
		super()
		Object.assign(this, { banks, color, glow, beams, thick, flow })
	}
	make() {
		const { banks } = this
		const geo = sheets(banks.length, 'aAt', (i) => [...banks[i].slice(0, 3), i * 7.31], 4)
		geo.setAttribute(
			'aSize',
			new THREE.InstancedBufferAttribute(new Float32Array(banks.flatMap((b) => b.slice(3, 5))), 2),
		)
		const A = attribute('aAt', 'vec4'),
			Z = attribute('aSize', 'vec2'),
			p = positionGeometry
		const m = additive(new THREE.NodeMaterial())
		const slide = fxTime.mul(this.flow).add(A.w).sin().mul(0.8)
		const root = modelViewMatrix.mul(vec4(A.xyz.add(vec3(slide, 0, 0)), 1))
		m.vertexNode = Fn(() => {
			const up = modelViewMatrix.mul(vec4(0, 1, 0, 0)).xyz
			const side = up.cross(root.xyz).normalize()
			return cameraProjectionMatrix.mul(
				vec4(root.xyz.add(side.mul(p.x.mul(Z.x))).add(up.mul(p.y.add(1).mul(Z.y))), 1),
			)
		})()
		const q = varying(p.xy),
			seed = varying(A.w),
			near = varying(root.z.negate().smoothstep(3.5, 8)),
			sun = varying(lit(this.beams, A.xyz).min(1))
		const s = vec2(q.x.mul(1.5).add(seed).sub(fxTime.mul(this.flow)), q.y.mul(0.9).add(seed))
		const puff = cloud(s.mul(1.3))
			.mul(0.6)
			.add(cloud(s.mul(2.9).add(fxTime.mul(0.03))).mul(0.3))
		const a = q.x
			.abs()
			.smoothstep(0.2, 1)
			.oneMinus()
			.mul(q.y.smoothstep(-1, -0.6))
			.mul(q.y.smoothstep(-0.35, 0.95).oneMinus())
			.mul(puff.add(0.55).clamp(0, 1))
			.mul(near)
			.mul(this.thick)
		m.fragmentNode = vec4(
			vec3(...this.color)
				.add(vec3(...this.glow).mul(sun))
				.mul(a),
			a,
		)
		return { geo, material: m }
	}
}

/** 光柱：沿著光的方向立一片，永遠側身對著鏡頭；裡面的灰在流動 */
export class Shaft extends AirLayer {
	name = 'shaft'
	order = 3
	/** tall：從地面往上看得見多長 */
	constructor({ beams, color, tall = 11, gain = 1 }) {
		super()
		Object.assign(this, { beams, color, tall, gain })
	}
	make() {
		const { beams, tall } = this
		const geo = sheets(beams.length, 'aTo', (i) => [...beams[i].to.toArray(), i * 5.3], 4)
		const add = (name, size, make) =>
			geo.setAttribute(
				name,
				new THREE.InstancedBufferAttribute(new Float32Array(beams.flatMap(make)), size),
			)
		add('aDir', 3, (b) => b.dir.toArray())
		add('aWide', 2, (b) => [b.r, b.gain])
		const A = attribute('aTo', 'vec4'),
			W = attribute('aWide', 'vec2'),
			p = positionGeometry
		const m = additive(new THREE.NodeMaterial())
		const along = p.y.add(1).mul(0.5)
		const spine = modelViewMatrix.mul(
			vec4(A.xyz.add(attribute('aDir', 'vec3').mul(along.mul(tall))), 1),
		)
		m.vertexNode = Fn(() => {
			const axis = modelViewMatrix.mul(vec4(attribute('aDir', 'vec3'), 0)).xyz
			const side = axis.cross(spine.xyz).normalize()
			return cameraProjectionMatrix.mul(vec4(spine.xyz.add(side.mul(p.x.mul(W.x).mul(1.15))), 1))
		})()
		const q = varying(p.xy),
			k = varying(along),
			seed = varying(A.w),
			near = varying(spine.z.negate().smoothstep(2.5, 7)),
			strong = varying(W.y)
		// 一條條直的亮紋，裡面的灰慢慢往下沉
		const streak = cloud(vec2(q.x.mul(2.6).add(seed), k.mul(0.5)))
			.mul(0.45)
			.add(0.6)
		const smoke = cloud(vec2(q.x.mul(1.4).add(seed), k.mul(5).add(fxTime.mul(0.05))))
			.mul(0.35)
			.add(0.75)
		const a = q.x
			.abs()
			.smoothstep(0.1, 1)
			.oneMinus()
			.mul(k.smoothstep(0, 0.12))
			.mul(k.smoothstep(0.45, 1).oneMinus())
			.mul(streak)
			.mul(smoke)
			.mul(near)
			.mul(strong)
			.mul(this.gain)
		m.fragmentNode = vec4(vec3(...this.color).mul(a.max(0)), 0)
		return { geo, material: m }
	}
}

/** 風的線條：一絲絲順著風掠過，吹得越強越長越亮；沒風就看不到 */
export class Streaks extends AirLayer {
	name = 'streaks'
	order = 5
	/** box：[x0, y0, z0, x1, y1, z1]；reach：吹一趟走多遠（公尺） */
	constructor({ count, box, color, reach = 14 }) {
		super()
		Object.assign(this, { count, box, color, reach })
	}
	make() {
		const [x0, y0, z0, x1, y1, z1] = this.box
		const geo = sheets(this.count, 'aSeed', () => [0, 0, 0, 0].map(() => Math.random()), 4)
		const s = attribute('aSeed', 'vec4'),
			p = positionGeometry
		const m = additive(new THREE.NodeMaterial())
		const way = vec3(gale.x, 0, gale.z)
		const life = fxTime.mul(s.w.mul(0.3).add(0.75)).add(s.x.mul(17)).fract()
		const mid = vec3(
			s.x.mul(x1 - x0).add(x0),
			s.y
				.mul(y1 - y0)
				.add(y0)
				.add(life.mul(5).add(s.w.mul(9)).sin().mul(0.18)),
			s.z.mul(z1 - z0).add(z0),
		).add(way.mul(life.sub(0.5).mul(this.reach)))
		const long = gale.y.mul(1.1).add(0.25)
		const spot = mid.add(way.mul(p.x.mul(long)))
		m.vertexNode = Fn(() => {
			const at = modelViewMatrix.mul(vec4(spot, 1)),
				axis = modelViewMatrix.mul(vec4(way.add(vec3(0.0001, 0, 0)), 0)).xyz,
				side = axis.cross(at.xyz).normalize()
			return cameraProjectionMatrix.mul(vec4(at.xyz.add(side.mul(p.y.mul(0.014))), 1))
		})()
		const q = varying(p.xy),
			bright = varying(life.mul(Math.PI).sin().mul(gale.y).mul(s.w.mul(0.7).add(0.3)))
		m.fragmentNode = vec4(
			vec3(...this.color)
				.mul(q.x.abs().smoothstep(0.1, 1).oneMinus())
				.mul(q.y.abs().oneMinus())
				.mul(bright),
			0,
		)
		return { geo, material: m }
	}
}
