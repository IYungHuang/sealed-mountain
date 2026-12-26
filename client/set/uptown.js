// 舊地城的樓上：洗衣房、石台、鷹架、高橋、閣樓、吊籃、濕布捆。模型在 tools/world/uptown.py。
// 有沒有鷹架讀規則現在的地面（kit.def），這裡不認得是哪一場、第幾階段。
import * as THREE from 'three/webgpu'
import { attribute } from 'three/tsl'
import { fadeable } from '../world/world.js'
import { host } from './kit.js'
import { MillRace } from './millrace.js'
import { Glint } from '../water/skin.js'
import { Lifeline } from '../game/buffet.js'
import { Piece } from './piece.js'
import { matterOf } from '../gfx/matter/index.js'
import { lamplight, MODEL, pick, spill, TOP } from './townkit.js'

const zone = (kit, id) => kit.def.zones.find((q) => q.id === id)
const device = (kit, id) => (kit.def.devices || []).find((d) => d.id === id)

/** 石頭砌的一座高台：走得上去，擋到人時整座讓開 */
class StoneBlock extends Piece {
	later = true
	/** 規則裡是哪一區；沒有這一區的場次，照這個範圍讓開 */
	zone = ''
	at = { x0: 0, x1: 0, z0: 0, z1: 0 }
	/** 每種材質用模型裡的哪幾件；細長的木頭不拿來判斷擋不擋路 */
	parts = { masonry: [], stone: [], dyed: [], plank: [] }
	build(kit) {
		const owner = host(kit, zone(kit, this.zone)?.at ?? this.at)
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			const block = new THREE.Group()
			for (const [matter, names] of Object.entries(this.parts))
				for (const name of names)
					(matter === 'plank' ? owner.object : block).add(pick(res, name, kit[matter]))
			owner.object.add(block)
			owner.mats.push(...fadeable(owner.object))
			owner.solid = block
			kit.stageRig.add(owner.object)
			kit.near.push(owner)
		})
	}
}
export class WashHouse extends StoneBlock {
	id = 'washhouse'
	zone = 'washhouse'
	parts = {
		masonry: ['wash', 'stone_wash'],
		stone: ['washroof', 'washstairs'],
		dyed: ['cloth_wash'],
		plank: ['wood_wash'],
	}
}
export class TownLanding extends StoneBlock {
	id = 'townlanding'
	zone = 'landing'
	at = { x0: -8, x1: -6, z0: -7.6, z1: -2.4 }
	parts = { masonry: ['landing'], stone: ['landroof', 'landstairs'], dyed: [], plank: [] }
}

/** 東牆後面的大水車，和關它的把手 */
export class TownMill extends MillRace {
	file = MODEL
	glints = [
		// 高處漏下來的冷光、對岸亮著的兩扇窗、街上那支火把
		new Glint({ at: [13.4, 20, -3.5], color: [0.55, 0.75, 0.85], wide: 5 }),
		new Glint({ at: [13.8, 1.3, 6.2], color: [0.36, 0.17, 0.06], wide: 2 }),
		new Glint({ at: [13.8, 6.8, 0.9], color: [0.3, 0.14, 0.05], wide: 2 }),
		new Glint({ at: [8.3, 2.9, 3.8], color: [0.34, 0.16, 0.055], wide: 2 }),
	]
	build(kit) {
		return super.build(kit).then(() =>
			kit.fetch(MODEL).then((res) => {
				if (!res) return
				kit.stageRig.add((this.handle = pick(res, 'sluice', kit.plank)))
				this.settle(kit)
			}),
		)
	}
	/** 沒有水閘可拉的場次不擺把手 */
	settle(kit) {
		this.handle.visible = !!device(kit, 'sluice')
	}
	on(event) {
		super.on(event)
		if (event.type === 'reshape' && this.handle) this.settle(event.kit)
	}
}

/** 橋與閣樓：木頭搭的，擋到人才讓開 */
export class HighWalks extends Piece {
	id = 'highwalks'
	later = true
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			for (const [wood, cloth] of [['footbridge'], ['loft', 'sheets']]) {
				const object = new THREE.Group()
				object.add(pick(res, wood, kit.plank))
				if (cloth) object.add(pick(res, cloth, kit.hung))
				kit.stageRig.add(object)
				kit.near.push({ object, mats: fadeable(object), people: true })
			}
		})
	}
}

/** 高橋東端的檢修門：從第五層那一邊閂上。門縫有光，看得到還有一條路，現在走不過去 */
export class EastDoor extends Piece {
	id = 'eastdoor'
	later = true
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			kit.stageRig.add(
				pick(res, 'eastdoor', matterOf('wrought').ground(attribute('color'))),
				pick(res, 'eastlight', lamplight(), false),
				spill({ at: [8.62, 4.5 + TOP + 0.07, -7.08], yaw: -Math.PI / 2, wide: 0.95, far: 1.9 }),
			)
		})
	}
}

/** 會被拉倒的木架：預告時鏈子繃在上面、整座歪著抖；下一回合往外倒，落地換成一堆木頭 */
export class Scaffold extends Piece {
	/** 鏈子扣在架頂哪裡（相對於倒下時繞著轉的那一點） */
	static HOOK = { x: -0.1, y: 1.72, z: 0.9 }
	/** 每隔多久被拽一把，一把抖多久 */
	static TUG = 1500
	static STRAIN = 260
	static FALL = 900
	id = 'scaffold'
	later = true
	left = 0
	/** 拉著它的人現在在哪；沒有人拉是 null */
	grip = null
	tugged = 0
	sway = 0
	build(kit) {
		this.kit = kit
		this.chain = new Lifeline(
			kit.stageRig,
			matterOf('wrought').ground(attribute('color')),
			0.03,
			[0.2, 0.2, 0.21],
		)
		// 倒的時候繞著靠街那一側的腳轉
		const { x1, z0, z1 } = zone(kit, 'scaffold')?.at ?? { x1: -6, z0: -7.6, z1: -4.2 }
		this.pivot = new THREE.Group()
		this.pivot.position.set(x1, TOP + 1.5, (z0 + z1) / 2)
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			const frame = pick(res, 'scaffold', kit.plank)
			frame.position.sub(this.pivot.position)
			this.pivot.add(frame)
			this.wreck = pick(res, 'wreck', kit.plank)
			kit.stageRig.add(this.pivot, this.wreck)
			this.settle(kit)
		})
	}
	/** 現在該是哪個樣子 */
	settle(kit) {
		this.down = !zone(kit, 'scaffold') && !!zone(kit, 'footbridge')
		this.pose()
	}
	pose() {
		const t = Scaffold.STRAIN + Scaffold.FALL - this.left,
			k = this.left ? Math.max(0, t - Scaffold.STRAIN) / Scaffold.FALL : 0
		this.pivot.rotation.z = this.left
			? -0.03 * Math.min(1, t / Scaffold.STRAIN) - 1.75 * k ** 2.4
			: this.sway
		this.pivot.position.y = TOP + 1.5 - 1.1 * k ** 3
		this.pivot.visible = !this.down || this.left > 0
		this.wreck.visible = this.down && !this.left
	}
	on(event) {
		if (event.type === 'loom') this.grip = event.grip
		if (event.type !== 'reshape' || !this.pivot || !this.wreck) return
		const was = this.down
		this.settle(event.kit)
		if (was === false && this.down) {
			this.left = Scaffold.STRAIN + Scaffold.FALL
			event.kit.fx.sound?.('taut')
		}
		this.pose()
	}
	step(dv) {
		if (this.left) {
			const landing = this.left <= dv
			this.left = Math.max(0, this.left - dv)
			this.sway = 0
			this.pose()
			if (landing) this.land(this.kit)
		} else if (this.wreck && (this.grip || this.sway)) this.strain(dv, this.kit)
		this.hold()
	}
	/** 有人在拉：一把一把地拽，每一把歪得更多一點，鬆手的空檔彈回去一些 */
	strain(dv, kit) {
		if (!this.grip) this.sway *= Math.exp(-dv * 0.006)
		else {
			const was = this.tugged % Scaffold.TUG
			this.tugged += dv
			const t = this.tugged % Scaffold.TUG
			if (t < was) kit.fx.sound?.('taut')
			const pull = Math.exp(-t * 0.0035)
			this.sway = -0.045 - 0.04 * pull * Math.cos(t * 0.028) - 0.01 * pull
		}
		if (Math.abs(this.sway) < 1e-4) this.sway = 0
		this.pose()
	}
	hold() {
		if (!this.chain) return
		if (!this.grip || !this.pivot.visible) return this.chain.drop()
		const { x, y, z } = Scaffold.HOOK,
			c = Math.cos(this.pivot.rotation.z),
			s = Math.sin(this.pivot.rotation.z),
			p = this.pivot.position
		const hook = { x: p.x + x * c - y * s, y: p.y + x * s + y * c, z: p.z + z }
		this.chain.stretch(hook, this.grip(), 0.02)
	}
	land(kit) {
		const { x, y, z } = this.pivot.position
		kit.fx.sound?.('collapse')
		for (const [dx, dz, size] of [
			[0.6, -1, 1.7],
			[1.4, 0.2, 2.2],
			[0.8, 1.2, 1.8],
		])
			kit.fx.smoke?.({ x: x + dx, y: y - 1, z: z + dz, size, color: 0x6b6256, vy: 0.5, life: 1300 })
	}
}

/** 吊籃：有人搭的時候跟著他走（見 game/ride.js），沒人搭就自己上下 */
export class TownBasket extends Piece {
	static TOP = 3
	static MS = 1300
	/** 滑輪多高 */
	static PULLEY = 5.3
	id = 'basket'
	later = true
	at = 0
	to = 0
	ride = null
	spot = { x: 4.95, z: -5.4 }
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			this.mesh = pick(res, 'basket', kit.plank)
			const geo = new THREE.CylinderGeometry(0.018, 0.018, 1, 6).toNonIndexed()
			const n = geo.attributes.position.count
			geo.setAttribute(
				'color',
				new THREE.Float32BufferAttribute(
					Array.from({ length: n }, () => [0.4, 0.31, 0.19]).flat(),
					3,
				),
			)
			this.rope = new THREE.Mesh(geo, kit.plank)
			kit.stageRig.add(this.mesh, this.rope)
			this.settle(kit)
		})
	}
	settle(kit) {
		const spec = device(kit, 'basket')
		this.mesh.visible = this.rope.visible = !!spec
		if (spec) this.spot = spec.at
		this.pose()
	}
	pose() {
		const y = this.at * TownBasket.TOP,
			{ x, z } = this.spot
		this.mesh.position.set(x, TOP + y, z)
		const from = y + 2.26,
			long = Math.max(0.02, TownBasket.PULLEY - from)
		this.rope.scale.y = long
		this.rope.position.set(x, TOP + from + long / 2, z)
	}
	on(event) {
		if (event.type === 'reshape' && this.mesh) this.settle(event.kit)
		if (event.type === 'carrier' && event.id === 'basket') {
			this.to = event.up ? 1 : 0
			this.ride = event.ride ?? null
			if (event.snap) this.at = this.to
			if (this.mesh) this.pose()
		}
	}
	step(dv) {
		if (!this.mesh) return
		if (this.ride) {
			this.at = this.ride.height
			if (this.ride.done) this.ride = null
		} else if (this.at !== this.to) {
			const by = dv / TownBasket.MS
			this.at =
				this.to > this.at ? Math.min(this.to, this.at + by) : Math.max(this.to, this.at - by)
		} else return
		this.pose()
	}
}

/** 橋中央吊著的濕布捆：放開就砸下去，攤成一灘 */
export class WetBundle extends Piece {
	static FALL = 480
	static HIGH = 4.35
	id = 'bundle'
	later = true
	t = -1
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			this.load = new THREE.Group()
			this.load.add(pick(res, 'bundle', kit.dyed), (this.net = pick(res, 'net', kit.plank)))
			kit.stageRig.add(this.load)
			this.settle(kit)
		})
	}
	settle(kit) {
		const spec = device(kit, 'laundry')
		this.load.visible = !!spec
		if (spec) this.hit = spec.hit
		this.pose()
	}
	pose() {
		const k = this.t < 0 ? 0 : Math.min(1, this.t / WetBundle.FALL),
			z = -5.7 + (this.hit ? this.hit.z + 5.7 : 0) * k
		this.load.position.set(0, TOP + WetBundle.HIGH + 0.3 - (WetBundle.HIGH - 0.05) * k * k, z)
		// 落地就攤開
		const flat = this.t < 0 ? 0 : Math.min(1, Math.max(0, this.t - WetBundle.FALL) / 160)
		this.load.scale.set(1 + 0.9 * flat, 1 - 0.78 * flat, 1 + 0.9 * flat)
		if (flat) this.load.position.y = TOP + 0.05 + 1.25 * (1 - 0.78 * flat)
		if (this.net) this.net.visible = k === 0
	}
	on(event) {
		if (!this.load) return
		if (event.type === 'reshape') this.settle(event.kit)
		if (event.type === 'spent' && event.id === 'laundry') {
			this.t = event.times ? (event.snap ? 1e4 : 0) : -1
			this.pose()
		}
	}
	step(dv) {
		if (!this.load || this.t < 0 || this.t > WetBundle.FALL + 200) return
		this.t += dv
		this.pose()
	}
}
