// 石板上的火、水、油、冰：直接畫在石材裡，才會跟著打光、有反射。game/ground.js 每幀寫入各塊的位置與濃度
import * as THREE from 'three/webgpu'
import { speckle, speckleFlat } from './grain.js'
import {
	cameraPosition,
	cameraViewMatrix,
	float,
	Fn,
	If,
	Loop,
	max,
	mix,
	normalViewGeometry,
	positionWorld,
	property,
	step,
	uniform,
	uniformArray,
	vec2,
	vec3,
	vec4,
} from 'three/tsl'
import { fxTime } from './fx.js'
import { cell } from './fx.tsl.js'

/** 同時畫得出幾塊：規則上限再加上正在消退的 */
export const SPOTS = 14
const blank = () => Array.from({ length: SPOTS }, () => new THREE.Vector4(0, 0, 0, 0))
/** 每塊的位置與半徑（舞台座標 x, y, z, r） */
export const spotAt = blank()
/** 每塊的濃度：水、油、冰、火 */
export const spotOf = blank()
/** 世界座標 → 舞台座標：石板是各自縮放旋轉過的複本，只能從世界座標換回來 */
export const toStage = uniform(new THREE.Matrix4())

/** 這一點上四種元素各有多濃。邊緣用雜訊推開，平均仍落在規則的半徑上 */
const soak = Fn(([p]) => {
	const at = uniformArray(spotAt, 'vec4')
	const of = uniformArray(spotOf, 'vec4')
	const wob = speckleFlat(p.xz.mul(1.6))
		.mul(0.2)
		.add(speckleFlat(p.xz.mul(5.5)).mul(0.07))
	const sum = vec4(0).toVar()
	Loop(SPOTS, ({ i }) => {
		const s = at.element(i)
		const deep = s.w.sub(p.xz.distance(s.xz)).add(wob)
		// 橋面與高台差一公尺半：只染自己那一層，連同石縫
		const layer = step(p.y.sub(s.y).abs(), 0.55)
		sum.assign(max(sum, of.element(i).mul(deep.smoothstep(-0.02, 0.17).mul(layer))))
	})
	return sum
})

/** 一個像素沾了什麼、長什麼樣。顏色那一步算好，其餘各步直接取用 */
const SOAKED = {
	color: property('vec3', 'soakColor'),
	rough: property('float', 'soakRough'),
	glow: property('vec3', 'soakGlow'),
	normal: property('vec3', 'soakNormal'),
	still: property('float', 'soakStill'),
	mirror: property('float', 'soakMirror'),
}

/** 把地面元素加進石材。dry、rough、normal：原本的顏色、粗糙度與表面起伏。元素很貴，乾的地方整段跳過 */
export function soakStone(m, dry, rough, normal = null) {
	const skin = normal ?? normalViewGeometry
	m.colorNode = Fn(() => {
		SOAKED.color.assign(dry)
		SOAKED.rough.assign(rough)
		SOAKED.glow.assign(vec3(0))
		SOAKED.normal.assign(skin)
		SOAKED.still.assign(0)
		SOAKED.mirror.assign(0)
		const p = toStage.mul(vec4(positionWorld, 1)).xyz.toVar()
		const s = soak(p).toVar()
		If(max(max(s.x, s.y), max(s.z, s.w)).greaterThan(0), () => drench(p.xz, s, rough))
		return vec4(SOAKED.color, 1)
	})()
	m.roughnessNode = SOAKED.rough
	m.emissiveNode = SOAKED.glow
	m.normalNode = SOAKED.normal
	// 反射沒有環境貼圖可用，由光照模型補上門的火光與天光
	m.ink.still = SOAKED.still
	m.ink.mirror = SOAKED.mirror
}

/** q：舞台上的位置；s：水、油、冰、火各有多濃 */
function drench(q, s, rough) {
	const dry = SOAKED.color.toVar()
	const [water, oil, ice, fire] = [s.x, s.y, s.z, s.w]
	const wet = max(water, oil).toVar()

	// 油膜：緩慢流動的虹彩，只有薄薄一層
	const swirl = speckle(vec3(q.mul(1.1), fxTime.mul(0.05)).add(speckleFlat(q.mul(1.9)).mul(0.8)))
	const film = mix(
		vec3(0.05, 0.022, 0.004),
		vec3(0.018, 0.012, 0.04),
		swirl.mul(9).sin().mul(0.5).add(0.5),
	).mul(swirl.mul(14).sin().smoothstep(0.1, 1))
	// 冰：龜裂的大塊，裂縫裡透著白，底下悶著霧
	const bent = q.add(speckleFlat(q.mul(2.4)).mul(0.18))
	const slab = cell(bent.mul(1.35))
	const chip = cell(bent.mul(3.6).add(5))
	const vein = slab.y
		.smoothstep(0, 0.07)
		.oneMinus()
		.add(chip.y.smoothstep(0, 0.09).oneMinus().mul(0.3))
	const haze = speckleFlat(q.mul(1.4).add(7)).mul(0.5).add(0.5)
	const frosty = mix(vec3(0.01, 0.06, 0.11), vec3(0.05, 0.16, 0.24), haze).add(
		vec3(0.1, 0.24, 0.3).mul(vein),
	)
	// 焦痕與餘燼：石頭燒黑，裂縫裡還紅著
	const char = cell(bent.mul(2.3).add(11))
	const crack = char.y.smoothstep(0, 0.2).oneMinus()
	const pulse = speckle(vec3(q.mul(1.5), fxTime.mul(0.7)))
		.add(0.55)
		.max(0.1)

	let c = mix(dry, dry.mul(0.12).add(vec3(0, 0.006, 0.016)), water)
	c = mix(c, vec3(0.003, 0.0025, 0.002), oil.mul(0.98))
	c = mix(c, frosty, ice.mul(0.94))
	c = mix(c, vec3(0.008, 0.006, 0.006), fire.mul(0.88))
	SOAKED.color.assign(c)
	SOAKED.rough.assign(mix(mix(float(rough), 0.16, wet), 0.22, ice))

	// 整座場景都泡在橘光裡，水和冰得自己帶一點冷色才認得出來
	const lap = speckle(vec3(q.mul(vec2(1.5, 3.2)), fxTime.mul(0.35)))
	const lip = (k) => k.mul(k.oneMinus()).mul(4)
	const chill = vec3(0.0, 0.009, 0.034)
		.add(vec3(0.006, 0.034, 0.06).mul(lap.smoothstep(0.18, 0.42)))
		.mul(water)
		.add(vec3(0.012, 0.05, 0.085).mul(lip(water)))
		.mul(ice.oneMinus())
	const sheen = film.mul(oil).add(vec3(0.075, 0.034, 0.006).mul(lip(oil)))
	const cold = vec3(0.001, 0.014, 0.026)
		.add(vec3(0.02, 0.07, 0.09).mul(vein))
		.mul(ice)
	const ember = vec3(1.1, 0.17, 0.018).mul(crack.mul(pulse).add(0.03)).mul(fire.pow(2))
	// 從俯視鏡頭看，隔著一層火光與霧，顏色要更濃才分得出是什麼
	const far = positionWorld.distance(cameraPosition).smoothstep(11, 19)
	SOAKED.glow.assign(
		ember
			.add(chill.mul(far.mul(3.4).add(1)))
			.add(sheen.mul(far.mul(1.6).add(1)))
			.add(cold.mul(far.mul(1.8).add(1))),
	)

	// 液體把石頭的起伏填平，只剩水面的波紋；油更稠，幾乎不動
	const t = fxTime
	const ripple = vec3(
		speckle(vec3(q.mul(3.4), t.mul(0.55))).mul(0.2),
		1,
		speckle(vec3(q.mul(3.4).add(19), t.mul(0.55))).mul(0.2),
	)
	const calm = vec3(swirl.mul(0.05), 1, swirl.mul(-0.05))
	const flat = mix(ripple, calm, oil.sub(water).clamp())
	const up = cameraViewMatrix.mul(vec4(flat, 0)).xyz.normalize()
	SOAKED.normal.assign(mix(SOAKED.normal, up, max(wet, ice.mul(0.75))).normalize())
	SOAKED.still.assign(max(wet, ice.mul(0.85)))
	SOAKED.mirror.assign(max(water, max(oil.mul(0.45), ice.mul(0.5))))
}
