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
	int,
	max,
	min,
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
		// 裂痕先畫，水與油才蓋得過去
		const c = crackAt(p).toVar()
		If(c.x.add(c.y).greaterThan(0.004), () => {
			// 剛裂開的斷口比踩舊的石面淺，縫裡是黑的
			const fresh = SOAKED.color.mul(1.4).add(vec3(0.1, 0.098, 0.1))
			SOAKED.color.assign(mix(SOAKED.color, fresh, c.y.mul(0.8)).mul(c.x.mul(-0.93).add(1)))
			SOAKED.rough.assign(mix(SOAKED.rough, 0.95, c.y))
			const lean = cameraViewMatrix.mul(vec4(c.z, 0, c.w, 0)).xyz
			SOAKED.normal.assign(SOAKED.normal.sub(lean).normalize())
		})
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

/** 同時留得住幾處裂痕；一處最多往幾個方向裂 */
export const SCARS = 6
export const ARMS = 5
/** 每處：劍孔在舞台的 x, y, z；w 是力已經跑出去多遠（公尺），負的是沒有 */
export const scarAt = Array.from({ length: SCARS }, () => new THREE.Vector4(0, -99, 0, -1))
/** 每條：裂到哪裡（舞台 x, z）、多寬（公尺，0 是沒有）、這一處還剩幾成深 */
export const scarArm = Array.from({ length: SCARS * ARMS }, () => new THREE.Vector4(0, 0, 0, 0))

/** 石頭被鈍物打裂：受力點一圈碎片，幾條越遠越細的長縫，縫邊再分岔。回傳 x 縫有多深、y 新斷口、zw 往哪邊斜 */
const crackAt = Fn(([p]) => {
	const at = uniformArray(scarAt, 'vec4'),
		arms = uniformArray(scarArm, 'vec4')
	const out = vec4(0).toVar()
	const q = p.xz
	Loop(SCARS, ({ i }) => {
		const s = at.element(i)
		const far = q.distance(s.xz).toVar()
		If(
			s.w
				.greaterThan(0)
				.and(far.lessThan(s.w.add(0.9)))
				.and(p.y.sub(s.y).abs().lessThan(0.55)),
			() => {
				const jag = vec2(speckleFlat(q.mul(3.1)), speckleFlat(q.mul(3.1).add(31)))
					.mul(0.13)
					.add(vec2(speckleFlat(q.mul(11)), speckleFlat(q.mul(11).add(17))).mul(0.032))
					.toVar()
				// 碎片的邊：大塊的不規則格子
				const chip = cell(q.add(jag.mul(1.5)).mul(5.4))
				// 縫有粗有細，有的地方沒裂開
				const gape = speckleFlat(q.mul(5.3).add(7)).mul(0.5).add(0.5)
				const seam = chip.y
					.smoothstep(0.03, gape.mul(0.2).add(0.05))
					.oneMinus()
					.mul(gape.smoothstep(0.12, 0.42))
					.toVar()
				const deep = arms.element(i.mul(ARMS)).w
				// 劍孔：外圈一片片翹起來，中間往下陷
				const bowl = far
					.add(jag.x.mul(2.2))
					.smoothstep(0.22, 0.62)
					.oneMinus()
					.mul(s.w.smoothstep(0, 0.4))
				const pit = far.add(jag.y).smoothstep(0.05, 0.15).oneMinus()
				const down = q.sub(s.xz).div(far.max(0.02))
				out.assign(
					max(
						out,
						vec4(
							max(seam.mul(bowl), pit).mul(deep),
							bowl.mul(chip.x.mul(0.5).add(0.5)).mul(deep),
							0,
							0,
						),
					),
				)
				out.zw.addAssign(down.mul(bowl.mul(bowl.oneMinus()).mul(2.2)).mul(deep))
				// 要另外取名，不然會蓋掉外圈的 i
				Loop({ start: int(0), end: int(ARMS), name: 'k' }, ({ k }) => {
					const arm = arms.element(i.mul(ARMS).add(k))
					If(arm.z.greaterThan(0), () => {
						const run = arm.xy.sub(s.xz)
						const long = run.length().max(0.01)
						const way = run.div(long)
						const d = q.sub(s.xz)
						const t = d.dot(way).toVar()
						const lat = d
							.dot(vec2(way.y.negate(), way.x))
							.add(jag.x.mul(1.7).mul(t.smoothstep(0, 0.5)))
							.toVar()
						// 力跑到哪，縫就開到哪
						const open = t
							.smoothstep(-0.05, 0.05)
							.mul(t.sub(min(s.w, long)).smoothstep(-0.12, 0).oneMinus())
						const wide = arm.z.mul(t.div(long).mul(-0.6).add(1)).toVar()
						const core = lat.abs().div(wide).smoothstep(0.35, 1).oneMinus()
						const lip = lat.abs().div(wide).smoothstep(1, 3.8).oneMinus()
						// 分岔：貼著主縫的碎格邊
						const twig = seam
							.mul(lat.abs().div(wide.mul(5.5)).smoothstep(0.3, 1).oneMinus())
							.mul(0.7)
						out.x.assign(max(out.x, max(core, twig).mul(open).mul(arm.w)))
						out.y.assign(max(out.y, lip.mul(open).mul(arm.w)))
						const tip = vec2(way.y.negate(), way.x)
							.mul(lat.sign())
							.mul(lip.sub(core))
							.mul(open)
							.mul(arm.w)
						out.zw.addAssign(tip.mul(0.9))
					})
				})
			},
		)
	})
	return out
})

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
