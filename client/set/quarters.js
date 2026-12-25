// 第 6～10 層礦工住處的布景：街面、四間屋子、地縫與小擺設。模型在 tools/world/build_quarters.py 做，座標就是場上的位置
import * as THREE from 'three/webgpu'
import { mx_noise_float, uniform, uv, vec2, vec3, vec4 } from 'three/tsl'
import { cell } from '../gfx/fx.tsl.js'
import { inkModel } from '../gfx/ink.js'
import { fadeable } from '../world/world.js'
import { host } from './kit.js'
import { shakenAt } from '../game/impact.js'
import { DeckSkin, Piece } from './piece.js'
import { Swing } from './sway.js'

const MODEL = 'quarters.glb'
const STREETS = ['north', 'middle', 'square', 'south']
const NOWHERE = { x0: 99, x1: 99, z0: 99, z1: 99 }
/** 每一間由哪幾件組成；整間一起淡出。top：屋頂走得上去，要吃地上的元素；上面的東西照材料分成三件，見 tools/world/rooftop.py。lamps：掛在牆上沒點亮的提燈 */
const HOUSES = [
	{ parts: ['houseL'], top: 'roofL', lamps: [['bucket', -2.62, 1.86, 2.5, 1.9]] },
	{ parts: ['houseR'], top: 'roofR' },
	{
		parts: ['tall', 'slates', 'chimney'],
		lamps: [
			['lantern', -2.12, 1.42, -0.2, 1.57],
			['lantern', -5.1, 1.42, 0.78, 0],
		],
	},
	{
		parts: ['ruin', 'rubble'],
		lamps: [
			['lantern', 2.12, 1.05, 3.9, -1.57],
			['lantern', 5.4, 1.12, 5.18, 0],
		],
	},
]

function lay(kit, res, name, material) {
	const m = res.scene.getObjectByName(name)
	if (!m) throw new Error(`${MODEL} 裡沒有「${name}」`)
	m.material = material
	m.castShadow = m.receiveShadow = true
	return m
}

/** 小擺設的模型；材質只換一次，誰要用都從這裡拿 */
const dressed = new WeakSet()
const trinkets = (kit) =>
	kit.fetch('trinkets.glb').then((res) => {
		if (res && !dressed.has(res)) {
			dressed.add(res)
			inkModel(res.scene, { flat: 0.35, sat: 0.6, gain: 1.5, brush: 7, rim: 1.1 })
		}
		return res
	})
function trinket(res, [name, x, y, z, turn]) {
	const m = res.scene.getObjectByName(name).clone()
	m.position.set(x, y, z)
	m.rotation.y = turn
	m.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))
	return m
}

export class StreetFloor extends DeckSkin {
	id = 'street'
	later = true
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			for (const name of STREETS) {
				const m = lay(kit, res, name, kit.stone)
				m.castShadow = false
				kit.stageRig.add(m)
			}
		})
	}
}

const dist = (a, b) => Math.hypot(a.x - b.x, a.z - b.z)
/** 屋簷上一圈的點，略低於最高處 */
function eavesOf(house) {
	const { min, max } = new THREE.Box3().setFromObject(house),
		y = min.y + (max.y - min.y) * 0.72,
		out = []
	for (const k of [0.15, 0.5, 0.85]) {
		const x = min.x + (max.x - min.x) * k,
			z = min.z + (max.z - min.z) * k
		out.push({ x, y, z: min.z }, { x, y, z: max.z }, { x: min.x, y, z }, { x: max.x, y, z })
	}
	return out
}

/** 屋子：場地的骨架，只有擋到人或鏡頭進到裡面時才整間淡出 */
export class Housing extends Piece {
	id = 'housing'
	later = true
	/** 掛著的提燈，與每一間屋簷上會落灰的地方 */
	swings = []
	eaves = []
	build(kit) {
		this.fx = kit.fx
		// 先登記，梯子才知道自己靠著哪一間
		const owners = HOUSES.map(({ top }) =>
			host(kit, kit.def.zones.find((q) => q.id === top)?.at || NOWHERE),
		)
		return Promise.all([kit.fetch(MODEL), trinkets(kit)]).then(([res, extra]) => {
			if (!res) return
			HOUSES.forEach(({ parts, top, lamps = [] }, i) => {
				const owner = owners[i],
					house = new THREE.Group()
				for (const name of parts) house.add(lay(kit, res, name, kit.masonry))
				// 釘死門的木板跟著屋子一起淡出
				house.add(lay(kit, res, 'boards_' + parts[0], kit.plank))
				if (top) {
					house.add(lay(kit, res, top, kit.stone))
					const by = { stone: kit.masonry, wood: kit.plank, cloth: kit.cloth }
					for (const [kind, material] of Object.entries(by)) {
						const m = res.scene.getObjectByName(`${kind}_${parts[0]}`)
						// 桿子、棧板又細又長，不能因為它們就把整間屋子收掉
						if (!m) continue
						lay(kit, res, m.name, material)
						if (kind !== 'wood') house.add(m)
						else owner.mats.push(...fadeable(m)) && owner.object.add(m)
					}
				}
				this.eaves.push(eavesOf(house))
				if (extra)
					for (const lamp of lamps) {
						const hung = new Swing(trinket(extra, lamp))
						this.swings.push(hung)
						house.add(hung.pivot)
					}
				owner.mats.push(...fadeable(house))
				owner.object.add(house)
				owner.solid = house
				kit.stageRig.add(owner.object)
				// 不記進高度圖：巷子太窄，鏡頭一繞開屋子人就掉到畫面底下。改成鏡頭照原本的構圖走，擋到人的那間讓開
				kit.near.push(owner)
			})
		})
	}
	/** 地面一震：提燈盪起來，近的屋簷抖下一層灰 */
	on(event) {
		if (event.type !== 'shock') return
		const { at, power, step } = event
		for (const s of this.swings) s.kick(at, 2.6 * shakenAt(power, dist(s.pivot.position, at), 10))
		if (step) return
		for (const eaves of this.eaves)
			for (const p of eaves) {
				const k = shakenAt(power, dist(p, at))
				if (k < 0.15 || Math.random() > 0.35 + k * 0.4) continue
				this.fx.smoke({ ...p, size: 0.5 + 0.5 * k, color: 0x77706a, vy: -1.1, life: 1100 })
				this.fx.sparks({
					...p,
					count: Math.round(6 * k) + 2,
					speed: 0.5,
					dy: -0.6,
					color: 0x2f2a22,
					life: 0.9,
					size: 0.022,
					spread: 0.5,
				})
			}
	}
	step(dv) {
		for (const s of this.swings) s.step(dv)
	}
}

/** 地縫：每一處會冒毒氣的地方地上都先裂著，冒的時候縫裡才亮。玩家一開始就看得出之後還有哪裡會冒 */
export class VentCracks extends Piece {
	id = 'vents'
	later = true
	size = 1.5
	/** 每一處：位置、現在多亮、要變多亮 */
	vents = []
	build(kit) {
		const spots = new Map()
		for (const layout of kit.def.layouts || [kit.def])
			for (const s of layout.springs || []) spots.set([s.x, s.z].join(), s)
		this.vents = [...spots].map(([key, s], i) => {
			const lit = uniform(0)
			const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.skin(lit, i * 4.7))
			m.rotation.x = -Math.PI / 2
			m.position.set(s.x, 0.372, s.z)
			m.scale.setScalar(this.size)
			m.renderOrder = 2
			kit.stageRig.add(m)
			return { key, lit, to: 0 }
		})
		this.open(kit)
	}
	skin(lit, seed) {
		const m = new THREE.MeshBasicNodeMaterial({
			transparent: true,
			depthWrite: false,
			polygonOffset: true,
			polygonOffsetFactor: -2,
		})
		const p = uv().sub(0.5).mul(2)
		const bent = p.add(
			vec2(mx_noise_float(p.mul(2).add(seed)), mx_noise_float(p.mul(2).sub(seed)))
				.mul(0.22)
				.add(vec2(mx_noise_float(p.mul(9)), mx_noise_float(p.mul(9).add(5))).mul(0.045)),
		)
		const gap = cell(bent.mul(1.5).add(seed)).y
		// 越靠中央裂得越開，到邊上收成髮絲
		const wide = p.length().smoothstep(0.1, 1).oneMinus().mul(0.2).add(0.012)
		const line = gap.div(wide).smoothstep(0.55, 1).oneMinus()
		const reach = p
			.length()
			.add(mx_noise_float(p.mul(3).add(seed)).mul(0.3))
			.smoothstep(0.6, 0.95)
		const deep = gap.div(wide).smoothstep(0, 0.7).oneMinus()
		m.colorNode = vec4(
			vec3(0.004, 0.005, 0.003).add(vec3(0.07, 0.085, 0.008).mul(deep).mul(lit)),
			line.mul(reach.oneMinus()).mul(0.94),
		)
		return m
	}
	open(kit) {
		const now = new Set((kit.def.springs || []).map((s) => [s.x, s.z].join()))
		for (const v of this.vents) v.to = now.has(v.key) ? 1 : 0
	}
	on(event) {
		if (event.type === 'reshape') this.open(event.kit)
	}
	step(dv) {
		for (const v of this.vents) v.lit.value += (v.to - v.lit.value) * (1 - Math.exp(-dv * 0.002))
	}
}

/** [名字, x, 離地, z, 轉角]：都貼著牆根或在走不到的地方，不能讓人以為可以拿 */
const THINGS = [
	['cart', -6.6, 0.35, 10.9, 0.35],
	['cart', 7.7, 0.35, -5.95, 1.62],
	['bucket', -2.62, 0.35, 1.0, 0.6],
	['bucket', 2.62, 0.35, 2.02, 2.2],
	['bucket', -6.02, 0.35, -2.62, 4],
]
/** 靠牆的水桶與礦車 */
export class Trinkets extends Piece {
	id = 'trinkets'
	later = true
	build(kit) {
		return trinkets(kit).then((res) => {
			if (!res) return
			for (const thing of THINGS) {
				const m = trinket(res, thing)
				kit.stageRig.add(m)
				if (thing[0] === 'cart') kit.relief.stamp(kit.THREE, kit.stageRig, m)
			}
		})
	}
}
