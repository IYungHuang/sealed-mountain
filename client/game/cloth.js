// 披風與裙擺的即時飄動：骨鏈當成掛著的繩子，受重力、風、身體移動的慣性影響，並避開軀幹和腿。
// 烘好的動作是「導引姿勢」：布會被拉回去，但不會被釘死，所以招式的飄法還在，每次又不完全一樣。

import { readColliders } from './pose/collider.js'
import { PoseLayer } from './pose/layer.js'

/** 布料手感。stiff 根部／末端被拉回導引姿勢的力道，drag 空氣阻力，inner 內部阻尼，bend 每節最多彎幾度 */
const FABRIC = {
	cape: {
		gravity: 7,
		drag: 2.6,
		inner: 3.2,
		stiff: [22, 1.5],
		bend: 46,
		wind: 1.9,
		link: [0.8, 1.06],
	},
	skirt: {
		gravity: 5,
		drag: 3.5,
		inner: 6,
		stiff: [90, 34],
		bend: 34,
		wind: 1.5,
		link: [0.7, 1.12],
	},
}
const SUB = 1 / 120
/** 一幀內移動超過這個距離就當成換位置，不甩布 */
const TELEPORT = 2.2

/** 橋上的風：從海面斜吹向玩家這側，一陣一陣的 */
export function windAt(out, x, y, z, t) {
	const gust = 0.5 + 0.5 * Math.sin(t * 1.7 + x * 0.35) * Math.sin(t * 0.61 + 1.3)
	const f = 2.2 + 6.5 * gust * gust
	out.set(
		0.78 * f + Math.sin(t * 5.3 + z * 1.3 + y * 2.4) * 1.5 * (0.4 + gust),
		0.12 * f + Math.cos(t * 4.1 + y * 2.1 - x * 0.9) * 1.1 * (0.4 + gust),
		0.6 * f + Math.sin(t * 3.7 + x * 1.7) * 1.2,
	)
	return out
}

/** 沒有布骨的模型回傳 null */
export function createCloth(THREE, root) {
	const bone = {}
	root.traverse((o) => {
		if (o.isBone) bone[o.name] = o
	})
	const chains = []
	for (const c of 'LMR')
		if (bone[`Cape${c}1`]) chains.push([1, 2, 3].map((i) => bone[`Cape${c}${i}`]))
	const cape = chains.length > 0
	if (!cape)
		for (let i = 0; bone[`Cloth${i}a`]; i++) chains.push([bone[`Cloth${i}a`], bone[`Cloth${i}b`]])
	if (!chains.length) return null
	const F = cape ? FABRIC.cape : FABRIC.skirt
	const V = () => new THREE.Vector3()
	const ropes = chains.map((bones) => {
		const chained = bones.map((b, i) => i > 0 && b.parent === bones[i - 1])
		return {
			bones,
			chained,
			axis: bones.map(() => new THREE.Vector3(0, 1, 0)),
			tip: 0.35,
			rest: Array.from({ length: bones.length + 1 }, V),
			from: Array.from({ length: bones.length + 1 }, V),
			at: Array.from({ length: bones.length + 1 }, V),
			old: Array.from({ length: bones.length + 1 }, V),
			hit: new Uint8Array(bones.length + 1),
			len: new Float32Array(bones.length + 1),
		}
	})
	const links = []
	let body = []
	const wind = V(),
		v = V(),
		w = V(),
		mid = V(),
		push = V(),
		aim = V(),
		q = new THREE.Quaternion(),
		pq = new THREE.Quaternion()
	let ready = false,
		time = Math.random() * 40,
		scale = 1

	function readRest() {
		for (const r of ropes) {
			const n = r.bones.length
			for (let i = 0; i < n; i++) r.rest[i].setFromMatrixPosition(r.bones[i].matrixWorld)
			r.rest[n]
				.copy(r.axis[n - 1])
				.multiplyScalar(r.tip)
				.applyMatrix4(r.bones[n - 1].matrixWorld)
			for (let i = 1; i <= n; i++) r.len[i] = r.rest[i].distanceTo(r.rest[i - 1])
		}
	}
	function readBody() {
		for (const c of body) c.update(scale)
	}
	function snap() {
		for (const r of ropes)
			for (let i = 0; i < r.at.length; i++) {
				r.at[i].copy(r.rest[i])
				r.old[i].copy(r.rest[i])
				r.from[i].copy(r.rest[i])
				r.hit[i] = 0
			}
	}
	function init() {
		scale = root.getWorldScale(v).x
		// 用實際世界座標推導每節骨頭的本地軸向與末節長度，同時相容父子串接與同父兄弟骨
		for (const r of ropes) {
			const n = r.bones.length
			for (let i = 0; i < n; i++) r.rest[i].setFromMatrixPosition(r.bones[i].matrixWorld)
			for (let i = 0; i < n - 1; i++) {
				v.subVectors(r.rest[i + 1], r.rest[i])
				const d = v.length()
				if (d > 1e-5) {
					r.bones[i].getWorldQuaternion(pq)
					r.axis[i].copy(v).divideScalar(d).applyQuaternion(pq.invert()).normalize()
					if (i === n - 2) r.tip = d / (scale || 1)
				}
			}
			if (n >= 2) r.axis[n - 1].copy(r.axis[n - 2])
		}
		readRest()
		body = readColliders(THREE, root, ['body', 'limb'])
		const N = ropes.length
		for (let c = 0; c < (cape ? N - 1 : N); c++)
			for (let i = 1; i < ropes[c].at.length; i++) {
				const d = (c + 1) % N
				links.push([c, d, i, ropes[c].rest[i].distanceTo(ropes[d].rest[i])])
			}
		for (const c of body) c.update(scale)
		snap()
		ready = true
	}
	function lengths(r, enforceBend = true) {
		const cos = Math.cos((F.bend * Math.PI) / 180),
			sin = Math.sin((F.bend * Math.PI) / 180)
		for (let i = 1; i < r.at.length; i++) {
			v.subVectors(r.at[i], r.at[i - 1]).normalize()
			// 正被腿／身體推開的布段不強行折回導引錐，避免把布重新塞回腿裡
			if (enforceBend && !r.hit[i]) {
				if (i === 1) w.subVectors(r.rest[1], r.rest[0]).normalize()
				else w.subVectors(r.at[i - 1], r.at[i - 2]).normalize()
				const d = v.dot(w)
				if (d < cos) {
					v.addScaledVector(w, -d)
					if (v.lengthSq() < 1e-8) v.copy(w)
					else v.normalize().multiplyScalar(sin).addScaledVector(w, cos)
				}
			}
			r.at[i].copy(r.at[i - 1]).addScaledVector(v, r.len[i])
		}
	}
	function pushPoint(p, c) {
		c.nearest(p, w)
		push.subVectors(p, w)
		const d = push.length()
		if (d >= c.r || d < 1e-6) return false
		p.copy(w).addScaledVector(push, c.r / d)
		return true
	}
	function collide(r, floor) {
		r.hit.fill(0)
		for (let i = 1; i < r.at.length; i++) {
			const p = r.at[i]
			const prev = r.at[i - 1]
			let hit = false
			if (p.y < floor) {
				p.y = floor
				hit = true
			}
			for (const c of body) {
				if (pushPoint(p, c)) hit = true
				// 額外檢查骨段中點，避免膝蓋從兩個節點之間貫穿布面
				mid.addVectors(prev, p).multiplyScalar(0.5)
				c.nearest(mid, w)
				push.subVectors(mid, w)
				const dm = push.length()
				if (dm < c.r && dm > 1e-6) {
					const extra = (c.r - dm) / dm
					if (i === 1) {
						p.addScaledVector(push, extra * 2.1)
					} else {
						prev.addScaledVector(push, extra * 0.6)
						p.addScaledVector(push, extra * 1.4)
					}
					hit = true
				}
			}
			if (hit) {
				r.hit[i] = 1
				// 貼到身體或地面就吃掉大半速度，布才不會彈
				r.old[i].lerp(p, 0.45)
			}
		}
	}
	function sub(h, k, floor) {
		const keep = Math.exp(-F.drag * h),
			inner = Math.exp(-F.inner * h)
		for (const r of ropes) {
			const n = r.at.length
			// 根部跟著身體走；k 是這一小步在本幀的位置
			v.lerpVectors(r.from[0], r.rest[0], k)
			push.subVectors(v, r.at[0])
			r.at[0].copy(v)
			windAt(wind, r.at[0].x, r.at[0].y, r.at[0].z, time)
			for (let i = 1; i < n; i++) {
				const p = r.at[i]
				// 阻尼只作用在相對身體的晃動，整體跟著跑才不會被拖住
				w.subVectors(p, r.old[i]).sub(push).multiplyScalar(inner).add(push).multiplyScalar(keep)
				r.old[i].copy(p)
				p.add(w)
				const t = (i - 1) / Math.max(1, n - 2),
					s = F.stiff[0] + (F.stiff[1] - F.stiff[0]) * t
				v.subVectors(r.rest[i], r.rest[i - 1])
					.add(r.at[i - 1])
					.sub(r.old[i])
				p.addScaledVector(v, s * h * h)
				p.y -= F.gravity * scale * h * h
				p.addScaledVector(wind, F.wind * calm * scale * h * h * (0.5 + 0.5 * t))
			}
		}
		for (let it = 0; it < 3; it++) {
			for (const [a, b, i, d0] of links) {
				const p = ropes[a].at[i],
					o = ropes[b].at[i]
				v.subVectors(o, p)
				const d = v.length(),
					want = Math.max(d0 * F.link[0], Math.min(d0 * F.link[1], d))
				if (d < 1e-6 || want === d) continue
				v.multiplyScalar((0.5 * (d - want)) / d)
				p.add(v)
				o.sub(v)
			}
			for (const r of ropes) {
				collide(r, floor)
				lengths(r, true)
			}
		}
		// PBD 球面投影交替疊代：讓碰撞節點沿骨長球面滑出大腿膠囊外，兼顧精確長度與零穿透
		for (let pass = 0; pass < 5; pass++) {
			for (const r of ropes) {
				collide(r, floor)
				lengths(r, false)
			}
		}
	}
	/** 風剩幾成：蓄力時四周靜下來 */
	let calm = 1
	class ClothLayer extends PoseLayer {
		constructor() {
			super(root, chains.flat())
		}
		solve({ dt, floorY }) {
			readRest()
			readBody()
			if (!ready) init()
			if (ropes[0].rest[0].distanceTo(ropes[0].at[0]) > TELEPORT * scale) snap()
			const T = Math.min(dt, 0.05),
				n = Math.ceil(T / SUB - 1e-6)
			for (let i = 1; i <= n; i++) {
				time += T / n
				sub(T / n, i / n, floorY + 0.04)
			}
			for (const r of ropes) {
				r.bones.forEach((b, i) => {
					// 若此節不是掛在前一節底下（如 Cloth*b 掛在 Hips 下），必須同步寫回推出後的位置
					if (i > 0 && !r.chained[i] && b.parent) {
						b.parent.updateWorldMatrix(true, false)
						v.copy(r.at[i])
						b.parent.worldToLocal(v)
						b.position.copy(v)
					}
					b.updateWorldMatrix(false, false)
					w.setFromMatrixPosition(b.matrixWorld)
					b.parent.getWorldQuaternion(pq)
					aim.copy(r.axis[i]).applyQuaternion(b.quaternion).applyQuaternion(pq)
					v.subVectors(r.at[i + 1], w).normalize()
					q.setFromUnitVectors(aim, v)
					// 世界旋轉換回父骨座標
					b.quaternion.premultiply(pq.clone().invert().multiply(q).multiply(pq))
					b.updateWorldMatrix(false, false)
				})
				for (let i = 0; i < r.rest.length; i++) r.from[i].copy(r.rest[i])
			}
		}
		/** 靜下來幾成：1 是完全沒風 */
		hush(k) {
			calm = 1 - k
		}
		/** 人猛然往下沉，布來不及跟，往上翻。speed：每秒幾公尺 */
		toss(speed) {
			for (const r of ropes)
				for (let i = 1; i < r.at.length; i++)
					r.old[i].y -= (speed * scale * SUB * i) / (r.at.length - 1)
		}
		/** 末端位置，測試與音效用 */
		tips() {
			return ropes.map((r) => r.at[r.at.length - 1].toArray())
		}
	}
	return new ClothLayer()
}
