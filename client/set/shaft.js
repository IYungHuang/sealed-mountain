// 第 11 層風井的布景：棧道、吊橋、絞盤台、繫繩柱、絞盤。模型在 tools/world/build_shaft.py，座標就是場上的位置
import * as THREE from 'three/webgpu'
import { vec4, normalWorld } from 'three/tsl'
import LEDGES from './shaftLedges.json'
import { grainwise } from '../gfx/matter/plank.js'
import { shy } from '../gfx/matter/shy.js'
import { fadeable } from '../world/world.js'
import { Moult } from './moult.js'
import { Onlookers } from './onlookers.js'
import { DeckSkin, Piece } from './piece.js'
import { AirDrift, ClothStrip, GaleLines, RopeSway, nextGust } from './wind.js'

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
	return grainwise(m)
}

const broken = (kit) =>
	!kit.def.floor.some((r) => r.x0 === -8 && r.x1 === -4.8 && r.z0 === -3.6 && r.z1 === 5)

/** 木料材質讀頂點色：整條同色 */
function dyed(geo, hue = [0.5, 0.42, 0.3]) {
	const n = geo.attributes.position.count
	geo.setAttribute(
		'color',
		new THREE.Float32BufferAttribute(
			new Float32Array(n * 3).map((_, i) => hue[i % 3]),
			3,
		),
	)
	return geo
}

/**
 * 井口天光把共用木料照得太亮；測試裡的假材質沒有 colorNode，原樣用。
 * 輪廓光只留給立著的面：鏡頭壓低時平躺的木板整片都算邊緣，會被點成一片白。
 */
function woodOf(kit) {
	if (!kit.plank?.colorNode) return kit.plank
	if (!kit.shaftWood) {
		const m = kit.plank.clone()
		m.colorNode = vec4(kit.plank.colorNode.rgb.mul(0.68), 1)
		m.ink = { ...m.ink, rim: normalWorld.y.smoothstep(0.6, 0.95).oneMinus().mul(1.1).add(0.12) }
		kit.shaftWood = m
	}
	return kit.shaftWood
}

/** 立著的東西：特寫時讓開 */
const standing = (kit) => (kit.plank?.colorNode ? shy(woodOf(kit)) : kit.plank)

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
			this.frame = lay(kit, res, 'frame', standing(kit))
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
		// 從原本的橋面高度開始往下掉，越掉越快
		this.west.position.y = this.homeW + 1.2 * k * (2 - k)
		this.span.position.y = this.homeS + 1.3 * k * (2 - k)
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
			const posts = lay(kit, res, 'posts', standing(kit))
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
	/** 掛在吊橋上的：橋塌了一起不見 */
	hung = []
	/** 這一回合與下一陣的風 */
	now = null
	next = null
	build(kit) {
		const plain = kit.cloth || new THREE.MeshStandardMaterial({ color: 0x8a8074, roughness: 0.9 })
		const cloth = kit.cloth ? shy(plain) : plain
		cloth.side = THREE.DoubleSide
		cloth.color?.set(0x6a6258)
		const rope = standing(kit)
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
			const line = new THREE.Mesh(dyed(new THREE.CylinderGeometry(0.018, 0.018, 1.15, 5)), rope)
			line.position.set(x + 0.1, 0.58, z)
			kit.stageRig.add(line)
			if (Math.abs(x) < 1.4) this.hung.push(strip, line)
			this.borne.push(new RopeSway(line, 1.15))
		}
		// 下一陣：井沿柱上較淡的布，只指向接下來要吹的方向
		this.nextMarks = []
		const nextCloth = cloth.clone()
		if (!kit.plank?.colorNode) nextCloth.transparent = true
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
		this.lines = new GaleLines()
		this.borne.push(new AirDrift(), this.lines)
	}
	step(dv) {
		const dt = dv / 1000
		for (const b of this.borne) {
			const gust = this.nextMarks.includes(b) ? this.next : this.now
			b.blow(gust, dt)
		}
	}
	on(event) {
		if (event.type === 'reshape') for (const m of this.hung) m.visible = !broken(event.kit)
		if (event.type === 'gust') this.lines?.gust()
		if (event.type !== 'wind') return
		this.now = event.now
		this.next = nextGust(event.gale, event.now)
	}
}

/** 井壁離中心多遠 */
const WALL = 11.15
/** 井壁舊棧板上的一點：along 沿牆，out 離牆多遠 */
const onLedge = ({ wall, at, y }, along, out) => {
	const far = WALL - out
	return {
		x: wall === 'N' ? at + along : wall === 'W' ? -far : far,
		y: y + 0.04,
		z: wall === 'N' ? -far : at + along,
	}
}

/** 落在棧道上的留著，其他的一路掉進井底 */
export class ShaftMoult extends Moult {
	id = 'shaftmoult'
	omens = ['scatter']
	floorAt(kit, x, z) {
		const y = kit.relief.at(x, z)
		return y > 0.1 && y < 3 ? y : null
	}
}

/** 井口木框的上緣 */
const RIM = 18.1

/** 井壁上的舊棧板與停在上面的小黑翼 */
export class ShaftFlock extends Onlookers {
	id = 'shaftflock'
	model = 'flock_wing.glb'
	eyes = [
		[0.102, 1.588, 0.808],
		[-0.088, 1.592, 0.806],
	]
	build(kit) {
		const boards = kit.fetch(MODEL).then((res) => {
			if (!res) return
			const wood = kit.plank?.colorNode ? shy(woodOf(kit), { near: 2.6, far: 5 }) : kit.plank
			for (const wall of ['N', 'E', 'W']) kit.stageRig.add(lay(kit, res, `ledges${wall}`, wood))
		})
		return Promise.all([boards, super.build(kit)])
	}
	/** 舊棧板上停得下的位置。gallery：只看不下場的那幾塊 */
	boards(gallery) {
		return LEDGES.filter((s) => !!s.gallery === gallery).flatMap((s) => {
			const n = Math.floor(s.long / 0.62)
			return Array.from({ length: n }, (_, i) =>
				onLedge(s, ((i + 0.5) / n - 0.5) * s.long * 0.94, 0.55),
			)
		})
	}
	/** 更高的棧板與井口的木框上擠滿的，只是在看 */
	gallery() {
		const perches = this.boards(true)
		for (const wall of ['N', 'W', 'E'])
			for (const along of [-7.4, -4.6, -3.7, 0.4, 1.3, 5.2, 7.9])
				perches.push(onLedge({ wall, at: 0, y: RIM }, along, 0.42))
		return { ...this.roost(), perches, count: perches.length - 4 }
	}
	roost() {
		const perches = this.boards(false)
		// 離打鬥遠的幾根繫繩柱頂也停

		for (const [x, z] of [
			[-5.55, -4.4],
			[2.65, -4.4],
			[5.66, 1.6],
		])
			perches.push({ x, y: 1.72, z })
		return {
			perches,
			count: 24,
			sky: { x: 0, z: -1, r: 7.5, low: 5, high: 10.5, pen: 9.8 },
			centre: { x: 0, z: 0.5 },
			size: [0.36, 0.5],
		}
	}
}

export { WOOD }
