// 場景的高度圖：鏡頭用它避開岩塊與矮牆。載入時把不會動的模型蓋印成一張格子，之後只查表。
const CELL = 0.25

export class Relief {
	/** 範圍（公尺） */
	constructor(x0, x1, z0, z1) {
		this.x0 = x0
		this.z0 = z0
		this.w = Math.max(2, Math.round((x1 - x0) / CELL) + 1)
		this.h = Math.max(2, Math.round((z1 - z0) / CELL) + 1)
		this.top = new Float32Array(this.w * this.h)
	}
	/** 把模型蓋上去；root 是場地的根節點 */
	stamp(THREE, root, object) {
		root.updateWorldMatrix(true, true)
		const back = root.matrixWorld.clone().invert(),
			m = new THREE.Matrix4(),
			v = [0, 1, 2].map(() => new THREE.Vector3())
		object.traverse((o) => {
			if (!o.isMesh) return
			const pos = o.geometry.attributes.position,
				idx = o.geometry.index,
				n = idx ? idx.count : pos.count
			m.multiplyMatrices(back, o.matrixWorld)
			for (let i = 0; i < n; i += 3) {
				v.forEach((p, k) =>
					p.fromBufferAttribute(pos, idx ? idx.getX(i + k) : i + k).applyMatrix4(m),
				)
				this.triangle(...v)
			}
		})
	}
	/** 外框蓋到的格子都算；格子小，多算一圈正好當鏡頭的安全距離 */
	triangle(a, b, c) {
		const top = Math.max(a.y, b.y, c.y),
			cell = (p, from, size) => Math.min(size - 1, Math.max(0, Math.round((p - from) / CELL)))
		const i0 = cell(Math.min(a.x, b.x, c.x), this.x0, this.w),
			i1 = cell(Math.max(a.x, b.x, c.x), this.x0, this.w),
			j0 = cell(Math.min(a.z, b.z, c.z), this.z0, this.h),
			j1 = cell(Math.max(a.z, b.z, c.z), this.z0, this.h)
		for (let j = j0; j <= j1; j++)
			for (let i = i0; i <= i1; i++) {
				const k = j * this.w + i
				if (this.top[k] < top) this.top[k] = top
			}
	}
	/** 這裡多高；格子之間平滑過渡，鏡頭移動時才不會跳 */
	at(x, z) {
		const fx = Math.min(this.w - 1.001, Math.max(0, (x - this.x0) / CELL)),
			fz = Math.min(this.h - 1.001, Math.max(0, (z - this.z0) / CELL)),
			i = Math.floor(fx),
			j = Math.floor(fz),
			u = fx - i,
			w = fz - j,
			k = j * this.w + i,
			t = this.top
		return (
			(t[k] * (1 - u) + t[k + 1] * u) * (1 - w) +
			(t[k + this.w] * (1 - u) + t[k + this.w + 1] * u) * w
		)
	}
	/** 鏡頭在 pos，要看得到 targets：至少得多高 */
	clear(pos, targets) {
		let y = Math.max(pos.y, this.at(pos.x, pos.z) + 0.4)
		for (const p of targets)
			for (let s = 0.08; s < 0.75; s += 0.08) {
				const h = this.at(pos.x + (p.x - pos.x) * s, pos.z + (p.z - pos.z) * s) + 0.15
				y = Math.max(y, (h - p.y * s) / (1 - s))
			}
		return y
	}
}
