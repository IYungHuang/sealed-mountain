// 地上的元素：把規則裡的一塊塊換成石材上的濃度，加上火焰與蒸汽；也畫施放前的預覽圈
import { fxMesh } from '../gfx/fx.js'
import { spotAt, spotOf, SPOTS, toStage } from '../gfx/ground.js'
import { onFloor } from '../../src/rules/arena.ts'
import { ruleOf } from '../../src/rules/reactions.ts'
import { createMiasma } from './miasma.js'
import { Rack } from './rack.js'
import { Roots } from './roots.js'
import { MAX_SURFACES, SURFACE_R } from '../../src/rules/surfaces.ts'

const TOP = 0.35
const FLAMES = 18
/** 根鬚的格子：規則上限再加幾塊正在枯掉的；最多同時纏住幾個人 */
const ROOT_SPOTS = MAX_SURFACES + 3
const BOUND = 8
/** 不畫在石材裡的，各用自己的格子 */
const BAYS = { poison: 'gas', wood: 'root' }
/** 同時最多幾塊毒氣：倒出來的上限加上所有地縫，再留幾塊給正在散掉的 */
export const GAS_SPOTS = 20
/** 普通的火只用前幾叢，油火才全開 */
const PLAIN = 9
const CHANNEL = { water: 'x', oil: 'y', ice: 'z', fire: 'w' }
export const ELEMENT_COLOR = {
	fire: 0xff6a24,
	water: 0x3f9fe0,
	oil: 0xc9912e,
	ice: 0xa8ecff,
	poison: 0xb9c83e,
	wood: 0x8fae52,
}

/** env：stageRig、lift、floor、flames（火焰面片工廠） */
export function createGround(THREE, { stageRig, lift, floor, flames }) {
	// 毒氣浮在地上，不用石材的濃度格；地縫冒的不算在規則的上限裡，要多留
	const rack = new Rack({ stone: SPOTS, gas: GAS_SPOTS, root: ROOT_SPOTS }),
		{ slots } = rack
	// 火舌的落點：中間一叢、外圍一圈，固定位置才不會每次長得不一樣
	const spread = Array.from({ length: FLAMES }, (_, i) => {
		const a = i * 2.4,
			// 前九叢鋪滿整塊，後九叢補在縫裡
			r = 0.2 + 1.08 * Math.sqrt(((i % PLAIN) + (i < PLAIN ? 0 : 0.5)) / PLAIN)
		return { x: Math.cos(a) * r, z: Math.sin(a) * r, w: 0.8 + 0.4 * ((i * 7) % 5) * 0.2 }
	})
	const fire = flames(
		Array.from({ length: SPOTS * FLAMES }, () => ({ x: 0, y: -50, z: 0, w: 0, h: 0, gain: 1 })),
	)
	stageRig.add(fire)
	const fireAt = fire.geometry.getAttribute('aAt'),
		fireSize = fire.geometry.getAttribute('aSize')
	const miasma = createMiasma({ count: GAS_SPOTS })
	stageRig.add(miasma.mesh)
	const roots = new Roots({
		parent: stageRig,
		spots: ROOT_SPOTS,
		bodies: BOUND,
		lift,
		floor: (x, z) => onFloor(floor, { x, z }),
		top: TOP,
	})
	const quad = new THREE.PlaneGeometry(2, 2)
	const puffs = Array.from({ length: 18 }, (_, i) => {
		const m = fxMesh(quad, 'smoke', 21)
		m.fx.uCol.value.set(0xd6e4f2).convertLinearToSRGB()
		m.fx.uSeed.value = i * 5.3
		m.userData = { t: (i * 0.618) % 1, a: i * 2.4, r: 0.2 + 0.85 * ((i * 0.37) % 1) }
		stageRig.add(m)
		return m
	})

	/** 換成這一份地面。instant 用在重新整理與開局 */
	function set(list, instant) {
		const keys = new Set()
		for (const s of list) {
			// 編號會重用（清空後從頭算起），要靠位置認
			const key = [s.kind, s.x, s.z, s.level].join()
			keys.add(key)
			let slot = slots.find((q) => q.key === key)
			if (slot) {
				slot.live = true
				// 火勢變大，或又添了油：竄一下
				if (s.r > slot.r + 0.01 || (s.fed && s.left > slot.left)) slot.flare = instant ? 0 : 1
				slot.goal = s.r
				slot.left = s.left
				slot.fed = s.fed
				slot.thick = s.dose || 1
				continue
			}
			slot = rack.free(BAYS[s.kind] || 'stone')
			if (!slot) continue
			Object.assign(slot, s, {
				key,
				goal: s.r,
				fed: !!s.fed,
				thick: s.dose || 1,
				dense: s.dose || 1,
				live: true,
				grow: instant ? 1 : 0,
				on: instant ? 1 : 0,
				flare: instant ? 0 : 1,
			})
			slot.y = TOP + lift(s.x, s.z)
		}
		for (const q of slots)
			if (q.key && !keys.has(q.key)) {
				q.live = false
				if (instant) q.key = ''
			}
	}

	/** dv：畫面時間；close：特寫中，火舌壓低才不會擋住人；bound：被根鬚纏住的人，見 Roots.grip */
	function update(dv, close, bound = []) {
		stageRig.updateWorldMatrix(true, false)
		toStage.value.copy(stageRig.matrixWorld).invert()
		const steam = []
		slots.forEach((q, i) => {
			if (q.key) {
				q.grow = Math.min(1, q.grow + dv / 420)
				q.flare *= Math.exp(-dv * 0.0045)
				q.r += (q.goal - q.r) * (1 - Math.exp(-dv * 0.0035))
				q.on += ((q.live ? 1 : 0) - q.on) * (1 - Math.exp(-dv * (q.live ? 0.012 : 0.004)))
				if (!q.live && q.on < 0.02) q.key = ''
			}
			const here = !!q.key,
				r = here ? q.r * (1 - Math.pow(1 - q.grow, 3)) : 0
			if (here) q.dense += ((q.thick || 1) - (q.dense || 1)) * (1 - Math.exp(-dv * 0.002))
			if (q.bay === 'gas') return miasma.set(i - SPOTS, here ? q : null, r, close)
			if (q.bay === 'root') return roots.set(i - SPOTS - GAS_SPOTS, here ? q : null, q.r)
			spotAt[i].set(q.x || 0, q.y || -99, q.z || 0, r)
			spotOf[i].set(0, 0, 0, 0)
			if (here && CHANNEL[q.kind]) spotOf[i][CHANNEL[q.kind]] = q.on
			if (here && q.kind === 'steam') steam.push(q)
			const burning = here && q.kind === 'fire'
			for (let n = 0; n < FLAMES; n++) {
				const k = i * FLAMES + n,
					f = spread[n],
					wide = (q.r || SURFACE_R) / SURFACE_R,
					x = (q.x || 0) + f.x * wide,
					z = (q.z || 0) + f.z * wide
				// 橋緣外沒有東西可燒；隔著一層的也不算
				const on =
					burning &&
					(n < PLAIN || q.fed) &&
					onFloor(floor, { x, z }) &&
					Math.abs(TOP + lift(x, z) - q.y) < 0.6
						? q.on
						: 0
				fireAt.setXYZ(k, x, on ? TOP + lift(x, z) - 0.04 : -50, z)
				fireSize.setXYZW(
					k,
					f.w * on * (0.5 + 0.5 * wide) * (q.fed ? 1.15 : 1),
					(close ? 0.5 : 1.25) *
						(0.75 + 0.5 * ((n * 0.37) % 1)) *
						on *
						q.grow *
						(q.fed ? 1.45 : 1) *
						(1 + 1.4 * (q.flare || 0)),
					k * 3.71,
					0.8,
				)
			}
		})
		miasma.flush()
		roots.grip(dv, bound)
		roots.flush()
		fireAt.needsUpdate = fireSize.needsUpdate = true
		puffs.forEach((m, i) => {
			const q = steam.length ? steam[i % steam.length] : null,
				d = m.userData
			m.visible = !!q
			if (!q) return
			d.t = (d.t + dv / 2600) % 1
			m.position.set(
				q.x + Math.cos(d.a) * d.r + d.t * 0.2,
				q.y + 0.3 + d.t * 1.5,
				q.z + Math.sin(d.a) * d.r,
			)
			m.fx.uK.value = 0.05 + d.t * 0.95
			m.fx.uRot.value = d.a + d.t * 0.6
			m.fx.uSize.value = (0.6 + 0.7 * d.t) * q.on
		})
	}

	// ── 施放前的預覽 ──
	const circle = () => {
		const m = fxMesh(quad, 'pour', 6)
		m.rotation.x = -Math.PI / 2
		stageRig.add(m)
		return m
	}
	const goal = circle(),
		booms = Array.from({ length: 4 }, circle)
	function lay(m, at, r, color, hot) {
		m.visible = true
		m.position.set(at.x, TOP + 0.06 + lift(at.x, at.z), at.z)
		m.scale.setScalar(r)
		m.fx.uCol.value.set(color).convertLinearToSRGB()
		m.fx.uHot.value = hot
	}
	/** aim：{ x, z, r, element, reactions } 或 null */
	function preview(aim, reach) {
		goal.visible = false
		for (const m of booms) m.visible = false
		if (!aim) return
		// 潑在身上的，地上不留東西，只畫會波及多遠
		if (!aim.foe) lay(goal, aim, aim.r, ELEMENT_COLOR[aim.element], 0)
		aim.reactions
			.filter((e) => ruleOf(e.type).hero)
			.slice(0, booms.length)
			.forEach((e, i) => lay(booms[i], e, e.r + reach, 0xff3a14, 1))
	}
	return { set, update, preview }
}
