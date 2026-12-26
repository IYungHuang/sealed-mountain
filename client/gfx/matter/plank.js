// 木頭各有各的長邊：一個模型裡釘著幾十塊木板，橫的、直的、斜的都有。
// measureGrain 量出每一塊的長邊，存在頂點的 along；算紋理時把座標轉到那塊木頭自己的方向，y 軸就是木紋。
import * as THREE from 'three/webgpu'
import { attribute, normalGeometry, vec3 } from 'three/tsl'

/**
 * 這塊木頭自己的三個軸。into：模型座標轉進來（y 沿木紋）；back：轉回模型座標
 * 沒量過的幾何體當作直的
 */
export function plankFrame() {
	const d = attribute('along', 'vec3')
			.add(vec3(0, 1e-4, 0))
			.normalize()
			.toVar(),
		// 換參考軸的地方離所有常見的木板方向都遠，同一塊木頭不會用到兩種
		ref = d.y
			.abs()
			.greaterThan(0.8)
			.select(vec3(1, 0, 0), vec3(0, 1, 0)),
		a = d.cross(ref).normalize().toVar(),
		b = a.cross(d).toVar()
	return {
		normal: vec3(normalGeometry.dot(a), normalGeometry.dot(d), normalGeometry.dot(b)),
		into: (v) => vec3(v.dot(a), v.dot(d), v.dot(b)),
		back: (v) => a.mul(v.x).add(d.mul(v.y)).add(b.mul(v.z)),
	}
}

const key = (x, y, z) => `${Math.round(x * 2e3)},${Math.round(y * 2e3)},${Math.round(z * 2e3)}`

/** 相連的頂點歸成一塊；稜邊上為了法線拆開的，位置一樣就算同一點 */
function chunks(geometry) {
	const pos = geometry.attributes.position,
		root = Array.from({ length: pos.count }, (_, i) => i)
	const top = (i) => {
		while (root[i] !== i) i = root[i] = root[root[i]]
		return i
	}
	const join = (a, b) => (root[top(a)] = top(b)),
		seen = new Map()
	for (let i = 0; i < pos.count; i++) {
		const id = key(pos.getX(i), pos.getY(i), pos.getZ(i))
		if (seen.has(id)) join(i, seen.get(id))
		else seen.set(id, i)
	}
	const idx = geometry.index,
		n = idx ? idx.count : pos.count,
		at = (i) => (idx ? idx.getX(i) : i)
	for (let i = 0; i + 2 < n; i += 3) {
		join(at(i), at(i + 1))
		join(at(i), at(i + 2))
	}
	const out = new Map()
	for (let i = 0; i < pos.count; i++) {
		const id = top(i)
		if (out.has(id)) out.get(id).push(i)
		else out.set(id, [i])
	}
	return [...out.values()]
}

/** 一堆點往哪個方向最長。不夠長（方的、圓的）就挑外框最長的那一軸 */
export function longWay(points) {
	const box = new THREE.Box3().setFromPoints(points),
		size = box.getSize(new THREE.Vector3()),
		mid = points.reduce((s, p) => s.add(p), new THREE.Vector3()).divideScalar(points.length),
		plain = new THREE.Vector3(
			...(size.x >= size.y && size.x >= size.z
				? [1, 0, 0]
				: size.y >= size.z
					? [0, 1, 0]
					: [0, 0, 1]),
		)
	const spread = (d) => points.reduce((s, p) => s + p.clone().sub(mid).dot(d) ** 2, 0)
	let d = size.clone()
	// 斜著的木板：從外框的四條對角線裡最長的那條開始找
	let most = -1
	for (const [y, z] of [
		[1, 1],
		[1, -1],
		[-1, 1],
		[-1, -1],
	]) {
		const t = new THREE.Vector3(size.x, size.y * y, size.z * z).normalize(),
			s = spread(t)
		if (s > most) [most, d] = [s, t]
	}
	for (let k = 0; k < 24; k++) {
		const next = new THREE.Vector3()
		for (const p of points) {
			const v = p.clone().sub(mid)
			next.addScaledVector(v, v.dot(d))
		}
		if (next.lengthSq() < 1e-16) return plain
		d = next.normalize()
	}
	const total = points.reduce((s, p) => s + p.distanceToSquared(mid), 0)
	return spread(d) > (total - spread(d)) * 1.6 ? d : plain
}

/** 每一塊木頭各量自己的長邊，寫進 along。量過就不再量 */
export function measureGrain(geometry) {
	const pos = geometry.attributes.position
	if (!pos || geometry.attributes.along) return geometry
	const along = new Int8Array(pos.count * 4)
	for (const chunk of chunks(geometry)) {
		const d = longWay(chunk.map((i) => new THREE.Vector3().fromBufferAttribute(pos, i)))
		for (const i of chunk) along.set([d.x * 127, d.y * 127, d.z * 127, 0].map(Math.round), i * 4)
	}
	geometry.setAttribute('along', new THREE.BufferAttribute(along, 4, true))
	return geometry
}

/** 整棵物件裡用到木紋的網格都量好 */
export function grainwise(object) {
	object.traverse((o) => {
		if (o.isMesh && [o.material].flat().some((m) => m?.userData?.grained)) measureGrain(o.geometry)
	})
	return object
}
