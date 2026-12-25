// 第 18～22 層砌死坑道的布景：岩盤地、封牆推開與逐層砌死演出、可切換倒下的撐木與新砌矮牆、工具與石灰刻線
import {
	attribute,
	float,
	Fn,
	mix,
	mx_noise_float,
	normalWorld,
	positionGeometry,
	positionLocal,
	uniform,
	vec3,
	vec4,
} from 'three/tsl'
import { SEALED } from '../../src/rules/arenas/sealed.ts'
import { InkMaterial } from '../gfx/ink.js'
import { shy } from '../gfx/matter/shy.js'
import { DeckSkin, Piece } from './piece.js'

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
function ashlarOf(kit) {
	const baseMat = kit.masonry || kit.stone
	if (!baseMat?.colorNode) return baseMat
	if (!kit.sealedAshlarMat) {
		const seen = attribute('color')
		const p = positionGeometry
		const m = new InkMaterial({ brush: 2.1, rim: uprightRim() })
		m.roughness = 0.76
		m.metalness = 0
		const wash = mx_noise_float(p.mul(vec3(1.5, 2.4, 1.5)))
			.mul(0.5)
			.add(0.5)
		const grit = mx_noise_float(p.mul(8.2)).smoothstep(0.18, 0.35)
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
function craftOf(kit, fadeClose = false) {
	const fallback = kit.plank || kit.stone
	if (!fallback?.colorNode) return fallback
	const key = fadeClose ? 'sealedCraftShy' : 'sealedCraftMat'
	if (!kit[key]) {
		const seen = attribute('color')
		const p = positionGeometry
		const m = new InkMaterial({ brush: 4.6, rim: uprightRim() })
		const grain = mx_noise_float(p.mul(vec3(7.5, 3.2, 7.5)))
			.mul(0.14)
			.add(0.93)
		m.colorNode = vec4(seen.rgb.mul(grain), 1)
		m.roughnessNode = mix(float(0.92), float(0.46), seen.w.smoothstep(0.4, 0.9))
		m.metalnessNode = seen.w.smoothstep(0.6, 0.95).mul(0.38)
		kit[key] = fadeClose ? shy(m, { near: 0.85, far: 1.85 }) : m
	}
	return kit[key]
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

/** 撐著頂板的四根坑木：獨立類別，提供立著／倒下切換方法供主線接規則 */
export class TimberBraces extends Piece {
	id = 'sealedbraces'
	later = true
	slots = []
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			this.fx = kit.fx
			const protoUp = res.scene.getObjectByName('brace')
			const protoDown = res.scene.getObjectByName('brace_fallen')
			if (!protoUp || !protoDown) throw new Error(`${MODEL} 缺少撐木節點`)
			const matUp = craftOf(kit, true)
			const matDown = craftOf(kit, false)
			this.slots = SEALED.marks.braces.map(({ x, z }) => {
				const yaw = x > 0 ? Math.PI : 0
				const up = protoUp.clone()
				up.material = matUp
				up.position.set(x, 0, z)
				up.rotation.y = yaw
				up.castShadow = up.receiveShadow = true

				const down = protoDown.clone()
				down.material = matDown
				down.position.set(x, 0, z)
				down.rotation.y = yaw
				down.castShadow = down.receiveShadow = true
				down.visible = false

				kit.stageRig.add(up, down)
				return { x, z, standing: true, up, down }
			})
		})
	}
	get count() {
		return this.slots.length
	}
	isStanding(index) {
		return !!this.slots[index]?.standing
	}
	/** 切換第 index 根撐木：standing 為 true 立著、false 斷裂倒下 */
	setStanding(index, standing = true, { silent = false } = {}) {
		const slot = this.slots[index]
		if (!slot) return false
		const next = !!standing
		const broke = slot.standing && !next
		slot.standing = next
		slot.up.visible = next
		slot.down.visible = !next
		if (broke && !silent && this.fx) {
			this.fx.smoke?.({
				x: slot.x,
				y: 1.1,
				z: slot.z,
				size: 1.9,
				color: 0x8d8578,
				vy: 0.5,
				life: 1300,
			})
			this.fx.sparks?.({
				x: slot.x,
				y: 1.3,
				z: slot.z,
				count: 18,
				speed: 4,
				color: 0x6b5a48,
				life: 0.6,
				spread: 0.9,
				size: 0.026,
			})
		}
		return true
	}
	topple(index, opts) {
		return this.setStanding(index, false, opts)
	}
	restore(index) {
		return this.setStanding(index, true, { silent: true })
	}
	reset() {
		for (let i = 0; i < this.slots.length; i++) this.restore(i)
	}
}

/** 新砌的矮牆（寬 2.2、高 1.5、深 0.6）：先各擺一個直立與打碎在 MARKS.courses，提供切換方法 */
export class MasonryCourses extends Piece {
	id = 'sealedcourses'
	later = true
	slots = []
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			this.fx = kit.fx
			const protoUp = res.scene.getObjectByName('course')
			const protoDown = res.scene.getObjectByName('course_fallen')
			if (!protoUp || !protoDown) throw new Error(`${MODEL} 缺少矮牆節點`)
			const mat = ashlarOf(kit)
			const matShy = mat?.colorNode ? shy(mat, { near: 0.85, far: 1.85 }) : mat
			this.slots = SEALED.marks.courses.map(({ x, z }, i) => {
				const up = protoUp.clone()
				up.material = matShy
				up.position.set(x, 0, z)
				up.castShadow = up.receiveShadow = true

				const down = protoDown.clone()
				down.material = mat
				down.position.set(x, 0, z)
				down.castShadow = down.receiveShadow = true

				kit.stageRig.add(up, down)
				const initial = i === 0 ? 'standing' : i === 1 ? 'fallen' : 'none'
				const slot = { x, z, state: 'none', up, down }
				this.applySlot(slot, initial, true)
				return slot
			})
		})
	}
	get count() {
		return this.slots.length
	}
	getState(index) {
		return this.slots[index]?.state || 'none'
	}
	isStanding(index) {
		return this.getState(index) === 'standing'
	}
	applySlot(slot, state, silent) {
		const prev = slot.state
		slot.state = state
		slot.up.visible = state === 'standing'
		slot.down.visible = state === 'fallen'
		if (!silent && prev !== state && state !== 'none' && this.fx) {
			this.fx.smoke?.({
				x: slot.x,
				y: 0.75,
				z: slot.z,
				size: 2.0,
				color: 0xa9a294,
				vy: 0.45,
				life: 1300,
			})
		}
	}
	/** state：'standing'（直立）｜'fallen'（打碎）｜'none'（尚未砌起） */
	setState(index, state, { silent = false } = {}) {
		const slot = this.slots[index]
		if (!slot) return false
		const norm = state === 'standing' || state === 'fallen' ? state : 'none'
		this.applySlot(slot, norm, silent)
		return true
	}
	/** 與撐木一致的立著／倒下切換方法 */
	setStanding(index, standing = true, opts) {
		return this.setState(index, standing ? 'standing' : 'fallen', opts)
	}
	raise(index, opts) {
		return this.setState(index, 'standing', opts)
	}
	shatter(index, opts) {
		return this.setState(index, 'fallen', opts)
	}
	topple(index, opts) {
		return this.setState(index, 'fallen', opts)
	}
	clear(index) {
		return this.setState(index, 'none', { silent: true })
	}
}

/** 人的痕跡：靠牆擺好的鎬與飯盒、石灰桶、線與鉛錘、量到一半的石灰刻線 */
export class SealedTraces extends Piece {
	id = 'sealedtraces'
	later = true
	alcoveProps = []
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			const mat = craftOf(kit, false)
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
