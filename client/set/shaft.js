// 第 11 層風井的布景：棧道、吊橋、絞盤台、繫繩柱、絞盤。模型在 tools/world/build_shaft.py，座標就是場上的位置
import * as THREE from 'three/webgpu'
import { vec4 } from 'three/tsl'
import { fadeable } from '../world/world.js'
import { DeckSkin, Piece } from './piece.js'
import { ClothStrip, DustDrift, RopeSway, readGale } from './wind.js'

const MODEL = 'shaft.glb'
const WHOLE = ['northW', 'northE', 'south', 'eastN', 'eastS', 'stage', 'west', 'bridge']
const BROKEN = ['westN', 'plank', 'westS', 'stubN']
const KEEP = ['northW', 'northE', 'south', 'eastN', 'eastS', 'stage']
const WOOD = [
	...WHOLE,
	...BROKEN,
	'posts',
	'winchE',
	'winchW',
	'frame',
	'fallenWest',
	'fallenBridge',
]

function lay(kit, res, name, material) {
	const m = res.scene.getObjectByName(name)
	if (!m) throw new Error(`${MODEL} 裡沒有「${name}」`)
	m.material = material
	m.castShadow = m.receiveShadow = true
	return m
}

const broken = (kit) =>
	!kit.def.floor.some((r) => r.x0 === -8 && r.x1 === -4.8 && r.z0 === -3.6 && r.z1 === 5)

/** 井口天光把共用木料照得太亮；測試裡的假材質沒有 colorNode，原樣用 */
function woodOf(kit) {
	if (!kit.plank?.colorNode) return kit.plank
	if (!kit.shaftWood) {
		const m = kit.plank.clone()
		m.colorNode = vec4(kit.plank.colorNode.rgb.mul(0.68), 1)
		kit.shaftWood = m
	}
	return kit.shaftWood
}

/** 能走的木面：完好與塌後兩套，換 Layout 時對調 */
export class ShaftWalk extends DeckSkin {
	id = 'shaftwalk'
	later = true
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			this.kit = kit
			this.whole = WHOLE.map((name) => lay(kit, res, name, woodOf(kit)))
			this.bits = BROKEN.map((name) => lay(kit, res, name, woodOf(kit)))
			this.keep = KEEP.map((name) => this.whole[WHOLE.indexOf(name)])
			for (const m of [...this.whole, ...this.bits]) {
				m.castShadow = false
				kit.stageRig.add(m)
			}
			const stage = this.whole[WHOLE.indexOf('stage')]
			if (stage) kit.relief.stamp(kit.THREE, kit.stageRig, stage)
			this.settle(kit)
		})
	}
	settle(kit) {
		const down = broken(kit)
		for (const m of this.whole || []) m.visible = !down || this.keep.includes(m)
		for (const m of this.bits || []) m.visible = down
	}
	on(event) {
		if (event.type === 'reshape') this.settle(event.kit)
	}
}

/** 吊橋與西側棧道：塌的時候掉進井裡 */
export class ShaftBreak extends Piece {
	id = 'shaftbreak'
	later = true
	fall = 720
	wait = 280
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			this.west = lay(kit, res, 'fallenWest', woodOf(kit))
			this.span = lay(kit, res, 'fallenBridge', woodOf(kit))
			this.frame = lay(kit, res, 'frame', woodOf(kit))
			kit.stageRig.add(this.west, this.span, this.frame)
			kit.above?.push({ object: this.frame, mats: fadeable(this.frame) })
			this.homeW = this.west.position.y
			this.homeS = this.span.position.y
			this.settle(kit, true)
			this.left = 0
			this.fx = kit.fx
		})
	}
	settle(kit, instant = false) {
		const down = broken(kit)
		if (this.down === down && !instant) return
		this.down = down
		this.west.visible = this.span.visible = down
		this.left = down && !instant ? this.fall + this.wait : 0
		if (down && instant) {
			this.west.position.y = this.homeW
			this.span.position.y = this.homeS
		}
		if (!down) {
			this.west.position.y = this.homeW
			this.span.position.y = this.homeS
		}
	}
	on(event) {
		if (event.type === 'reshape') this.settle(event.kit)
	}
	step(dv) {
		if (!this.left) return
		this.left = Math.max(0, this.left - dv)
		const k = Math.min(1, this.left / this.fall)
		const show = this.left < this.fall
		this.west.visible = this.span.visible = show
		this.west.position.y = this.homeW + 2.8 * k * (2 - k)
		this.span.position.y = this.homeS + 3.4 * k * (2 - k)
		if (!this.left) this.land()
	}
	land() {
		const { fx } = this
		if (!fx) return
		for (const [x, z] of [
			[-5.6, 0.4],
			[0, 0.6],
			[0, -2.2],
		]) {
			fx.smoke({ x, y: 0.4, z, size: 2.4, color: 0x8a9298, vy: 0.5, life: 1600 })
		}
		fx.sound('collapse')
		fx.onRubble(true, null)
	}
}

/** 繫繩柱與絞盤：玩法上抓得住、搆得到低飛的牠 */
export class ShaftGear extends Piece {
	id = 'shaftgear'
	later = true
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			const posts = lay(kit, res, 'posts', woodOf(kit))
			kit.stageRig.add(posts)
			for (const name of ['winchE', 'winchW']) {
				const m = lay(kit, res, name, woodOf(kit))
				kit.stageRig.add(m)
				kit.relief.stamp(kit.THREE, kit.stageRig, m)
			}
		})
	}
}

/** 繩、布條、塵絮：跟著這回合的風動；布條再淡一層指向下一陣 */
export class ShaftWind extends Piece {
	id = 'shaftwind'
	later = true
	borne = []
	build(kit) {
		this.kit = kit
		const cloth = (
			kit.cloth || new THREE.MeshStandardMaterial({ color: 0x8a8074, roughness: 0.9 })
		).clone()
		cloth.side = THREE.DoubleSide
		cloth.color?.set(0x6a6258)
		const rope = woodOf(kit)
		const spots = [
			[-2.6, 5.8],
			[2.6, 5.8],
			[-5.6, 4.2],
			[-5.6, -4.4],
			[2.6, -4.4],
			[5.6, 1.6],
			[-1.3, 0.6],
			[1.3, 0.6],
		]
		for (const [x, z] of spots) {
			const strip = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 1.2), cloth)
			strip.position.set(x, 1.15, z)
			strip.castShadow = false
			kit.stageRig.add(strip)
			this.borne.push(new ClothStrip(strip))
			const line = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.018, 1.15, 5), rope)
			line.position.set(x + 0.1, 0.58, z)
			kit.stageRig.add(line)
			this.borne.push(new RopeSway(line, 1.15))
		}
		// 下一陣：井沿柱上較淡的布，只指向接下來要吹的方向
		this.nextMarks = []
		const nextCloth = cloth.clone()
		nextCloth.transparent = true
		nextCloth.opacity = 0.7
		nextCloth.side = THREE.DoubleSide
		for (const [x, z] of [
			[-2.6, 5.8],
			[2.6, 5.8],
			[-5.6, -4.4],
			[2.6, -4.4],
		]) {
			const m = new THREE.Mesh(new THREE.PlaneGeometry(0.16, 1.05), nextCloth)
			m.position.set(x + 0.22, 1.55, z)
			kit.stageRig.add(m)
			const piece = new ClothStrip(m)
			this.nextMarks.push(piece)
			this.borne.push(piece)
		}
		this.dust = new THREE.Group()
		const flake = new THREE.MeshStandardMaterial({
			color: 0xc5d0d4,
			roughness: 1,
			transparent: true,
			opacity: 0.28,
			side: THREE.DoubleSide,
			depthWrite: false,
		})
		const chip = new THREE.PlaneGeometry(0.045, 0.045)
		for (let i = 0; i < 22; i++) {
			const p = new THREE.Group()
			const a = new THREE.Mesh(chip, flake)
			const b = new THREE.Mesh(chip, flake)
			b.rotation.y = Math.PI / 2
			p.add(a, b)
			p.position.set(
				(Math.random() - 0.5) * 14,
				0.8 + Math.random() * 4,
				(Math.random() - 0.5) * 14,
			)
			this.dust.add(p)
			this.borne.push(new DustDrift(p, { x0: -8, x1: 8, z0: -7, z1: 8.6, y0: 0.4, y1: 6 }))
		}
		kit.stageRig.add(this.dust)
	}
	step(dv) {
		const dt = dv / 1000
		const { now, next } = readGale(this.kit)
		for (const b of this.borne) {
			const gust = this.nextMarks.includes(b) ? next : now
			b.blow(gust, dt)
		}
	}
	on(event) {
		if (event.type === 'reshape') this.kit = event.kit
	}
}

export { WOOD }
