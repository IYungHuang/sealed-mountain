// 羽毛的樣子：微彎的面片，貼圖是程式算出來的羽枝、裂口與羽軸。一次畫完一整批。
import * as THREE from 'three/webgpu'
import { texture, uv } from 'three/tsl'

const W = 64,
	H = 256
const wave = (n) => {
	const x = Math.sin(n * 127.1) * 43758.5453
	return x - Math.floor(x)
}

/** 羽毛貼圖：u 橫過羽片，v 從羽根到羽尖 */
function vane() {
	const data = new Uint8Array(W * H * 4)
	for (let j = 0; j < H; j++)
		for (let i = 0; i < W; i++) {
			const v = j / (H - 1),
				u = (i / (W - 1)) * 2 - 1,
				side = Math.sign(u) || 1,
				off = Math.abs(u),
				// 羽枝斜斜往羽尖長：同一根羽枝在邊緣比在羽軸高
				barb = v - off * 0.16,
				row = Math.floor(barb * 34),
				// 兩側不對稱，一邊寬一邊窄
				wide =
					(side > 0 ? 0.92 : 0.6) *
					Math.min(1, Math.max(0, (v - 0.13) / 0.2)) ** 0.6 *
					Math.max(0, 1 - Math.max(0, (v - 0.55) / 0.45) ** 2.2) ** 0.5,
				// 羽枝長短不一；有幾處裂開
				frayed = wide * (0.8 + 0.2 * wave(row + side * 57)),
				split = wave(row * 3.7 + side * 11) > 0.88 && off > wide * 0.35,
				// 羽根的絨毛稀疏
				down = v < 0.27 && wave(i * 7.3 + row * 1.9) > (v - 0.08) * 5,
				quill = off < 0.055 * (1.25 - v) && v < 0.97,
				on = quill || (off < frayed && !split && !down),
				line = 0.75 + 0.25 * Math.sin(barb * 34 * Math.PI * 2),
				lum = quill ? 128 : (48 + 40 * (1 - off) + 22 * (v > 0.75 ? 0 : 1)) * line,
				k = (j * W + i) * 4
			data[k] = lum * 0.94
			data[k + 1] = lum * 0.98
			data[k + 2] = lum * 1.08
			data[k + 3] = on ? 255 : 0
		}
	const t = new THREE.DataTexture(data, W, H)
	t.colorSpace = THREE.SRGBColorSpace
	t.magFilter = THREE.LinearFilter
	t.minFilter = THREE.LinearMipmapLinearFilter
	t.generateMipmaps = true
	t.needsUpdate = true
	return t
}

/** 長 1、寬 0.26 的羽片：沿長度往上彎，橫向微拱 */
function blade() {
	const g = new THREE.PlaneGeometry(0.26, 1, 2, 6)
	g.rotateX(-Math.PI / 2)
	const p = g.attributes.position
	for (let i = 0; i < p.count; i++) p.setY(i, 0.34 * p.getZ(i) ** 2 - Math.abs(p.getX(i)) * 0.22)
	g.computeVertexNormals()
	return g
}

export class PlumeMesh {
	/** ink：把一般材質換成場上的材質 */
	constructor(count, ink = (m) => m) {
		const map = vane(),
			m = ink(new THREE.MeshStandardMaterial({ map, roughness: 0.6, metalness: 0 }))
		m.opacityNode = texture(map, uv()).a
		m.alphaTest = 0.4
		m.side = THREE.DoubleSide
		this.mesh = new THREE.InstancedMesh(blade(), m, count)
		this.mesh.name = 'plumes'
		this.mesh.frustumCulled = false
		this.mesh.castShadow = false
		this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
		this.o = new THREE.Object3D()
		this.o.rotation.order = 'YXZ'
	}
	draw(all) {
		const { o, mesh } = this
		all.forEach((p, i) => {
			o.position.set(p.at.x, p.at.y, p.at.z)
			o.rotation.set(p.pitch, p.yaw, p.roll)
			o.scale.setScalar(p.alive ? p.size * p.shown : 0)
			o.updateMatrix()
			mesh.setMatrixAt(i, o.matrix)
		})
		mesh.instanceMatrix.needsUpdate = true
	}
}
