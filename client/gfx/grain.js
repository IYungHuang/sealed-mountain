// 一塊會無縫接續的立體顆粒：材質的紋路、筆觸與髒污都查它，不必每個像素現算立體雜訊。
// 起伏的大小與疏密跟 mx_noise_float 一樣，可以直接替換。
import * as THREE from 'three/webgpu'
import { texture3D, vec3 } from 'three/tsl'

/** 走幾格之後重複；一格切幾份 */
export const PERIOD = 16
const FINE = 6
const SIZE = PERIOD * FINE

// 固定的亂數順序，每次開場都一樣
const ORDER = (() => {
	const list = Array.from({ length: 256 }, (_, i) => i)
	let seed = 20261226
	for (let i = 255; i > 0; i--) {
		seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
		const j = seed % (i + 1)
		;[list[i], list[j]] = [list[j], list[i]]
	}
	return Uint8Array.from([...list, ...list])
})()
const lean = (h, x, y, z) => {
	const k = h & 15,
		u = k < 8 ? x : y,
		v = k < 4 ? y : k === 12 || k === 14 ? x : z
	return (k & 1 ? -u : u) + (k & 2 ? -v : v)
}
const ease = (t) => t * t * t * (t * (t * 6 - 15) + 10)
const wrap = (i, every) => ((i % every) + every) % every

/** 立體起伏，約 -1～1，每 every 格重複一次 */
export function swell(x, y, z, every = PERIOD) {
	const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)],
		[a, b, c] = [x - i, y - j, z - k],
		[u, v, w] = [ease(a), ease(b), ease(c)]
	let sum = 0
	for (let n = 0; n < 8; n++) {
		const [p, q, r] = [n & 1, (n >> 1) & 1, n >> 2],
			h = ORDER[ORDER[ORDER[wrap(i + p, every)] + wrap(j + q, every)] + wrap(k + r, every)]
		sum += (p ? u : 1 - u) * (q ? v : 1 - v) * (r ? w : 1 - w) * lean(h, a - p, b - q, c - r)
	}
	return sum * 0.982
}

/** 把 at(x, y, z)（-1～1，座標是第幾格）烤成一塊立體貼圖 */
function bake(at) {
	const data = new Uint8Array(SIZE ** 3)
	let n = 0
	for (let z = 0; z < SIZE; z++)
		for (let y = 0; y < SIZE; y++)
			for (let x = 0; x < SIZE; x++)
				data[n++] = Math.round(Math.min(1, Math.max(0, at(x, y, z) * 0.5 + 0.5)) * 255)
	const t = new THREE.Data3DTexture(data, SIZE, SIZE, SIZE)
	t.format = THREE.RedFormat
	t.wrapS = t.wrapT = t.wrapR = THREE.RepeatWrapping
	t.magFilter = t.minFilter = THREE.LinearFilter
	t.unpackAlignment = 1
	t.needsUpdate = true
	return t
}

let block = null
const make = () => bake((x, y, z) => swell(x / FINE, y / FINE, z / FINE))

/** 碎屑走幾格重複一次：格子少，每一格才夠細，疊得下好幾層 */
export const CRUMB_PERIOD = 4
/** 四層由大到小的起伏疊起來，邊緣是碎的，不是圓滑的一團。每層的週期都整除整塊，接得起來 */
export function crumble(x, y, z) {
	const at = (k) => swell(x * k, y * k, z * k, CRUMB_PERIOD * k)
	return at(1) * 0.8 + at(2) * 0.5 + at(4) * 0.34 + at(8) * 0.2
}
let crumbs = null
const makeCrumbs = () =>
	bake((x, y, z) => crumble(...[x, y, z].map((v) => (v / SIZE) * CRUMB_PERIOD)))
/** 碎屑 -1～1；p 是立體座標，每走 4 重複一次（TSL 節點）。崩角、剝落、汙漬的邊用它 */
export const crumb = (p) =>
	texture3D((crumbs ??= makeCrumbs()), p.add(CRUMB_PERIOD / SIZE / 2).div(CRUMB_PERIOD))
		.level(0)
		.r.mul(2)
		.sub(1)

/** 顆粒 -1～1；p 是立體座標，每走 16 重複一次（TSL 節點） */
export const speckle = (p) =>
	texture3D((block ??= make()), p.add(0.5 / FINE).div(PERIOD))
		.level(0)
		.r.mul(2)
		.sub(1)
/** 平面上的顆粒：地面、布面用 */
export const speckleFlat = (q) => speckle(vec3(q, 0.37))
