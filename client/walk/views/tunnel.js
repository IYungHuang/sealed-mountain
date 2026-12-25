// 坑道裡的一段路：岩壁、坑木、沿路的燈、撿得到的東西。新的一段＝一份燈與尺寸，加上自己的布置。
import * as THREE from 'three/webgpu'
import { attribute, cameraPosition, positionWorld } from 'three/tsl'
import { inBox } from '../../../src/rules/walk/ground.ts'
import { inkModel } from '../../gfx/ink.js'
import { Bounce } from '../../gfx/matter/bounce.js'
import { matterOf } from '../../gfx/matter/index.js'
import { Swing } from '../../set/sway.js'
import { flames } from '../../world/world.js'
import { wickOf } from '../lamps.js'
import { WalkWorld } from '../walkWorld.js'

/** 燈底下的地面把光反上來 */
export const lampBounces = (lamps) =>
	lamps.map(
		(l) =>
			new Bounce({
				at: [l.at[0], l.floor + 0.25, l.at[2]],
				r: l.r * 0.5,
				tint: l.tint.map((c) => c * 1.5 * l.gain),
			}),
	)
/** 燈下貼著地的一團霧 */
export const bank = (l, rise = 0.05, wide = 2.6, high = 0.5) => [
	l.at[0],
	l.floor + rise,
	l.at[2],
	wide,
	high,
]

export class TunnelView extends WalkWorld {
	/** 沿路的燈，見 lamps.js */
	lamps = []
	/** 各段的範圍，與規則同一份 */
	rooms = {}
	/** 頂板離地多高（樑底），鏡頭不能超過 */
	lids = {}
	/** 主光從哪個方向來，走到哪一段附近就偏向哪一個：[x, z, 方向] */
	suns = []
	/** 掛著會晃的 */
	swings = []
	/** 地面一震就跳一下的 */
	jitters = []
	quake = 0

	open() {
		this.wicks = this.lamps.filter((l) => l.kind !== 'none').map(wickOf)
		return super.open()
	}
	sunAt(p) {
		const out = new THREE.Vector3()
		let sum = 0
		for (const [x, z, dir] of this.suns) {
			const w = Math.exp(-1.6 * Math.hypot(p.x - x, p.z - z))
			out.addScaledVector(new THREE.Vector3(...dir), w)
			sum += w
		}
		return out.divideScalar(sum || 1).setLength(14)
	}
	lidAt(p) {
		for (const id in this.lids) if (inBox(this.rooms[id], p)) return this.lids[id]
		return Infinity
	}
	/** 岩壁、地面、坑木、石灰記號：建模時就擺在場上的位置，節點名的開頭就是材料。
	 * matters：floor 與 rock 用哪一種石頭；more：這一段自己的材質 */
	async hewn(file, { floor, rock }, more = {}) {
		const res = await this.load(file)
		if (!res) return
		const seen = attribute('color'),
			by = {
				floor: matterOf(floor).ground(seen),
				rock: matterOf(rock).ground(seen),
				wood: matterOf('timber').ground(seen),
				lime: new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 1 }),
				...more,
			}
		by.stove = by.crumbs = by.rock
		// 貼到鏡頭前面的坑木散開，不擋著人
		by.wood.alphaHash = true
		by.wood.opacityNode = positionWorld.sub(cameraPosition).length().smoothstep(0.7, 2)
		for (const m of [...res.scene.children]) {
			const kind = m.name.split('_')[0]
			// 沒有登記材料的，是別的場景（戰鬥）才用得到的零件
			if (!by[kind]) continue
			m.material = by[kind]
			m.receiveShadow = true
			m.castShadow = kind === 'wood' || kind === 'stove'
			this.root.add(m)
		}
	}
	/** 一箱擺設：回傳 put(名字, x, y, z, 轉角, { roll, size }) */
	async placer(file, ink = { flat: 0.4, sat: 0.7, gain: 1.5, brush: 7, rim: 0.9 }) {
		const res = await this.load(file)
		if (!res) return null
		inkModel(res.scene, ink)
		return (name, x, y, z, turn = 0, { roll = 0, size = [1, 1, 1] } = {}) => {
			const m = res.scene.getObjectByName(name).clone()
			m.position.set(x, y, z)
			m.rotation.set(0, turn, roll, 'YXZ')
			m.scale.set(...size)
			m.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))
			this.root.add(m)
			return m
		}
	}
	/** 照這段路的燈擺上燈具與火苗；put 的那一箱要有 lamp 與 candle */
	hangLamps(put) {
		const fires = []
		this.wicking = []
		for (const l of this.lamps) {
			const [x, y, z] = l.at,
				first = fires.length
			if (l.kind === 'hung') {
				const m = put('lamp', x, y - 0.2, z, x)
				// 主光從斜上方來，燈自己的影子會跑到不對的地方
				m.traverse((o) => (o.castShadow = false))
				const swing = new Swing(m, { loose: 0.8, limit: 0.35 })
				this.swings.push(swing)
				this.root.add(swing.pivot)
			}
			if (l.kind === 'set') put('lamp', x, y - 0.24, z, 0.4)
			if (l.kind === 'candle') put('candle', x, y - 0.17, z, 0.2)
			if (l.kind === 'coals')
				for (const dx of [-0.14, 0.02, 0.16])
					fires.push({ x: x + dx, y: y - 0.02, z: z + dx * 0.6, w: 0.3, h: 0.36, gain: 0.5 })
			else if (l.kind !== 'none')
				fires.push({
					x,
					y: y - (l.kind === 'candle' ? 0.03 : 0.07),
					z,
					w: 0.075,
					h: 0.17,
					gain: 1.5,
				})
			for (let i = first; i < fires.length; i++) this.wicking.push([l, fires[i]])
		}
		this.fire = flames(fires)
		this.root.add(this.fire)
		this.trim()
	}
	/** 火苗的大小照每一盞還剩多少 */
	trim() {
		const size = this.fire?.geometry.getAttribute('aSize')
		if (!size) return
		this.wicking.forEach(([{ lit = 1 }, f], i) => size.setXY(i, f.w * lit, f.h * lit))
		size.needsUpdate = true
	}
	/** 讓一盞燈剩下 k 成；熄掉之後那盞真的燈就不再靠過去 */
	dim(lamp, k) {
		if (lamp.lit === k) return
		lamp.lit = k
		this.trim()
		if (!k) this.wicks = this.lamps.filter((l) => l.kind !== 'none' && l.lit !== 0).map(wickOf)
	}
	/** 撿得到的東西：put(觸發的 id, 哪一箱, 節點名, [x, y, z], { size, turn }) */
	async pickups() {
		const [charms, mess, flasks, items] = await Promise.all(
			['charms.glb', 'mess.glb', 'flasks.glb', 'items.glb'].map((f) => this.load(f)),
		)
		this.props = {}
		for (const res of [charms, mess, flasks, items])
			if (res) inkModel(res.scene, { flat: 0.35, sat: 0.8, gain: 1.7, brush: 7, rim: 1.6 })
		const put = (id, src, name, at, { size = 1, turn = [0, 0, 0] } = {}) => {
			const from = src?.scene.getObjectByName(name)
			if (!from) return
			const m = from.clone()
			m.position.set(...at)
			m.rotation.set(...turn)
			m.scale.multiplyScalar(size)
			m.traverse((o) => o.isMesh && (o.castShadow = o.receiveShadow = true))
			this.root.add(m)
			this.props[id] = m
		}
		return { put, charms, mess, flasks, items }
	}
	shake(k) {
		this.quake = Math.max(this.quake, k)
		for (const s of this.swings) s.kick({ x: 0, z: 3 }, 1.6 * k)
	}
	flicker(t) {
		super.flicker(t)
		this.lamps.forEach((l, i) => {
			l.level.value =
				(l.lit ?? 1) *
				(1 - l.flicker * (0.5 + 0.3 * Math.sin(t * 5.1 + i * 2) + 0.2 * Math.sin(t * 13.7 + i * 5)))
		})
	}
	step(dt, t) {
		for (const s of this.swings) s.step(dt * 1000)
		this.hop = Math.max(0, (this.hop || 0) - dt * 5)
		this.jitters.forEach((m, i) => {
			m.userData.y ??= m.position.y
			m.position.y = m.userData.y + Math.abs(Math.sin(t * 60 + i * 1.7)) * 0.012 * this.hop
		})
		this.quake = Math.max(0, this.quake - dt * 1.4)
	}
}
