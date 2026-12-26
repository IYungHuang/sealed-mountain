// 第 18～22 層砌死坑道的布景：岩盤地、封牆推開與逐層砌死演出、工具與石灰刻線。撐木與矮牆歸規則管，見 sealedLooks.js
import { speckle } from '../gfx/grain.js'
import {
	attribute,
	float,
	Fn,
	mix,
	normalWorld,
	positionGeometry,
	positionLocal,
	uniform,
	vec3,
	vec4,
} from 'three/tsl'
import { InkMaterial } from '../gfx/ink.js'
import { DeckSkin, Piece } from './piece.js'
import { RelicPiece } from './relics.js'

const MODEL = 'sealed.glb'
const ALL_FLOORS = ['fore', 'mid', 'back', 'west', 'east']
const CORE_FLOORS = ['fore', 'mid']

/** 平躺面在低角度壓掉輪廓光，避免整片發白 */
const uprightRim = () => normalWorld.y.smoothstep(0.6, 0.95).oneMinus().mul(0.95).add(0.1)

function lay(kit, res, name, material, shade = true) {
	const src = res.scene.getObjectByName(name)
	if (!src) throw new Error(`${MODEL} 裡沒有「${name}」`)
	const m = src.clone()
	m.name = name
	m.material = material
	m.castShadow = shade
	m.receiveShadow = true
	kit.stageRig.add(m)
	return m
}

/** 依規則目前可走的矩形判斷處於哪一個階段 */
export function phaseOf(kit) {
	const floor = kit?.def?.floor || []
	if (floor.some((r) => r.z0 <= -7.5)) return 'open'
	if (floor.some((r) => r.z0 <= -4.5 || r.x0 < -5 || r.x1 > 5)) return 'breached'
	return 'sealed'
}

/** 地面材質：保留元素浸染，壓低水平面低角度輪廓光 */
function floorOf(kit) {
	if (!kit.stone?.colorNode) return kit.stone
	if (!kit.sealedFloorMat) {
		const m = kit.stone.clone()
		m.ink = { ...m.ink, rim: uprightRim() }
		kit.sealedFloorMat = m
	}
	return kit.sealedFloorMat
}

/** 議會新砌切石材質：石面平整冷灰，砌縫帶新鮮石灰白（#A9A294） */
export function ashlarOf(kit) {
	const baseMat = kit.masonry || kit.stone
	if (!baseMat?.colorNode) return baseMat
	if (!kit.sealedAshlarMat) {
		const seen = attribute('color')
		const p = positionGeometry
		const m = new InkMaterial({ brush: 2.1, rim: uprightRim() })
		m.roughness = 0.76
		m.metalness = 0
		const wash = speckle(p.mul(vec3(1.5, 2.4, 1.5)))
			.mul(0.5)
			.add(0.5)
		const grit = speckle(p.mul(8.2)).smoothstep(0.18, 0.35)
		// 石 #5C5E63 與砌縫石灰白 #A9A294
		const stone = mix(
			vec3(0.088, 0.092, 0.103),
			vec3(0.142, 0.147, 0.162),
			seen.r.mul(0.6).add(wash.mul(0.4)),
		).mul(grit.mul(-0.16).add(1))
		const mortarMask = seen.g.smoothstep(0.02, 0.28).oneMinus()
		const lime = vec3(0.365, 0.334, 0.274).mul(wash.mul(0.24).add(0.84))
		const recessed = float(1).sub(seen.b.smoothstep(0.05, 0.7).mul(0.38))
		m.colorNode = vec4(mix(stone, lime, mortarMask.mul(0.82)).mul(recessed), 1)
		kit.sealedAshlarMat = m
	}
	return kit.sealedAshlarMat
}

/** 逐層疊起的封牆材質：讀頂點色 alpha 的層序，隨 uRise 一層一層升起就位 */
function risingAshlarOf(kit, uRise) {
	const base = ashlarOf(kit)
	if (!base?.colorNode) return base
	const m = base.clone()
	const tier = attribute('color').w
	m.positionNode = Fn(() => {
		const local = uRise.mul(1.24).sub(tier).div(0.24).clamp(0, 1)
		const active = local.smoothstep(0, 0.015)
		const eased = float(1).sub(float(1).sub(local).pow(3))
		const liftY = mix(float(-6.8), float(-0.56).mul(float(1).sub(eased)), active)
		return positionLocal.add(vec3(0, liftY, 0))
	})()
	return m
}

/** 工具、撐木與石灰刻線的頂點色材質：Color.rgb 為線性色票，Color.a 區分鐵器／木料／石灰 */
export function craftOf(kit) {
	const fallback = kit.plank || kit.stone
	if (!fallback?.colorNode) return fallback
	if (!kit.sealedCraftMat) {
		const seen = attribute('color')
		const p = positionGeometry
		const m = new InkMaterial({ brush: 4.6, rim: uprightRim() })
		const grain = speckle(p.mul(vec3(7.5, 3.2, 7.5)))
			.mul(0.14)
			.add(0.93)
		m.colorNode = vec4(seen.rgb.mul(grain), 1)
		m.roughnessNode = mix(float(0.92), float(0.46), seen.w.smoothstep(0.4, 0.9))
		m.metalnessNode = seen.w.smoothstep(0.6, 0.95).mul(0.38)
		kit.sealedCraftMat = m
	}
	return kit.sealedCraftMat
}

/** 坑道與兩個側洞的地面：砌死後只留前段與中段 */
export class SealedFloor extends DeckSkin {
	id = 'sealedfloor'
	later = true
	floors = {}
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			const mat = floorOf(kit)
			for (const name of ALL_FLOORS) this.floors[name] = lay(kit, res, name, mat, false)
			this.settle(kit)
		})
	}
	settle(kit) {
		const phase = phaseOf(kit)
		for (const name of ALL_FLOORS) {
			const m = this.floors[name]
			if (m) m.visible = phase !== 'sealed' || CORE_FLOORS.includes(name)
		}
	}
	on(event) {
		if (event.type === 'reshape') this.settle(event.kit)
	}
}

/** 北端封牆、破口碎石堆，以及 z=-3 與兩側洞口的逐層封牆 */
export class SealedWalls extends Piece {
	id = 'sealedwalls'
	later = true
	breachMs = 680
	sealMs = 1500
	breachLeft = 0
	sealLeft = 0
	riseProgress = 0
	puffStep = 0
	uRise = uniform(1)
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			this.kit = kit
			this.fx = kit.fx
			this.before = kit.relief?.top ? kit.relief.top.slice() : null
			const ashlar = ashlarOf(kit)
			const rising = risingAshlarOf(kit, this.uRise)
			this.whole = lay(kit, res, 'seal_whole', ashlar)
			this.chisels = lay(kit, res, 'chisel_marks', craftOf(kit), false)
			this.breach = lay(kit, res, 'seal_breach', ashlar)
			this.rubble = lay(kit, res, 'seal_rubble', ashlar)
			this.mid = lay(kit, res, 'seal_mid', rising)
			this.west = lay(kit, res, 'seal_west', rising)
			this.east = lay(kit, res, 'seal_east', rising)
			this.phase = null
			this.settle(kit, true)
		})
	}
	settle(kit, instant = false) {
		const next = phaseOf(kit)
		if (!this.whole || (this.phase === next && !instant)) return
		const prev = this.phase
		this.phase = next

		this.whole.visible = next === 'open'
		this.chisels.visible = next === 'open'
		this.breach.visible = next !== 'open'
		this.rubble.visible = next !== 'open'
		const closed = next === 'sealed'
		this.mid.visible = closed
		this.west.visible = closed
		this.east.visible = closed

		if (this.before && kit.relief?.top) {
			kit.relief.top.set(this.before)
			if (next !== 'open') kit.relief.stamp(kit.THREE, kit.stageRig, this.rubble)
			if (closed) {
				for (const w of [this.mid, this.west, this.east])
					kit.relief.stamp(kit.THREE, kit.stageRig, w)
			}
		}

		if (next === 'breached' && prev === 'open' && !instant) {
			this.breachLeft = this.breachMs
			this.rubble.position.set(0, 1.25, -1.65)
			this.rubble.rotation.x = -0.3
			this.burstBreach()
		} else {
			this.breachLeft = 0
			this.rubble.position.set(0, 0, 0)
			this.rubble.rotation.x = 0
		}

		if (closed && !instant) {
			this.sealLeft = this.sealMs
			this.riseProgress = 0
			this.uRise.value = 0
			this.puffStep = 0
			if (!kit.masonry?.colorNode) this.syncFallbackRise(0)
			this.puffSeal(0)
		} else {
			this.sealLeft = 0
			this.riseProgress = closed ? 1 : 0
			this.uRise.value = this.riseProgress
			if (!kit.masonry?.colorNode) this.syncFallbackRise(this.riseProgress)
		}
	}
	syncFallbackRise(k) {
		const y = closedOffset(k)
		for (const w of [this.mid, this.west, this.east]) if (w) w.position.y = y
	}
	on(event) {
		if (event.type === 'reshape') this.settle(event.kit)
	}
	step(dv) {
		if (this.breachLeft > 0) {
			this.breachLeft = Math.max(0, this.breachLeft - dv)
			const t = 1 - this.breachLeft / this.breachMs
			const ease = 1 - (1 - t) ** 3
			this.rubble.position.set(0, 1.25 * (1 - t * t), -1.65 * (1 - ease))
			this.rubble.rotation.x = -0.3 * (1 - ease)
			if (!this.breachLeft) this.landBreach()
		}
		if (this.sealLeft > 0) {
			this.sealLeft = Math.max(0, this.sealLeft - dv)
			this.riseProgress = 1 - this.sealLeft / this.sealMs
			this.uRise.value = this.riseProgress
			if (!this.kit?.masonry?.colorNode) this.syncFallbackRise(this.riseProgress)
			const tierNow = Math.floor(this.riseProgress * 5)
			if (tierNow > this.puffStep) {
				this.puffStep = tierNow
				this.puffSeal(this.riseProgress)
			}
			if (!this.sealLeft) this.finishSeal()
		}
	}
	burstBreach() {
		const { fx } = this
		if (!fx) return
		for (const x of [-2.8, -0.9, 0.9, 2.8]) {
			fx.smoke?.({ x, y: 1.8, z: -7.6, size: 2.8, color: 0xa9a294, vy: 0.7, life: 1700 })
			fx.sparks?.({
				x,
				y: 2.1,
				z: -7.5,
				count: 24,
				speed: 5.5,
				color: 0xa9a294,
				life: 0.75,
				spread: 1.1,
				size: 0.032,
			})
		}
	}
	landBreach() {
		const { fx } = this
		if (!fx) return
		for (const [x, z] of [
			[-2.6, -6.2],
			[0, -5.6],
			[2.6, -6.2],
		]) {
			fx.smoke?.({ x, y: 0.65, z, size: 2.6, color: 0x8d887e, vy: 0.55, life: 1600 })
		}
		fx.sound?.('collapse')
		fx.onRubble?.(true, null)
	}
	puffSeal(progress) {
		const { fx } = this
		if (!fx) return
		const y = 0.5 + progress * 3.8
		for (const [x, z] of [
			[-2.4, -2.9],
			[0, -2.9],
			[2.4, -2.9],
			[-4.3, -0.1],
			[4.3, -3.1],
		]) {
			fx.smoke?.({ x, y, z, size: 1.7, color: 0xa9a294, vy: 0.35, life: 1100 })
		}
	}
	finishSeal() {
		this.fx?.sound?.('slam')
		this.fx?.onRubble?.(false, null)
	}
}

const closedOffset = (k) => -5.8 * (1 - k)

/** 人的痕跡：靠牆擺好的鎬與飯盒、石灰桶、線與鉛錘、量到一半的石灰刻線 */
export class SealedTraces extends Piece {
	id = 'sealedtraces'
	later = true
	alcoveProps = []
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			const mat = craftOf(kit)
			lay(kit, res, 'chalk_lines', mat, false)

			const place = (name, x, y, z, yaw = 0, tiltX = 0, tiltZ = 0, inAlcove = false) => {
				const proto = res.scene.getObjectByName(name)
				if (!proto) throw new Error(`${MODEL} 裡沒有「${name}」`)
				const m = proto.clone()
				m.material = mat
				m.position.set(x, y, z)
				m.rotation.set(tiltX, yaw, tiltZ, 'YXZ')
				m.castShadow = m.receiveShadow = true
				kit.stageRig.add(m)
				if (inAlcove) this.alcoveProps.push(m)
				return m
			}

			// 前段左牆腳：靠牆擺好的鎬與飯盒
			place('pickaxe', -4.16, 0.35, 5.62, 0.35, 0, 0.22)
			place('lunchbox', -4.02, 0.35, 5.14, 0.18)
			// 左牆 z=2.4 基準刻線旁：石灰桶與釘在牆上的鉛錘線
			place('lime_bucket', -4.04, 0.35, 2.02, 0.6)
			place('plumb_line', -4.34, 0.35, 2.42, Math.PI / 2)
			// 右牆 z=-3 封口線南側：第二條鉛錘線
			place('plumb_line', 4.34, 0.35, -2.62, -Math.PI / 2)
			// 側洞裡遺留的鎬、飯盒與石灰桶（砌死後隨側洞收起）
			place('pickaxe', -7.05, 0.35, 1.12, 0.9, 0, 0.24, true)
			place('lunchbox', -6.82, 0.35, 0.72, -0.4, 0, 0, true)
			place('lime_bucket', 4.86, 0.35, -4.42, -0.8, 0, 0, true)

			this.settle(kit)
		})
	}
	settle(kit) {
		const openAlcoves = phaseOf(kit) !== 'sealed'
		for (const m of this.alcoveProps) m.visible = openAlcoves
	}
	on(event) {
		if (event.type === 'reshape') this.settle(event.kit)
	}
}

/** 流程工廠產出的封坑裝飾擺設：靠岩壁邊緣與高處岩頂擺放，絕不佔用可走格；後段與側洞砌死時同步收起 */
export const SEALED_RELIC_SPOTS = [
	// 東側前中段岩壁旁：議會封印石碑（朝坑道內微偏南，迎向進場視線）
	{
		name: 'relic_stele_fore',
		node: 'prop_council_stele',
		x: 4.08,
		y: 0.35,
		z: 3.15,
		yaw: -Math.PI / 2 + 0.22,
		scale: 0.96,
		scope: 'core',
	},
	// 北端封牆左翼：第二座殘破封印石碑（第三階段 z=-3 封牆升起後隱藏）
	{
		name: 'relic_stele_north',
		node: 'prop_council_stele',
		x: -3.86,
		y: 0.35,
		z: -6.85,
		yaw: 0.28,
		scale: 0.95,
		scope: 'alcove',
	},
	// 西牆與東牆實心岩壁邊緣：熄滅的封坑石燈龕
	{
		name: 'relic_niche_west',
		node: 'prop_lamp_niche',
		x: -4.18,
		y: 0.35,
		z: 3.35,
		yaw: Math.PI / 2,
		scale: 0.95,
		scope: 'core',
	},
	{
		name: 'relic_niche_east',
		node: 'prop_lamp_niche',
		x: 4.18,
		y: 0.35,
		z: 0.15,
		yaw: -Math.PI / 2,
		scale: 0.95,
		scope: 'core',
	},
	// 西側洞深處石燈龕（隨側洞砌死收起）
	{
		name: 'relic_niche_alcove_w',
		node: 'prop_lamp_niche',
		x: -7.08,
		y: 0.35,
		z: -0.35,
		yaw: Math.PI / 2,
		scale: 0.95,
		scope: 'alcove',
	},
	// 東側高處岩壁與西側後段高岩壁：吊運封石用的滑輪麻繩吊組（牛腿石座嵌入 x=±4.55 實心 6.2m 岩壁，配重底高 > 2.8m）
	{
		name: 'relic_hoist_east',
		node: 'prop_pulley_hoist',
		hung: true,
		x: 4.44,
		y: 4.95,
		z: 1.45,
		yaw: -Math.PI / 2 + 0.08,
		scale: 0.88,
		scope: 'core',
	},
	{
		name: 'relic_hoist_north_w',
		node: 'prop_pulley_hoist',
		hung: true,
		x: -4.44,
		y: 5.05,
		z: -4.65,
		yaw: Math.PI / 2 - 0.08,
		scale: 0.86,
		scope: 'alcove',
	},
	// 高處實心岩壁突岩下：倒掛棲息的洞穴蝙蝠群（岩帽半嵌入 x=±4.55 實心 6.2m 岩壁段，避開側洞開口與北磚牆）
	{
		name: 'relic_bats_mid',
		node: 'prop_cave_bats',
		hung: true,
		x: -4.28,
		y: 4.55,
		z: 4.65,
		yaw: Math.PI / 2 - 0.15,
		scale: 0.95,
		scope: 'core',
	},
	{
		name: 'relic_bats_north',
		node: 'prop_cave_bats',
		hung: true,
		x: 4.28,
		y: 4.7,
		z: -6.05,
		yaw: -Math.PI / 2 + 0.18,
		scale: 0.98,
		scope: 'alcove',
	},
]

export class SealedRelics extends RelicPiece {
	id = 'sealedrelics'
	model = 'sealed_relics.glb'
	ink = { flat: 0.34, sat: 0.62, gain: 0.78, brush: 5.5, rim: uprightRim() }
	placements = SEALED_RELIC_SPOTS
	visibleIn(kit, scope) {
		return scope === 'core' || phaseOf(kit) !== 'sealed'
	}
}
