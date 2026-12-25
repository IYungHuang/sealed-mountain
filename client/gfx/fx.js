// 特效網格：每種特效只有一份材質，各網格的參數放在 mesh.fx，繪製時才讀，不必為每個網格編譯著色器
import * as THREE from 'three/webgpu'
import {
	attribute,
	cameraProjectionMatrix,
	Fn,
	mix,
	modelViewMatrix,
	normalView,
	output,
	positionGeometry,
	positionViewDirection,
	sRGBTransferOETF,
	uniform,
	uv,
	varying,
	vec2,
	vec3,
	vec4,
} from 'three/tsl'
import * as shade from './fx.tsl.js'

/** 畫面時間（會被頓幀與慢動作影響），由 stage 推進 */
export const fxTime = uniform(0)

/** 讀取正在繪製的網格的 mesh.fx[name] */
const own = (name, init) =>
	uniform(init).onObjectUpdate(({ object }, self) => {
		const v = object.fx[name].value
		if (typeof v === 'number') return v
		self.value.copy(v)
	})
const num = (name) => own(name, 0)
const col = (name = 'uCol') => own(name, new THREE.Color())
const v3 = (name) => own(name, new THREE.Vector3())
const v4 = (name) => own(name, new THREE.Vector4())

/** 特效函式回傳顯示值；轉成線性並放大，亮心才會超過 1、進得了泛光 */
const glow = (c, gain = 1.7) => vec4(c.rgb.max(0).pow(2.2).mul(gain), c.a)

const billboard = () =>
	Fn(() => {
		const c = num('uRot').cos()
		const s = num('uRot').sin()
		const p = positionGeometry.xy.mul(num('uSize'))
		const mv = modelViewMatrix.mul(vec4(0, 0, 0, 1))
		const turned = vec2(p.x.mul(c).sub(p.y.mul(s)), p.x.mul(s).add(p.y.mul(c)))
		return cameraProjectionMatrix.mul(vec4(mv.xy.add(turned), mv.zw))
	})()

/** uA → uB 之間、永遠面向鏡頭的帶子；taper 是尾端寬度比例 */
const ribbon = (taper) => {
	const point = Fn(() => {
		const a = modelViewMatrix.mul(vec4(v3('uA'), 1)).xyz
		const b = modelViewMatrix.mul(vec4(v3('uB'), 1)).xyz
		const u = uv()
		const p = mix(a, b, u.x)
		const side = b.sub(a).cross(p.negate()).normalize()
		const w = u.x.mul(taper - 1).add(1)
		return p.add(side.mul(u.y.sub(0.5).mul(2).mul(num('uW')).mul(w)))
	})()
	return { vertex: cameraProjectionMatrix.mul(vec4(point, 1)), depth: varying(point.z.negate()) }
}

const solid = [normalView, positionViewDirection, positionGeometry]
const C = () => new THREE.Color()
const V = () => new THREE.Vector3()
const V4 = () => new THREE.Vector4()

/** 貼在地上的圖樣只有朝上那一面：鏡頭低到地面以下時才不會隔著地看到整片顏色 */
const FLAT = { side: THREE.FrontSide }

/** init：各參數的初值；make：回傳要套在材質上的節點與旗標 */
const KINDS = {
	slash: {
		init: { uHead: 0, uTail: 0, uFade: 1, uBody: 0, uSeed: 0, uCol: C, uHot: C },
		make: () => ({
			fragment: glow(
				shade.slash(
					uv(),
					fxTime,
					num('uHead'),
					num('uTail'),
					num('uFade'),
					num('uBody'),
					num('uSeed'),
					col(),
					col('uHot'),
				),
				1.7,
			),
		}),
	},
	shock: {
		init: { uK: 0, uSeed: 0, uCol: C },
		make: () => ({ fragment: glow(shade.shock(uv(), fxTime, num('uK'), num('uSeed'), col())) }),
	},
	star: {
		init: { uK: 0, uSize: 1, uRot: 0, uSeed: 0, uCol: C },
		make: () => ({
			vertex: billboard(),
			fragment: glow(shade.star(uv(), fxTime, num('uK'), num('uSeed'), col()), 1.9),
			depthTest: false,
		}),
	},
	beam: {
		init: { uA: V, uB: V, uW: 0.3, uK: 0, uThin: 0, uCol: C },
		make: () => {
			const r = ribbon(1)
			return {
				vertex: r.vertex,
				fragment: glow(shade.beam(uv(), r.depth, fxTime, num('uK'), num('uThin'), col()), 0.9),
			}
		},
	},
	mote: {
		init: { uSize: 0.3, uRot: 0, uLit: 0, uSeed: 0, uCol: C },
		make: () => ({
			vertex: billboard(),
			fragment: glow(shade.mote(uv(), fxTime, num('uLit'), num('uSeed'), col()), 1.4),
		}),
	},
	smoke: {
		init: { uSize: 1, uRot: 0, uK: 0, uSeed: 0, uCol: C },
		make: () => ({
			vertex: billboard(),
			fragment: glow(shade.smoke(uv(), fxTime, num('uK'), num('uSeed'), col()), 0.9),
		}),
	},
	frost: {
		init: { uK: 0, uSeed: 0, uCol: C },
		make: () => ({ fragment: glow(shade.frost(uv(), fxTime, num('uK'), num('uSeed'), col())) }),
	},
	comet: {
		init: { uA: V, uB: V, uW: 0.6, uSeed: 0, uCol: C },
		make: () => ({
			vertex: ribbon(0.35).vertex,
			fragment: glow(shade.comet(uv(), fxTime, num('uSeed'), col()), 1.3),
		}),
	},
	rock: {
		init: { uSeed: 0, uCol: C },
		make: () => ({
			fragment: glow(shade.rock(...solid, fxTime, num('uSeed'), col())),
			depthWrite: true,
			side: THREE.FrontSide,
		}),
	},
	hammer: {
		init: { uK: 0, uCol: C },
		make: () => ({
			fragment: glow(shade.hammer(...solid, fxTime, num('uK'), col())),
			depthWrite: true,
			side: THREE.FrontSide,
		}),
	},
	ghost: {
		init: { uA: 0, uCol: C },
		make: () => ({
			fragment: glow(shade.ghost(normalView, positionViewDirection, num('uA'), col()), 1.2),
			side: THREE.FrontSide,
		}),
	},
	// 地面圖樣
	threat: decal('threat', { uHot: 0 }, 2.0),
	crack: decal('crack', {}, 2.6),
	rune: decal('rune', {}, 1.6),
	plan: decal('plan', {}, 1.6),
	// 跟走位標記同一個圖樣，換成別的顏色
	waft: {
		init: { uOn: 0, uSize: () => new THREE.Vector3(1, 1, 0), uCol: C },
		make: () => {
			const mark = shade.plan(uv(), v3('uSize').xy, fxTime, num('uOn'))
			return {
				fragment: glow(vec4(col().mul(mark.r.max(mark.g).max(mark.b)), mark.a), 1.7),
				...FLAT,
			}
		},
	},
	tally: {
		init: { uOn: 0, uCount: 1, uBurn: 0 },
		make: () => ({
			fragment: glow(shade.tally(uv(), fxTime, num('uOn'), num('uCount'), num('uBurn')), 1.6),
			...FLAT,
		}),
	},
	pour: {
		init: { uHot: 0, uCol: C },
		make: () => ({ fragment: glow(shade.pour(uv(), fxTime, num('uHot'), col()), 1.8), ...FLAT }),
	},
	// 魔王兩個候選範圍：與規則共用同一份形狀，整片地面只畫一次
	zones: {
		init: { uA0: V4, uA1: V4, uB0: V4, uB1: V4, uOnA: 0, uOnB: 0, uHot: 0, uBoss: V, uBurn: V4 },
		make: () => ({
			fragment: glow(
				shade.zones(
					positionGeometry.xz,
					v3('uBoss').xz,
					v4('uA0'),
					v4('uA1'),
					v4('uB0'),
					v4('uB1'),
					fxTime,
					num('uOnA'),
					num('uOnB'),
					num('uHot'),
					v4('uBurn'),
				),
				2.0,
			),
			...FLAT,
		}),
	},
	// 選招選單的筆觸：畫在介面層，不經色調映射，顏色照原值輸出
	stroke: {
		init: {
			uTime: 0,
			uCol: C,
			uKind: 0,
			uR: 100,
			uA: 0,
			uSpan: 0.12,
			uHalf: 24,
			uDir: 1,
			uOn: 0,
			uShow: 0,
			uSeed: 0,
			uFade: 1,
			uW: 2,
			uFlash: 0,
		},
		make: () => {
			const p = positionGeometry
			const a = num('uA').sub(p.x.mul(num('uSpan')).mul(1.25))
			const r = num('uR').add(p.y.mul(num('uHalf')))
			const at = vec4(a.cos().mul(r).mul(num('uDir')), a.sin().mul(r), 0, 1)
			const c = shade.stroke(
				varying(vec2(p.x.mul(1.25), p.y.mul(num('uHalf')))),
				varying(num('uSpan').mul(num('uR'))),
				num('uTime'),
				num('uKind'),
				num('uOn'),
				num('uShow'),
				num('uSeed'),
				num('uFade'),
				num('uW'),
				num('uFlash'),
				col(),
			)
			return {
				vertex: cameraProjectionMatrix.mul(modelViewMatrix).mul(at),
				fragment: vec4(c.rgb.mul(c.a), c.a),
				depthTest: false,
			}
		},
	},
	// 選招環的引信，跟筆觸同一種弧形面片
	wick: {
		init: { uTime: 0, uCol: C, uR: 100, uSpan: 0.6, uHalf: 16, uDir: 1, uBurn: 0, uFade: 1 },
		make: () => {
			const p = positionGeometry
			const a = p.x.mul(num('uSpan')).mul(-1.1)
			const r = num('uR').add(p.y.mul(num('uHalf')))
			const at = vec4(a.cos().mul(r).mul(num('uDir')), a.sin().mul(r), 0, 1)
			const c = shade.wick(
				varying(vec2(p.x.mul(1.1), p.y.mul(num('uHalf')))),
				varying(num('uSpan').mul(num('uR'))),
				num('uTime'),
				num('uBurn'),
				num('uFade'),
				col(),
			)
			return {
				vertex: cameraProjectionMatrix.mul(modelViewMatrix).mul(at),
				fragment: vec4(c.rgb.mul(c.a), c.a),
				depthTest: false,
			}
		},
	},
}

function decal(name, init, gain) {
	return {
		init: { uOn: 0, uSize: () => new THREE.Vector3(1, 1, 0), ...init },
		make: () => {
			const rest = Object.keys(init).map(num)
			return {
				fragment: glow(shade[name](uv(), v3('uSize').xy, fxTime, num('uOn'), ...rest), gain),
				...FLAT,
			}
		},
	}
}

const materials = new Map()
/** 預乘混合：rgb 直接加亮、a 壓暗背景 */
function material(kind) {
	let m = materials.get(kind)
	if (m) return m
	const { vertex, fragment, ...flags } = KINDS[kind].make()
	m = new THREE.NodeMaterial()
	Object.assign(m, {
		name: 'fx-' + kind,
		transparent: true,
		depthWrite: false,
		side: THREE.DoubleSide,
		fog: false,
		lights: false,
		blending: THREE.CustomBlending,
		blendEquation: THREE.AddEquation,
		blendSrc: THREE.OneFactor,
		blendDst: THREE.OneMinusSrcAlphaFactor,
		...flags,
	})
	if (vertex) m.vertexNode = vertex
	m.fragmentNode = fragment
	materials.set(kind, m)
	return m
}

/** 掛上參數；over 可以是初值，也可以是要共用的 { value } */
export function dress(mesh, kind, over = {}) {
	mesh.material = material(kind)
	mesh.fx = {}
	for (const [k, init] of Object.entries(KINDS[kind].init)) {
		const o = over[k]
		mesh.fx[k] =
			o && typeof o === 'object' && 'value' in o
				? o
				: { value: o ?? (typeof init === 'function' ? init() : init) }
	}
	return mesh
}

export function fxMesh(geo, kind, order = 20, over) {
	const m = dress(new THREE.Mesh(geo), kind, over)
	m.frustumCulled = false
	m.visible = false
	m.renderOrder = order
	return m
}

/** 火花：速度方向拉長的亮絲，軌跡在 GPU 算 */
export function sparkMesh(geo, order) {
	const pos = attribute('aPos', 'vec3')
	const vel = attribute('aVel', 'vec3')
	const meta = attribute('aMeta', 'vec4') // 出生時間、壽命、粗細、重力
	const age = fxTime.sub(meta.x)
	const k = age.div(meta.y)
	const m = new THREE.NodeMaterial()
	Object.assign(m, {
		name: 'fx-spark',
		transparent: true,
		depthWrite: false,
		side: THREE.DoubleSide,
		fog: false,
		lights: false,
		blending: THREE.CustomBlending,
		blendSrc: THREE.OneFactor,
		blendDst: THREE.OneMinusSrcAlphaFactor,
	})
	m.vertexNode = Fn(() => {
		const slow = age.mul(-3.2).exp()
		const fall = meta.w.mul(age)
		const p = pos.add(vel.mul(slow.oneMinus().div(3.2))).sub(vec3(0, fall.mul(age), 0))
		const v = vel.mul(slow).sub(vec3(0, fall.mul(2), 0))
		const mv = modelViewMatrix.mul(vec4(p, 1))
		const vv = modelViewMatrix.mul(vec4(v, 0)).xy
		const speed = vv.length()
		const dir = vv.div(speed.max(0.001))
		const long = meta.z.mul(speed.mul(0.9).add(1)).mul(positionGeometry.y)
		const wide = meta.z.mul(k.mul(-0.5).add(1)).mul(positionGeometry.x)
		const at = mv.xy.add(dir.mul(long)).add(vec2(dir.y.negate(), dir.x).mul(wide))
		const alive = k.greaterThanEqual(0).and(k.lessThan(1))
		return alive.select(cameraProjectionMatrix.mul(vec4(at, mv.zw)), vec4(2, 2, 2, 1))
	})()
	m.fragmentNode = glow(
		shade.spark(varying(positionGeometry.xy), varying(k), varying(attribute('aCol', 'vec3'))),
		3.2,
	)
	const mesh = new THREE.Mesh(geo, m)
	mesh.frustumCulled = false
	mesh.renderOrder = order
	return mesh
}
