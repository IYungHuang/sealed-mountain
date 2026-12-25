// 第 26～30 層豎井的布景：鐵板平台、岩棚、掛在弦上的橋與吊籃、三條弦。模型在 tools/world/build_well.py。
// 哪條弦斷了讀規則目前的地面（kit.def.floor）：地塊不見了，吊著它的弦就是斷了。
import * as THREE from 'three/webgpu'
import { attribute, normalWorld } from 'three/tsl'
import { WELL_ARENA, WELL_STRINGS } from '../../src/rules/arenas/well.ts'
import { matterOf } from '../gfx/matter/index.js'
import { shy } from '../gfx/matter/shy.js'
import ENDS from './wellStrings.json'
import { YardLadders } from './corner.js'
import { DeckSkin, Piece } from './piece.js'
import { TautLine } from './tautLine.js'

export const WELL_MODEL = 'well.glb'
const DECKS = WELL_ARENA.layouts[0].decks

function lay(kit, res, name, material, shade = true) {
	const m = res.scene.getObjectByName(name)
	if (!m) throw new Error(`${WELL_MODEL} 裡沒有「${name}」`)
	m.material = material
	m.castShadow = shade
	m.receiveShadow = true
	kit.stageRig.add(m)
	return m
}

/** 平躺的面壓掉輪廓光：低角度時整片都算邊緣，會被點成一片白 */
export function wrought(id) {
	const m = matterOf(id).ground(attribute('color'))
	m.ink = { ...m.ink, rim: normalWorld.y.smoothstep(0.6, 0.95).oneMinus().mul(1.1).add(0.1) }
	return m
}
const metal = (kit) => (kit.wellMetal ??= wrought('wrought'))
const tread = (kit) => (kit.wellTread ??= wrought('wroughtTread'))
/** 立在場中的細東西：特寫時讓開 */
const slim = (kit) => (kit.wellSlim ??= shy(metal(kit), { near: 2.7, far: 3.2 }))

const holds = (kit, id) => {
	const { at } = DECKS.find((d) => d.id === id)
	return kit.def.floor.some(
		(r) => r.x0 === at.x0 && r.x1 === at.x1 && r.z0 === at.z0 && r.z1 === at.z1,
	)
}

/** 不會掉的地面 */
export class WellFloor extends DeckSkin {
	id = 'wellfloor'
	later = true
	build(kit) {
		return kit.fetch(WELL_MODEL).then((res) => {
			if (!res) return
			for (const id of ['south', 'north', 'step'])
				kit.relief.stamp(kit.THREE, kit.stageRig, lay(kit, res, 'floor_' + id, tread(kit), false))
			lay(kit, res, 'floor_ledge', kit.stone, false)
		})
	}
}

/** 欄杆、弦座、繃弦的鐵樁 */
export class WellWorks extends Piece {
	id = 'wellworks'
	later = true
	build(kit) {
		return kit.fetch(WELL_MODEL).then((res) => {
			if (!res) return
			lay(kit, res, 'anchors', metal(kit))
			lay(kit, res, 'pan', metal(kit))
			lay(kit, res, 'rails', slim(kit))
			for (const { id } of WELL_STRINGS) lay(kit, res, 'post_' + id, slim(kit))
		})
	}
}

/** 掉下去的地塊往哪一側翻 */
const TIP = { middle: [0.5, 0.16], east: [0.34, -0.42], perch: [-0.3, 0.5] }
const FALL = 1.9

/** 一條弦與它吊著的那塊地：斷了就甩開，地跟著翻下去 */
class Hung {
	constructor(line, deck, pin, holds) {
		Object.assign(this, { line, deck, pin, holds, t: -1 })
		this.home = pin.position.clone()
		this.level = deck.position.y
	}
	drop(instant) {
		if (this.t >= 0) return
		this.t = instant ? FALL : 0
		this.line.snap(instant)
		if (instant) this.deck.visible = this.pin.visible = false
	}
	mend() {
		if (this.t < 0) return
		this.t = -1
		this.line.mend()
		this.deck.visible = this.pin.visible = true
		this.deck.position.y = this.level
		this.deck.rotation.set(0, 0, 0)
		this.pin.position.copy(this.home)
		this.pin.rotation.set(0, 0, 0)
	}
	step(dt) {
		this.line.step(dt)
		if (this.t < 0 || this.t >= FALL) return
		const t = (this.t = Math.min(FALL, this.t + dt))
		// 先一頓、歪一邊，再整塊掉
		const lean = Math.min(1, t / 0.35) ** 2 * 0.35 + Math.max(0, t - 0.25) ** 1.6
		const [x, z] = TIP[this.holds]
		this.deck.rotation.set(x * lean, 0, z * lean)
		this.deck.position.y =
			this.level - 0.12 * Math.min(1, t / 0.1) - 5.4 * Math.max(0, t - 0.16) ** 2
		this.pin.position.set(
			this.home.x + 1.6 * t,
			this.home.y + 3.4 * t - 5 * t * t,
			this.home.z + 1.1 * t,
		)
		this.pin.rotation.set(9 * t, 4 * t, 7 * t)
		if (t >= FALL) this.deck.visible = this.pin.visible = false
	}
}

/** 讓旋轉的軸心在自己的正中央 */
function centred(mesh) {
	const box = new THREE.Box3().setFromObject(mesh)
	const c = box.getCenter(new THREE.Vector3())
	const pivot = new THREE.Group()
	const inner = new THREE.Group()
	mesh.parent?.remove(mesh)
	inner.position.copy(c)
	mesh.position.sub(c)
	pivot.add(inner)
	inner.add(mesh)
	return { pivot, inner }
}

export class WellStrings extends Piece {
	id = 'wellstrings'
	later = true
	hung = []
	build(kit) {
		return kit.fetch(WELL_MODEL).then((res) => {
			if (!res) return
			this.fx = kit.fx
			this.hung = WELL_STRINGS.map(({ id, holds }) => {
				const { from, to, cut } = ENDS[id]
				const axis = id === 'cross' ? 0 : 2
				const line = new TautLine(metal(kit), {
					from,
					to,
					at: (cut[axis ? 1 : 0] - from[axis]) / (to[axis] - from[axis]),
				})
				kit.stageRig.add(line.group)
				const deck = lay(kit, res, 'hung_' + holds, tread(kit))
				if (holds === 'perch') kit.relief.stamp(kit.THREE, kit.stageRig, deck)
				const pin = lay(kit, res, 'pin_' + id, metal(kit))
				const parts = [deck, pin].map(centred)
				for (const { pivot } of parts) kit.stageRig.add(pivot)
				return new Hung(line, parts[0].inner, parts[1].inner, holds)
			})
			this.settle(kit, true)
		})
	}
	/** 還繃著的弦 */
	wires() {
		return WELL_STRINGS.filter((_, i) => this.hung[i]?.t < 0).map(({ id }) => ({ id, ...ENDS[id] }))
	}
	settle(kit, instant = false) {
		for (const h of this.hung) {
			if (holds(kit, h.holds)) h.mend()
			else if (h.t < 0) {
				h.drop(instant)
				if (!instant) this.burst(h)
			}
		}
	}
	burst({ holds }) {
		const { at } = DECKS.find((d) => d.id === holds)
		const x = (at.x0 + at.x1) / 2
		for (const k of [0.15, 0.5, 0.85])
			this.fx?.smoke?.({
				x,
				y: 0.3,
				z: at.z0 + (at.z1 - at.z0) * k,
				size: 1.8,
				color: 0x8a7c66,
				vy: 0.4,
				life: 1400,
			})
		this.fx?.sound?.('collapse')
	}
	on(event) {
		if (event.type === 'reshape') this.settle(event.kit)
		if (event.type === 'pluck') this.pluck(event.string, event.power)
	}
	/** 沿弦開槍時由動作那邊叫 */
	pluck(id, power = 1) {
		this.hung[WELL_STRINGS.findIndex((s) => s.id === id)]?.line.pluck(power)
	}
	step(dv) {
		for (const h of this.hung) h.step(dv / 1000)
	}
}

/** 搭在吊籃上的梯子：吊籃掉了，它跟著往外倒進井裡 */
export class WellLadder extends YardLadders {
	id = 'wellladder'
	t = -1
	ladders(kit) {
		return kit.stageRig.children.filter((o) => o.userData.kind === 'ladder')
	}
	build(kit) {
		return Promise.resolve(super.build(kit)).then(() => {
			this.rest = this.ladders(kit).map((o) => [o, o.position.clone(), o.quaternion.clone()])
			this.settle(kit, true)
		})
	}
	on(event) {
		if (event.type === 'reshape') this.settle(event.kit)
	}
	settle(kit, instant = false) {
		const up = holds(kit, 'perch')
		if (up === this.t < 0) return
		this.t = up ? -1 : instant ? FALL : 0
		for (const [o, at, turn] of this.rest ?? []) {
			o.visible = up || !instant
			o.position.copy(at)
			o.quaternion.copy(turn)
		}
	}
	step(dv) {
		if (this.t < 0 || this.t >= FALL) return
		const dt = dv / 1000,
			t = (this.t = Math.min(FALL, this.t + dt))
		for (const [o, at] of this.rest) {
			o.rotateX(-dt * Math.min(2.4, t * 3))
			o.position.set(at.x + 0.9 * t, at.y - 5.4 * Math.max(0, t - 0.2) ** 2, at.z)
			o.visible = t < FALL
		}
	}
}
