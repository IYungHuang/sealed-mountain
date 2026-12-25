// 瓶罐：長什麼樣、掛在腰上、拿在手上、打破之後。規則在 src/rules/sources.ts，這裡只管畫面。
// 新增一種：在 tools/world/build_flasks.py 建模，補一個 Vessel 子類別、登記進 VESSELS。
import * as THREE from 'three/webgpu'
import { attribute, float, time } from 'three/tsl'
import { inkModel } from '../gfx/ink.js'

/** 俯視時人很小：飛行中與碎片都放大，才看得出丟的是什麼 */
export const FLY_SCALE = 1.9
const DOWN = new THREE.Vector3(0, -1, 0)

/** 一種瓶罐。at 是破掉的位置（舞台座標），v 是撞上去時的速度 */
export class Vessel {
	/** 碎片飛開的速度與往上彈多高 */
	scatter = 2.4
	rise = 2
	/** 碎片留多久（毫秒） */
	stay = 2600
	/** 打破的聲音，見 sound.js；null 是只有內容物的聲音 */
	sound = null
	constructor(node) {
		if (new.target === Vessel) throw new Error('Vessel 是抽象的')
		/** 模型裡的節點名，碎片是 <node>_0、_1… */
		this.node = node
	}
	/** 碎開當下的粉塵、火星。fx：舞台的 { sparks, smoke } */
	burst(_at, _fx) {
		throw new Error('Vessel.burst 要由子類別實作')
	}
	/** 飛在半空時身後留下什麼 */
	trail(_at, _fx) {}
}
class GlassVessel extends Vessel {
	scatter = 3.2
	rise = 2.6
	sound = 'break_glass'
	burst(at, { sparks }) {
		sparks({ ...at, count: 26, speed: 4.5, dy: 2.2, color: 0xffd9a0, life: 0.5, size: 0.02 })
	}
	trail(at, { sparks }) {
		sparks({
			...at,
			count: 5,
			speed: 0.5,
			dy: 0.6,
			color: 0xff9a40,
			life: 0.5,
			size: 0.034,
			spread: 0.14,
		})
	}
}
class ClayVessel extends Vessel {
	sound = 'break_clay'
	trail(at, { sparks }) {
		sparks({
			...at,
			count: 3,
			speed: 0.3,
			dy: -0.8,
			color: 0xd9ac54,
			life: 0.5,
			size: 0.03,
			spread: 0.1,
		})
	}
	burst(at, { sparks, smoke }) {
		sparks({ ...at, count: 24, speed: 3, dy: 1.6, color: 0xa8744a, life: 0.6, size: 0.03 })
		smoke({ ...at, size: 0.9, color: 0x5a3c28, vy: 0.5, life: 520 })
	}
}
/** 皮袋不會碎：爆開之後剩一張癟掉的皮，沉沉地落下 */
class SkinVessel extends Vessel {
	scatter = 0.5
	rise = 1.1
	stay = 3400
	burst(at, { sparks }) {
		sparks({ ...at, count: 46, speed: 3.6, dy: 2.8, color: 0x9fd4ff, life: 0.6, size: 0.03 })
	}
	trail(at, { sparks }) {
		sparks({
			...at,
			count: 4,
			speed: 0.3,
			dy: -1.2,
			color: 0x8cc8f4,
			life: 0.5,
			size: 0.03,
			spread: 0.12,
		})
	}
}
/** 種子袋：掀開之後剩一張麻布，種子撒出來 */
class SeedVessel extends SkinVessel {
	burst(at, { sparks, smoke }) {
		sparks({ ...at, count: 30, speed: 2.6, dy: 2.2, color: 0xc9b57a, life: 0.7, size: 0.034 })
		smoke({ ...at, size: 0.8, color: 0x5d5236, vy: 0.4, life: 520 })
	}
	trail(at, { sparks }) {
		sparks({
			...at,
			count: 2,
			speed: 0.3,
			dy: -1,
			color: 0xc9b57a,
			life: 0.5,
			size: 0.03,
			spread: 0.1,
		})
	}
}
/** 元素 → 裝它的東西。冰沒有瓶子，只能施法 */
export const VESSELS = {
	fire: new GlassVessel('fire'),
	oil: new ClayVessel('oil'),
	water: new SkinVessel('water'),
	wood: new SeedVessel('wood'),
}

/** 掛著的東西：往下垂，移動時拖在後面 */
export class Dangle {
	constructor() {
		this.dir = DOWN.clone()
		this.last = null
	}
	/** at：掛點現在在哪；回傳瓶身該朝哪 */
	step(at, dt) {
		if (this.last && dt > 0) {
			const want = at
				.clone()
				.sub(this.last)
				.divideScalar(-dt)
				.clampLength(0, 14)
				.multiplyScalar(0.16)
				.add(DOWN)
				.normalize()
			this.dir.lerp(want, 1 - Math.exp(-dt * 16)).normalize()
		}
		this.last = at.clone()
		return this.dir
	}
}

/** 一個實際的瓶子：掛在腰上、被拿起、丟出去，從頭到尾是同一個物件 */
class Flask {
	constructor(element, mesh, hook) {
		this.element = element
		this.mesh = mesh
		this.hook = hook
		this.dangle = new Dangle()
		/** belt 掛著、pick 正要拿、hand 手上、air 飛行中、gone 用掉了 */
		this.state = 'belt'
	}
	/** 掛在 at 這一點，隨慣性擺 */
	hang(at, dt) {
		this.mesh.position.copy(at)
		this.mesh.quaternion.setFromUnitVectors(DOWN, this.dangle.step(at, dt))
	}
}

/** 載入好的瓶罐模型，也管碎片 */
export class VesselKit {
	/** env：{ stageRig, lift, onFloor, fx } */
	constructor(env) {
		this.env = env
		this.source = null
		this.shards = {}
	}
	/** scene：flasks.glb；載不到就沒有瓶子，投擲退回一團光 */
	load(scene) {
		if (!scene) return
		this.source = scene
		const bits = {}
		scene.traverse((o) => {
			const m = /^([a-z]+)_(\d+)$/.exec(o.name)
			if (m) (bits[m[1]] ||= []).push(o)
		})
		// 同一種最多同時有兩個在碎
		for (const [element, v] of Object.entries(VESSELS))
			this.shards[element] = [0, 1].map(() =>
				(bits[v.node] || []).map((o) => {
					const g = this.dress(o)
					// 換成繞自己的中心轉
					const mid = new THREE.Box3().setFromObject(g).getCenter(new THREE.Vector3())
					const spin = new THREE.Group()
					g.position.sub(mid)
					spin.add(g)
					spin.visible = false
					this.env.stageRig.add(spin)
					return { g: spin, mid, v: new THREE.Vector3(), w: new THREE.Vector3(), age: -1, stay: 0 }
				}),
			)
	}
	dress(node, fade) {
		const g = node.clone()
		g.position.set(0, 0, 0)
		inkModel(g, { brush: 9, rim: 1.6, metal: 0, bump: false })
		g.traverse((o) => {
			if (!o.isMesh) return
			const m = o.material
			// 頂點色是線性的，底色已經調好
			if (m.name === 'ember')
				m.emissiveNode = attribute('color').rgb.mul(
					float(0.26).add(time.mul(7).sin().mul(0.04)).add(time.mul(11.3).sin().mul(0.025)),
				)
			if (fade) m.alphaHash = true
		})
		return g
	}
	make(element) {
		const node =
			this.source && VESSELS[element] && this.source.getObjectByName(VESSELS[element].node)
		if (!node) return null
		const g = this.dress(node, true)
		this.env.stageRig.add(g)
		return g
	}
	/** 在 at 打破；v：撞上去的速度 */
	smash(element, at, v) {
		const kind = VESSELS[element],
			// 特效的高度低於 2 時不含地面高度，碎片用實際位置
			y = at.y < 2 ? at.y + this.env.lift(at.x, at.z) : at.y
		if (!kind) return
		kind.burst(at, this.env.fx)
		const sets = this.shards[element] || []
		const set = sets.find((s) => s.every((q) => q.age < 0)) || sets[0] || []
		set.forEach((q, i) => {
			const a = i * 2.4,
				out = kind.scatter * (0.5 + 0.5 * Math.random())
			q.age = 0
			q.stay = kind.stay * (0.8 + 0.4 * Math.random())
			q.g.visible = true
			q.g.scale.setScalar(FLY_SCALE)
			q.g.rotation.set(0, a, 0)
			q.g.position.set(at.x + q.mid.x, y + q.mid.y + 0.2, at.z + q.mid.z)
			q.v.set(
				Math.cos(a) * out + v.x * 0.12,
				kind.rise * (0.6 + 0.7 * Math.random()),
				Math.sin(a) * out + v.z * 0.12,
			)
			q.w
				.set(Math.sin(a) * 9, Math.cos(a) * 6, Math.sin(a * 2) * 8)
				.multiplyScalar(kind.scatter / 3)
		})
	}
	/** dt 秒 */
	step(dt) {
		const { lift, onFloor } = this.env
		for (const sets of Object.values(this.shards))
			for (const q of sets.flat()) {
				if (q.age < 0) continue
				q.age += dt * 1000
				const p = q.g.position
				if (q.age > q.stay || p.y < -8) {
					q.age = -1
					q.g.visible = false
					continue
				}
				// 最後半秒縮掉，不憑空消失
				q.g.scale.setScalar(FLY_SCALE * Math.min(1, (q.stay - q.age) / 500))
				q.v.y -= 13 * dt
				p.addScaledVector(q.v, dt)
				q.g.rotation.x += q.w.x * dt
				q.g.rotation.y += q.w.y * dt
				q.g.rotation.z += q.w.z * dt
				const floor = 0.39 + lift(p.x, p.z)
				if (p.y < floor && p.y > floor - 0.6 && q.v.y < 0 && onFloor(p)) {
					p.y = floor
					q.v.set(q.v.x * 0.4, -q.v.y * 0.25, q.v.z * 0.4)
					q.w.multiplyScalar(0.35)
					if (q.v.y < 0.4) {
						q.v.set(0, 0, 0)
						q.w.set(0, 0, 0)
					}
				}
			}
	}
	clear() {
		for (const q of Object.values(this.shards).flat(2)) {
			q.age = -1
			q.g.visible = false
		}
	}
}

/** 各角色的瓶子掛在腰上哪裡：高度（模型座標），角度 0 是正前方、往自己的右手邊為正 */
export const BELTS = [
	{ y: 0.98, at: [62, 96, -70] },
	{ y: 1.0, at: [-74, -108, 70] },
	{ y: 0.99, at: [82, 116, -80] },
	{ y: 1.02, at: [78, 112, -100] },
]
const WAIST = /^(Hips|Spine|Cloth\w*|\w+UpperLeg)$/

/** 沿角度往外找到衣服表面，回傳骨盆座標裡的掛點。belt.drop：掛的東西有多長，衣襬往外撐也要讓開 */
export function hooksOn(skinned, belt) {
	const bones = skinned.flatMap((m) => m.skeleton.bones),
		hips = bones.find((b) => b.name === 'Hips')
	if (!hips) return []
	const out = belt.at.map(() => 0),
		p = new THREE.Vector3(),
		dirs = belt.at.map((deg) => {
			const a = (deg * Math.PI) / 180
			return { x: -Math.sin(a), z: Math.cos(a) }
		})
	let toHips = null,
		c = null
	for (const m of skinned) {
		const { position, skinIndex, skinWeight } = m.geometry.attributes,
			{ bones: list, boneInverses } = m.skeleton,
			waist = list.map((b) => WAIST.test(b.name))
		if (!toHips) {
			toHips = boneInverses[list.indexOf(hips)]
			c = new THREE.Vector3().setFromMatrixPosition(toHips.clone().invert())
		}
		for (let i = 0; i < position.count; i++) {
			p.fromBufferAttribute(position, i).applyMatrix4(m.bindMatrix)
			if (p.y > belt.y + 0.05 || p.y < belt.y - 0.05 - (belt.drop || 0)) continue
			let top = 0
			for (let k = 1; k < 4; k++)
				if (skinWeight.getComponent(i, k) > skinWeight.getComponent(i, top)) top = k
			if (!waist[skinIndex.getComponent(i, top)]) continue
			dirs.forEach((d, n) => {
				const x = p.x - c.x,
					z = p.z - c.z
				if (Math.abs(x * d.z - z * d.x) < 0.05) out[n] = Math.max(out[n], x * d.x + z * d.z)
			})
		}
	}
	return dirs.map(({ x, z }, n) => {
		const r = (out[n] || 0.2) + 0.035
		return new THREE.Vector3(c.x + x * r, belt.y, c.z + z * r).applyMatrix4(toHips)
	})
}

/** 一個人腰上的全部瓶子 */
export class Belt {
	constructor(kit, kind, model) {
		this.kit = kit
		this.flasks = []
		const skinned = []
		model.traverse((o) => {
			if (o.isSkinnedMesh) skinned.push(o)
		})
		this.hips = skinned[0] && skinned[0].skeleton.bones.find((b) => b.name === 'Hips')
		this.hooks = this.hips ? hooksOn(skinned, BELTS[kind]) : []
		this.mats = []
	}
	/** 照現在帶的數量掛上。counts：{ 元素: 幾個 } */
	set(counts) {
		if (!this.hooks.length) return
		for (const element in VESSELS) {
			const want = counts[element] || 0,
				mine = this.flasks.filter((f) => f.element === element)
			let on = mine.filter((f) => f.state === 'belt').length
			for (const f of mine) {
				if (on > want && f.state === 'belt') {
					f.state = 'gone'
					on--
				} else if (on < want && f.state === 'gone') {
					f.state = 'belt'
					on++
				}
			}
			for (; on < want; on++) if (!this.add(element)) break
		}
	}
	add(element) {
		const mesh = this.kit.make(element)
		if (!mesh) return null
		const used = this.flasks.map((f) => f.hook),
			hook = this.hooks.findIndex((_, i) => !used.includes(i)),
			f = new Flask(element, mesh, hook < 0 ? this.flasks.length % this.hooks.length : hook)
		mesh.traverse((o) => {
			if (o.isMesh) this.mats.push(o.material)
		})
		this.flasks.push(f)
		return f
	}
	/** 丟到一半被打斷：收掉，下一次 set() 會照規則的數量掛回去 */
	static drop(flask) {
		if (flask) flask.state = 'gone'
	}
	/** 拿一個出來丟；腰上沒有就臨時補一個 */
	take(element) {
		const f =
			this.flasks.find((q) => q.element === element && q.state === 'belt') || this.add(element)
		if (f) f.state = 'pick'
		return f
	}
	/** 動作算完之後呼叫：還掛著的跟著骨盆走。parent 是舞台 */
	step(dt, visible, parent) {
		if (!this.hips) return
		const p = new THREE.Vector3()
		for (const f of this.flasks) {
			f.mesh.visible = f.state !== 'gone' && visible
			if (f.state !== 'air') f.mesh.scale.setScalar(1)
			if (f.state !== 'belt' && f.state !== 'pick') continue
			p.copy(this.hooks[f.hook]).applyMatrix4(this.hips.matrixWorld)
			f.hang(parent.worldToLocal(p), dt)
		}
	}
	fade(opacity) {
		for (const m of this.mats) m.opacity = opacity
	}
	dispose() {
		for (const f of this.flasks) f.mesh.removeFromParent()
		for (const m of this.mats) m.dispose()
		this.flasks = []
		this.mats = []
	}
}
