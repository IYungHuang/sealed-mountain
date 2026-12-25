// 一群同樣的動物一次畫完：每一格姿勢存在一張貼圖裡，每隻只說自己用哪兩格、混多少。
// 模型的形狀鍵就是姿勢表，見 tools/livery/flock.py。
import * as THREE from 'three/webgpu'
import {
	attribute,
	float,
	int,
	ivec2,
	mix,
	textureLoad,
	transformNormalToView,
	vertexIndex,
} from 'three/tsl'

/** 用四元數轉一個向量 */
const spin = (q, v) => v.add(q.xyz.cross(q.xyz.cross(v).add(v.mul(q.w))).mul(2))

/** 形狀鍵 → 每兩列一格：位置、法線 */
function poseTable(geo) {
	const { position, normal } = geo.attributes,
		{ position: dp, normal: dn } = geo.morphAttributes,
		n = position.count,
		data = new Float32Array(n * dp.length * 2 * 4)
	dp.forEach((_, f) => {
		for (const [row, base, more] of [
			[f * 2, position, dp[f]],
			[f * 2 + 1, normal, dn[f]],
		])
			for (let i = 0; i < n; i++)
				for (let a = 0; a < 3; a++)
					data[(row * n + i) * 4 + a] = base.array[i * 3 + a] + more.array[i * 3 + a]
	})
	const tex = new THREE.DataTexture(data, n, dp.length * 2, THREE.RGBAFormat, THREE.FloatType)
	tex.needsUpdate = true
	return tex
}

export class FlockMesh {
	/** source：模型裡的那個網格；material：已經調好外觀的材質 */
	constructor(source, material, count) {
		const src = source.geometry,
			table = poseTable(src),
			geo = new THREE.InstancedBufferGeometry()
		for (const k of ['position', 'normal', 'uv']) geo.setAttribute(k, src.attributes[k])
		geo.setIndex(src.index)
		geo.instanceCount = count
		const slot = (name, size) => {
			const a = new THREE.InstancedBufferAttribute(new Float32Array(count * size), size)
			a.setUsage(THREE.DynamicDrawUsage)
			geo.setAttribute(name, a)
			return a
		}
		this.spot = slot('aSpot', 4)
		this.turn = slot('aTurn', 4)
		this.pose = slot('aPose', 4)
		const spot = attribute('aSpot', 'vec4'),
			turn = attribute('aTurn', 'vec4'),
			pose = attribute('aPose', 'vec4'),
			at = (frame, row) =>
				textureLoad(table, ivec2(int(vertexIndex), int(frame.add(0.5)).mul(2).add(row))).xyz,
			held = (row) =>
				mix(
					at(pose.x, row),
					mix(at(pose.y, row), at(pose.z, row), pose.w.fract()),
					// w 的整數部分是翅膀張開多少（0～8），小數是兩格之間
					float(pose.w.floor()).div(8),
				)
		const m = material
		m.positionNode = spin(turn, held(0)).mul(spot.w).add(spot.xyz)
		m.normalNode = transformNormalToView(spin(turn, held(1)).normalize()).normalize()
		this.mesh = new THREE.Mesh(geo, m)
		this.mesh.name = 'flock'
		this.mesh.frustumCulled = false
		this.mesh.castShadow = true
		this.q = new THREE.Quaternion()
		this.e = new THREE.Euler(0, 0, 0, 'YXZ')
	}
	/** rest：停著用第幾格；a、b、k：拍翅的兩格與中間多少；open：翅膀張開多少 0～1 */
	put(i, { at, yaw, pitch, roll, size }, { rest, a, b, k, open }) {
		this.q.setFromEuler(this.e.set(pitch, yaw, roll))
		this.spot.setXYZW(i, at.x, at.y, at.z, size)
		this.turn.setXYZW(i, this.q.x, this.q.y, this.q.z, this.q.w)
		this.pose.setXYZW(i, rest, a, b, Math.round(open * 8) + Math.min(0.999, k))
	}
	flush() {
		this.spot.needsUpdate = this.turn.needsUpdate = this.pose.needsUpdate = true
	}
}
