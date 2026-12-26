// 風格化材質：分階明暗、筆觸狀的明暗交界、壓平雜訊的底色、乾淨的高光與輪廓光。角色、魔王、場景全部用它
import * as THREE from 'three/webgpu'
import { speckle } from './grain.js'
import { soakStone } from './ground.js'
import { plankFrame } from './matter/plank.js'
import { age } from './matter/aging.js'
import { bounced } from './matter/bounce.js'
import { LIT } from './matter/light.js'
import { skyShade } from './matter/skyShade.js'
import { wearDown } from './matter/worn.js'
import {
	BRDF_GGX,
	BRDF_Lambert,
	diffuseColor,
	float,
	Fn,
	luminance,
	materialColor,
	materialOpacity,
	materialRoughness,
	metalness,
	mix,
	modelScale,
	normalView,
	normalViewGeometry,
	normalWorld,
	positionGeometry,
	positionViewDirection,
	positionWorld,
	property,
	reflectVector,
	roughness,
	smoothstep,
	specularColorBlended,
	specularF90,
	texture,
	uniform,
	uv,
	vec3,
	vec4,
	vertexColor,
} from 'three/tsl'

/** 輪廓光從門縫的方向來 */
const TO_FIRE = LIT.fireDir
const FIRE_RIM = LIT.fireRim
const COLD_RIM = LIT.coldRim
/** 還沉得住氣時的眼睛：石灰灰裡的一點餘溫 */
const EMBERS = vec3(0.42, 0.34, 0.24)

/** 這個像素的掃描紋理有多亮 -1～1。算顏色時寫好，打光時取用 */
const GRIT = property('float', 'skinGrit')

class InkLighting extends THREE.LightingModel {
	constructor(ink) {
		super()
		this.ink = ink
	}

	start(builder) {
		// 筆觸：沿模型表面拉長的雜訊，把明暗交界推成一筆一筆的邊
		const p = positionGeometry.mul(this.ink.brush)
		// 有掃描紋理的照石紋、木紋碎開；圓滑的雜訊會在受光面上留下迷彩一樣的斑
		this.stroke = (
			this.ink.grit
				? GRIT.mul(0.26)
				: speckle(p.mul(vec3(1.6, 0.55, 1.6)))
						.mul(0.6)
						.add(speckle(p.mul(3.1)).mul(0.25))
		).toVar()
		super.start(builder)
	}

	direct({ lightDirection, lightColor, reflectedLight }) {
		const nl = normalView.dot(lightDirection).toVar()
		const x = nl.add(this.stroke.mul(0.16)).toVar()
		// 三階：交界、主要受光面、最亮的面
		const steps = smoothstep(0.02, 0.13, x)
			.mul(0.42)
			.add(smoothstep(0.34, 0.47, x).mul(0.33))
			.add(smoothstep(0.7, 0.84, x).mul(0.25))
		// 坑坑疤疤的石頭照三階切會變成一塊塊硬邊的色斑：讓明暗順著凹凸走，只留一點分階
		const tone = this.ink.grit ? mix(x.clamp().pow(0.85), steps, 0.22) : steps
		const diffuse = diffuseColor.rgb.mul(metalness.mul(0.55).oneMinus())
		reflectedLight.directDiffuse.addAssign(
			BRDF_Lambert({ diffuseColor: diffuse }).mul(lightColor).mul(tone),
		)
		const spec = BRDF_GGX({ lightDirection, f0: specularColorBlended, f90: specularF90, roughness })
			.mul(nl.clamp())
			.toVar()
		const s = luminance(spec)
		reflectedLight.directSpecular.addAssign(
			spec
				.min(4)
				.mul(lightColor)
				// 粗糙的石木沒有一片片切開的高光，只在凸起處微微發亮
				.mul(
					this.ink.grit
						? smoothstep(0, 0.6, s).mul(0.5)
						: smoothstep(0.05, 0.16, s.add(this.stroke.mul(0.05))),
				)
				// 平的水面會把整片主光反進鏡頭：不要這道高光，形狀交給下面的倒影
				.mul(this.ink.still ? this.ink.still.oneMinus() : 1),
		)
	}

	indirect(builder) {
		const { irradiance, reflectedLight, ambientOcclusion } = builder.context
		const base = diffuseColor.rgb
		reflectedLight.indirectDiffuse.addAssign(
			irradiance
				.add(bounced())
				.mul(skyShade.veil(positionWorld))
				.mul(BRDF_Lambert({ diffuseColor: base }))
				.mul(ambientOcclusion),
		)
		// 輪廓光：背光那側是火，另一側是冷光
		// 老化的石木表面坑坑疤疤：輪廓照原本的形狀算，不然每個小坑都描一圈白邊
		const facing = this.ink.pitted ? normalViewGeometry : normalView
		const edge = facing.dot(positionViewDirection).clamp().oneMinus()
		const band = smoothstep(0.6, 0.8, edge.add(this.stroke.mul(0.12)))
		const fire = normalWorld.dot(TO_FIRE).smoothstep(-0.3, 0.45)
		const cold = normalWorld.dot(LIT.coldDir).smoothstep(0.2, 0.9)
		const rim = FIRE_RIM.mul(fire.mul(2.2)).add(COLD_RIM.mul(cold.mul(0.5)))
		reflectedLight.indirectSpecular.addAssign(
			rim
				.mul(band)
				.mul(base.mul(0.75).add(0.1))
				.mul(this.ink.rim)
				.mul(this.ink.still ? this.ink.still.mul(0.9).oneMinus() : 1),
		)
		if (this.ink.hit)
			reflectedLight.indirectSpecular.addAssign(
				this.ink.hit.mul(band.mul(1.1).add(edge.pow(4).mul(0.15))),
			)
		// 金屬沒有環境貼圖也要有東西可反射：上冷下暖的兩段漸層
		const up = reflectVector.y
		const env = mix(
			vec3(0.34, 0.1, 0.03),
			vec3(0.1, 0.17, 0.34),
			smoothstep(-0.25, 0.35, up.add(this.stroke.mul(0.2))),
		)
		reflectedLight.indirectSpecular.addAssign(
			env.mul(specularColorBlended).mul(roughness.oneMinus()).mul(0.9),
		)
		// 水、油、冰：倒映門縫的火與上方的冷光，越斜著看越亮
		if (this.ink.mirror) {
			const gate = reflectVector
				.dot(LIT.gateDir)
				.smoothstep(0.86, 0.99)
				.mul(reflectVector.x.abs().sub(0.13).abs().smoothstep(0.02, 0.11).oneMinus().add(0.12))
			const sky = mix(vec3(0.012, 0.022, 0.05), vec3(0.016, 0.045, 0.1), up.smoothstep(0.1, 0.95))
			const graze = edge.pow(3).mul(0.75).add(0.25)
			reflectedLight.indirectSpecular.addAssign(
				sky
					.add(vec3(0.75, 0.2, 0.035).mul(gate))
					.mul(graze)
					.mul(this.ink.mirror),
			)
		}
	}
}

// 命中時整圈輪廓亮起的顏色；stage.js 每幀寫入
export const makeHitLight = () => uniform(new THREE.Color(0, 0, 0))
export const hitLight = makeHitLight()
/** 會隨情緒變色的自發光 */
export const makeEmber = (origin = [0, 0, 0]) => ({
	origin: uniform(new THREE.Vector3(...origin)),
	color: uniform(new THREE.Color(1, 1, 1)),
	power: uniform(1),
	reach: uniform(0),
})

/** 悶燒：貼圖的 b 是裡面、r 是表面裂縫；亮多少由 game/smolder.ts 寫入 */
export const makeSmolder = (color, origin) => ({
	origin: uniform(new THREE.Vector3(...origin)),
	color: uniform(new THREE.Color(color)),
	core: uniform(0),
	cracks: uniform(0),
	reach: uniform(0),
})

export class InkMaterial extends THREE.MeshStandardNodeMaterial {
	static get type() {
		return 'InkMaterial'
	}
	constructor(ink = {}) {
		super()
		this.ink = { brush: 5, rim: 1, ...ink }
	}
	setupLightingModel() {
		return new InkLighting(this.ink)
	}
	setupEnvironment() {
		return null
	}
	clone() {
		const m = new InkMaterial(this.ink).copy(this)
		m.ink = this.ink
		return m
	}
}

/** 沒有貼圖的東西用算的粗糙：大片的髒、細的織紋。用擺姿勢之前的位置，動起來才不會游移 */
function coarse(grain) {
	const p = positionGeometry
	const dirt = speckle(p.mul(2.6)).mul(0.5).add(0.5).smoothstep(0.25, 0.8)
	const weave = speckle(p.mul(vec3(46, 46, 46))).mul(0.6)
	const streak = speckle(p.mul(vec3(15, 9, 15))).mul(0.5)
	return float(1)
		.sub(dirt.mul(grain * 0.75))
		.add(weave.add(streak).mul(grain * 0.8))
		.clamp(0.15, 1.5)
}

/** 模型的老化。大小不一的模型先換成公尺，坑疤才不會跟著縮放 */
export function weather(m, color, aged, alpha = 1) {
	m.userData.grained = aged.some((a) => a.directed)
	const old = age({ color, rough: materialRoughness }, aged, positionGeometry.mul(modelScale))
	if (old.cover) {
		m.opacityNode = materialOpacity.mul(old.cover)
		m.alphaTest = 0.3
	}
	m.colorNode = vec4(gritty(m, old.color, old.grit), alpha)
	if (!old.normal) return
	m.roughnessNode = old.rough
	m.normalNode = old.normal
	m.ink.pitted = true
}

/**
 * 把 glTF 材質換成風格化版本。
 * flat：底色有多平（取較模糊的 mip，等於把貼圖重新塗成大色塊）；tint：壓向的色調；glow：藍光部位（眼睛、杖頭）自發光；flare：{ color, crest, lining } 一組 uniform，照自發光貼圖的 r、g 亮起；ember：makeEmber() 的一組 uniform，自發光從 origin 往外燒成別的顏色；smolder：makeSmolder() 的一組 uniform，要跟 ember 一起給；grain：沒有貼圖的模型表面有多粗（0～1）；aged：放久了怎麼老，見 matter/aging.js
 */
export function toInk(
	src,
	{
		flat = 0.6,
		sat = 1,
		tint = null,
		tintBy = 0,
		gain = 1,
		glow = 0,
		ember = null,
		flare = null,
		bump = true,
		metal = 0.6,
		smolder = null,
		grain = 0,
		aged = [],
		...ink
	} = {},
) {
	const m = new InkMaterial(ink)
	m.name = src.name
	for (const k of ['normalMap', 'roughnessMap', 'metalnessMap']) m[k] = src[k] || null
	// 細顆粒的法線貼圖碰上分階明暗會變成織布紋，大塊岩石不用
	if (!bump) m.normalMap = null
	m.normalScale.copy(src.normalScale)
	m.side = src.side
	m.vertexColors = src.vertexColors
	m.roughness = Math.max(0.42, src.roughness)
	m.metalness = Math.min(metal, src.metalness)
	if (!src.map) {
		m.color.copy(src.color)
		if (grain) m.colorNode = materialColor.mul(coarse(grain))
		if (aged.length) {
			// 頂點色本來是材質最後才乘上去的：先乘好，鏽與灰才是該有的顏色
			const base = (m.colorNode ?? materialColor).rgb
			weather(m, src.vertexColors ? base.mul(vertexColor().rgb) : base, aged)
			m.vertexColors = false
		}
		return m
	}
	m.map = src.map
	const sharp = texture(src.map, uv())
	const soft = texture(src.map, uv()).bias(3)
	const paint = mix(sharp, soft, flat).rgb.toVar()
	const lum = luminance(paint)
	// 拉開明暗：暗處更暗，中間調留住
	let c = mix(vec3(lum), paint, sat).mul(smoothstep(-0.05, 0.3, lum).mul(0.6).add(0.55))
	if (tint) c = mix(c, vec3(new THREE.Color(tint)).mul(lum.mul(1.5)), tintBy)
	// 貼花：透明的地方要照樣透明，不然會變成一整塊黑
	const decal = src.transparent || src.alphaTest > 0
	weather(m, c.max(0).mul(gain), aged, decal ? sharp.a : 1)
	if (decal) m.alphaHash = true
	if (glow) {
		// 有發光貼圖的模型照貼圖：r 是受熱才亮的裂紋，g 是一直亮著的眼睛；沒有的看哪裡是藍的
		const mask = ember && src.emissiveMap ? texture(src.emissiveMap, uv()) : null
		const blue = mask || sharp.b.sub(sharp.r).smoothstep(0.12, 0.42)
		let shine = sharp.rgb.mul(vec3(0.5, 0.9, 1.25))
		if (ember) {
			// 貼圖只留明暗，顏色交給情緒；離源頭多遠用擺姿勢之前的位置算，動作不會讓它亂跑
			const lit = positionGeometry
				.distance(ember.origin)
				.smoothstep(ember.reach.mul(0.8), ember.reach.add(0.001))
				.oneMinus()
			if (mask) {
				const hot = ember.color.mul(ember.power)
				const eyes = mix(EMBERS, hot, ember.reach.smoothstep(0, 0.2)).mul(mask.g)
				shine = eyes.add(hot.mul(mask.r).mul(lit).mul(0.5))
				if (smolder) {
					// 越靠近破口越亮，邊緣慢慢淡掉
					const near = positionGeometry
						.distance(smolder.origin)
						.div(smolder.reach.max(0.001))
						.smoothstep(0.35, 1)
						.oneMinus()
					const heat = mask.b.mul(smolder.core).add(mask.r.mul(near).mul(smolder.cracks))
					shine = shine.add(smolder.color.mul(heat))
				}
			} else shine = mix(shine, ember.color.mul(luminance(sharp.rgb)).mul(ember.power), lit)
		}
		if (mask) m.emissiveMap = src.emissiveMap
		m.emissiveNode = (mask ? shine : shine.mul(blue)).mul(glow)
	}
	if (flare && src.emissiveMap) {
		const mask = texture(src.emissiveMap, uv())
		m.emissiveMap = src.emissiveMap
		m.emissiveNode = flare.color.mul(mask.r.mul(flare.crest).add(mask.g.mul(flare.lining)))
	}
	return m
}

/** 把整個模型換成風格化材質；同一份來源材質只轉一次 */
export function inkModel(root, opts) {
	const done = new Map()
	root.traverse((o) => {
		if (!o.isMesh) return
		const swap = (m) => {
			if (!done.has(m)) done.set(m, toInk(m, opts))
			return done.get(m)
		}
		o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material)
		o.castShadow = o.receiveShadow = true
	})
	return root
}

/** 記下紋理的明暗給打光用；顏色照舊 */
function gritty(m, color, grit) {
	if (!grit) return color
	m.ink.grit = true
	return Fn(() => {
		GRIT.assign(grit)
		return color
	})()
}

/** 把算好的樣子交給材質。soaks：吃不吃地上的元素 */
function finish(m, { color, rough }, { normal, grit }, soaks) {
	m.ink.pitted = !!normal
	color = gritty(m, color, grit)
	if (soaks) return soakStone(m, color, rough, normal)
	m.colorNode = vec4(color, 1)
	m.roughnessNode = rough
	if (normal) m.normalNode = normal
}

/** 石材：沒有貼圖，色塊、筆觸與磨白的邊全用算的。頂點色 r 深淺、g 到石縫距離、b 離頂面深度 */
/** dry：牆與柱子不會濕也不會燒，省掉整套地面元素的運算 */
/** dry：不吃地上的元素。tone：這座山的石頭偏什麼顏色（倍率） */
/** usage：地面用過的痕跡 { wears, box }，見 matter/worn.js；aged：這種石頭怎麼老，見 matter/aging.js */
export function stoneMaterial(seen, dry = false, tone = [1, 1, 1], usage = null, aged = []) {
	const m = new InkMaterial({ brush: 1.6, rim: 0.8 })
	m.roughness = 0.56
	m.metalness = 0
	const p = positionGeometry
	const wash = speckle(p.mul(vec3(1.1, 2.2, 1.1)))
		.mul(0.5)
		.add(0.5)
	// 會老化的石頭有自己的坑疤，不再疊一層圓麻點
	const fleck = aged.length ? float(0) : speckle(p.mul(7.5)).smoothstep(0.18, 0.3)
	const base = mix(
		vec3(0.032, 0.038, 0.058),
		vec3(0.07, 0.074, 0.098),
		seen.r.mul(0.65).add(wash.mul(0.35)),
	)
	const worn = seen.g
		.oneMinus()
		.smoothstep(0.62, 0.95)
		.mul(seen.b.smoothstep(0, 0.1).oneMinus())
		.mul(wash)
	const soot = float(1).sub(seen.b.smoothstep(0.06, 0.55).mul(0.75))
	const plain = mix(base, vec3(0.125, 0.125, 0.145), worn.mul(0.7))
		.mul(fleck.mul(-0.22).add(1))
		.mul(soot)
		.mul(vec3(...tone))
	const old = age({ color: plain, rough: m.roughness }, aged, p, seen.g.oneMinus())
	finish(m, wearDown(old, usage), old, !dry)
	return m
}

/**
 * 工匠打的鐵件：同一個模型裡有鐵、黃銅、鏽與木板，全照頂點色走，不另外切材質。
 * 偏冷的是鐵、很黃的是黃銅，這兩種才有金屬的反光；鏽與木頭是霧的。soaks：能踩的面要吃地上的元素
 */
export function wroughtMaterial(seen, soaks = false, aged = []) {
	const m = new InkMaterial({ brush: 5, rim: 1.1 })
	const p = positionGeometry
	const wash = speckle(p.mul(1.7)).mul(0.5).add(0.5)
	const fine = speckle(p.mul(vec3(13, 9, 13)))
	const warmth = seen.r.div(seen.b.max(0.004))
	const brass = smoothstep(3.9, 4.6, warmth)
	const steel = smoothstep(1.25, 1.05, warmth)
	const metal = brass.max(steel)
	// 黃銅的凹處發黑，凸處磨亮
	const tarnish = mix(0.42, 1.25, wash.smoothstep(0.25, 0.75))
	const base = seen.rgb
		.mul(mix(float(1), tarnish, brass))
		.mul(fine.mul(0.16).add(wash.mul(0.24)).add(0.86))
	const rough = mix(float(0.84), mix(float(0.62), float(0.34), brass), metal)
	m.metalness = 0
	const old = age({ color: base, rough }, aged, p)
	finish(m, old, old, soaks)
	m.metalnessNode = metal.mul(0.62)
	return m
}

/** 剛崩下來的石塊：灰石帶石灰斑與深色麻點，斷口的凹處比較暗。每塊的座標是自己的，滾動時花紋跟著轉 */
/** tone：跟著場地的石頭深淺，沒寫就是原本的灰 */
export function rubbleMaterial(ink, tone = [1, 1, 1]) {
	const m = new InkMaterial(ink)
	m.roughness = 0.94
	m.metalness = 0
	const p = positionGeometry
	const wash = speckle(p.mul(1.7)).mul(0.5).add(0.5)
	const lime = speckle(p.mul(3.1).add(7)).smoothstep(0.1, 0.45)
	const pits = speckle(p.mul(8.5)).smoothstep(0.12, 0.36)
	const seam = speckle(p.mul(vec3(2.2, 3.4, 2.2)).add(3))
		.abs()
		.smoothstep(0, 0.07)
	const grey = mix(vec3(0.24, 0.245, 0.27), vec3(0.46, 0.465, 0.49), wash)
	m.colorNode = mix(grey, vec3(0.68, 0.66, 0.61), lime.mul(0.5))
		.mul(pits.mul(-0.4).add(1))
		.mul(seam.mul(0.55).add(0.45))
		.mul(p.length().smoothstep(0.5, 0.95).mul(0.5).add(0.5))
		.mul(vec3(...tone))
	return m
}

/**
 * 從地裡翹起來的石板碎塊：磨平的那面跟地板同色，新斷口比較淺。頂點色 r 新斷口、g 離稜邊多近、b 埋在土裡多深。
 * 斷口的淺色是認得出它的關鍵：俯視時跟地板同一種石頭
 */
export function splitStoneMaterial(seen, tone = [1, 1, 1], aged = []) {
	const m = new InkMaterial({ brush: 4, rim: 1 })
	m.roughness = 0.9
	m.metalness = 0
	const p = positionGeometry
	const wash = speckle(p.mul(2.3)).mul(0.5).add(0.5)
	const old = mix(vec3(0.05, 0.055, 0.075), vec3(0.1, 0.103, 0.125), wash)
	const fresh = mix(vec3(0.17, 0.168, 0.172), vec3(0.27, 0.264, 0.258), wash)
	const plain = mix(old, fresh, seen.r)
		.mul(seen.g.mul(0.55).add(1))
		.mul(seen.b.smoothstep(0.4, 0.95).mul(-0.32).add(1))
		.mul(vec3(...tone))
	const worn = age({ color: plain, rough: m.roughness }, aged, p, seen.g)
	finish(m, worn, worn, false)
	return m
}

/** 泥土碎石：中性灰褐，不能偏橘，否則跟預告與油混在一起 */
export function earthMaterial(seen) {
	const m = new InkMaterial({ brush: 2.2, rim: 0.5 })
	m.roughness = 0.88
	m.metalness = 0
	const p = positionGeometry
	const wash = speckle(p.mul(vec3(1.4, 2.6, 1.4)))
		.mul(0.5)
		.add(0.5)
	const grit = speckle(p.mul(9.2)).smoothstep(0.2, 0.38)
	const base = mix(
		vec3(0.07, 0.062, 0.05),
		vec3(0.13, 0.118, 0.098),
		seen.r.mul(0.55).add(wash.mul(0.45)),
	)
	const dry = base
		.mul(grit.mul(-0.18).add(1))
		.mul(float(1).sub(seen.b.smoothstep(0.05, 0.5).mul(0.55)))
	soakStone(m, dry, m.roughness)
	return m
}

/** 舊木棧道：木紋順著板長，縫裡積灰 */
export function timberMaterial(seen, aged = []) {
	const m = new InkMaterial({ brush: 6, rim: 1.1 })
	m.roughness = 0.78
	m.metalness = 0
	const p = positionGeometry
	const grain = speckle(
		plankFrame()
			.into(p)
			.mul(vec3(18, 2.2, 3.4)),
	)
		.mul(0.5)
		.add(0.5)
	const wash = speckle(p.mul(vec3(1.2, 2.4, 1.2)))
		.mul(0.5)
		.add(0.5)
	const base = mix(
		vec3(0.055, 0.038, 0.024),
		vec3(0.13, 0.092, 0.058),
		seen.r.mul(0.5).add(grain.mul(0.35)).add(wash.mul(0.15)),
	)
	const worn = seen.g.oneMinus().smoothstep(0.55, 0.92).mul(wash)
	const dry = mix(base, vec3(0.16, 0.12, 0.08), worn.mul(0.45)).mul(
		float(1).sub(seen.b.smoothstep(0.04, 0.4).mul(0.5)),
	)
	const old = age({ color: dry, rough: m.roughness }, aged, p, seen.g.oneMinus())
	finish(m, old, old, true)
	return m
}
