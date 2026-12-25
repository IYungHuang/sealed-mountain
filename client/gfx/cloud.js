// 一張會無縫接續的雲紋：柔和的東西（霧、光柱、光斑的邊）用它，比每個像素現算立體雜訊便宜得多
import * as THREE from 'three/webgpu'
import { texture } from 'three/tsl'

const SIZE = 128
let map = null
function make() {
	const data = new Uint8Array(SIZE * SIZE * 4)
	const cells = [8, 16, 32].map((n, o) => {
		// 固定的亂數，每次開場都一樣
		const at = (x, y) => {
			const v = Math.sin((x % n) * 127.1 + (y % n) * 311.7 + o * 74.7) * 43758.5453
			return v - Math.floor(v)
		}
		return (u, v) => {
			const x = u * n,
				y = v * n,
				i = Math.floor(x),
				j = Math.floor(y),
				ease = (t) => t * t * (3 - 2 * t),
				a = ease(x - i),
				b = ease(y - j)
			return (
				(at(i, j) * (1 - a) + at(i + 1, j) * a) * (1 - b) +
				(at(i, j + 1) * (1 - a) + at(i + 1, j + 1) * a) * b
			)
		}
	})
	for (let y = 0; y < SIZE; y++)
		for (let x = 0; x < SIZE; x++) {
			const [a, b, c] = cells.map((f) => f(x / SIZE, y / SIZE)),
				k = (y * SIZE + x) * 4
			data[k] = 255 * (a * 0.6 + b * 0.28 + c * 0.12)
			data[k + 1] = 255 * a
			data[k + 2] = 255 * b
			data[k + 3] = 255
		}
	const t = new THREE.DataTexture(data, SIZE, SIZE)
	t.wrapS = t.wrapT = THREE.RepeatWrapping
	t.minFilter = THREE.LinearMipmapLinearFilter
	t.magFilter = THREE.LinearFilter
	t.generateMipmaps = true
	t.needsUpdate = true
	return t
}
/** 雲紋 -1～1；p 每走 8 重複一次（TSL 節點） */
export const cloud = (p) =>
	texture((map ??= make()), p.div(8))
		.r.mul(2)
		.sub(1)
