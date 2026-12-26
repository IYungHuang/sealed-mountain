// 披風與裙擺的即時飄動：骨鏈當成掛著的繩子，受重力、風、身體移動的慣性影響，並避開軀幹和腿。
// 烘好的動作是「導引姿勢」：布會被拉回去，但不會被釘死，所以招式的飄法還在，每次又不完全一樣。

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
	const ropes = chains.map((bones) => ({
		bones,
		// 骨頭的本地 +Y 指向下一節；末節沒有子骨，沿用上一節的長度
		tip: bones[bones.length - 1].position.length() || 0.4,
		rest: Array.from({ length: bones.length + 1 }, V),
		from: Array.from({ length: bones.length + 1 }, V),
		at: Array.from({ length: bones.length + 1 }, V),
		old: Array.from({ length: bones.length + 1 }, V),
		len: new Float32Array(bones.length + 1),
	}))
	const links = []
	const body = [
		['Chest', 'Hips', 0.17],
		['LeftUpperLeg', 'LeftLowerLeg', 0.11],
		['RightUpperLeg', 'RightLowerLeg', 0.11],
		['LeftLowerLeg', 'LeftFoot', 0.09],
		['RightLowerLeg', 'RightFoot', 0.09],
	]
		.filter(([a, b]) => bone[a] && bone[b])
		.map(([a, b, r]) => ({ a: bone[a], b: bone[b], r, p: V(), q: V() }))
	const wind = V(),
		v = V(),
		w = V(),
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
			r.rest[n].set(0, r.tip, 0).applyMatrix4(r.bones[n - 1].matrixWorld)
			for (let i = 1; i <= n; i++) r.len[i] = r.rest[i].distanceTo(r.rest[i - 1])
		}
	}
	function readBody() {
		for (const c of body) {
			c.p.setFromMatrixPosition(c.a.matrixWorld)
			c.q.setFromMatrixPosition(c.b.matrixWorld)
		}
	}
	/** 點離膠囊軸的最近點 */
	function nearest(c, p, out) {
		out.subVectors(c.q, c.p)
		const l = out.lengthSq()
		const k = l > 1e-8 ? Math.max(0, Math.min(1, v.subVectors(p, c.p).dot(out) / l)) : 0
		return out.multiplyScalar(k).add(c.p)
	}
	function snap() {
		for (const r of ropes)
			for (let i = 0; i < r.at.length; i++) {
				r.at[i].copy(r.rest[i])
				r.old[i].copy(r.rest[i])
				r.from[i].copy(r.rest[i])
			}
	}
	function init() {
		scale = root.getWorldScale(v).x
		const N = ropes.length
		for (let c = 0; c < (cape ? N - 1 : N); c++)
			for (let i = 1; i < ropes[c].at.length; i++) {
				const d = (c + 1) % N
				links.push([c, d, i, ropes[c].rest[i].distanceTo(ropes[d].rest[i])])
			}
		// 膠囊不可大到把導引姿勢本身推開
		for (const c of body) {
			c.r *= scale
			for (const r of ropes)
				for (let i = 1; i < r.rest.length; i++)
					c.r = Math.min(c.r, nearest(c, r.rest[i], w).distanceTo(r.rest[i]) * 0.94)
		}
		snap()
		ready = true
	}
	function lengths(r) {
		const cos = Math.cos((F.bend * Math.PI) / 180),
			sin = Math.sin((F.bend * Math.PI) / 180)
		for (let i = 1; i < r.at.length; i++) {
			v.subVectors(r.at[i], r.at[i - 1]).normalize()
			if (i === 1) w.subVectors(r.rest[1], r.rest[0]).normalize()
			else w.subVectors(r.at[i - 1], r.at[i - 2]).normalize()
			const d = v.dot(w)
			if (d < cos) {
				v.addScaledVector(w, -d)
				if (v.lengthSq() < 1e-8) v.copy(w)
				else v.normalize().multiplyScalar(sin).addScaledVector(w, cos)
			}
			r.at[i].copy(r.at[i - 1]).addScaledVector(v, r.len[i])
		}
	}
	function collide(r, floor) {
		for (let i = 1; i < r.at.length; i++) {
			const p = r.at[i]
			let hit = false
			if (p.y < floor) {
				p.y = floor
				hit = true
			}
			for (const c of body) {
				nearest(c, p, w)
				push.subVectors(p, w)
				const d = push.length()
				if (d >= c.r || d < 1e-6) continue
				p.copy(w).addScaledVector(push, c.r / d)
				hit = true
			}
			// 貼到身體或地面就吃掉大半速度，布才不會彈
			if (hit) r.old[i].lerp(p, 0.45)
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
				lengths(r)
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
					b.updateWorldMatrix(false, false)
					w.setFromMatrixPosition(b.matrixWorld)
					b.parent.getWorldQuaternion(pq)
					aim.set(0, 1, 0).applyQuaternion(b.quaternion).applyQuaternion(pq)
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
