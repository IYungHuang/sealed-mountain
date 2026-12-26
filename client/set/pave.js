// 地面幾何：石板、泥土、木板。零件只拿網格，不自己填材質參數。
import { measureGrain } from '../gfx/matter/plank.js'

const fract = (n) => n - Math.floor(n)
const hash = (n) => fract(Math.sin(n * 127.1) * 43758.5453)

function rng(seed) {
	let s = seed
	return () => {
		s += 1
		return hash(s)
	}
}

function geom(THREE, pos, col, idx) {
	const g = new THREE.BufferGeometry()
	g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
	g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
	g.setIndex(idx)
	g.computeVertexNormals()
	return g
}

function pushVert(pos, col, x, y, z, r, g, b) {
	pos.push(x, y, z)
	col.push(r, g, b)
	return pos.length / 3 - 1
}

/** 一塊帶厚度的多邊形石板，頂點色照石橋：r 深淺、g 離縫、b 離頂 */
function slabMesh(THREE, poly, top, thick, shade) {
	const pos = [],
		col = [],
		idx = []
	const n = poly.length
	const cx = poly.reduce((s, p) => s + p[0], 0) / n
	const cz = poly.reduce((s, p) => s + p[1], 0) / n
	const topIds = []
	const botIds = []
	for (const [x, z] of poly) {
		const edge = Math.min(
			...poly.map(([ax, az], i) => {
				const [bx, bz] = poly[(i + 1) % n]
				const dx = bx - ax,
					dz = bz - az
				const t = Math.max(
					0,
					Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1)),
				)
				return Math.hypot(x - ax - dx * t, z - az - dz * t)
			}),
		)
		const g = Math.max(0, Math.min(1, edge / 0.12))
		topIds.push(pushVert(pos, col, x, top, z, shade, g, 0.02))
		botIds.push(pushVert(pos, col, x, top - thick, z, shade * 0.7, 0.15, 0.7))
	}
	const midTop = pushVert(pos, col, cx, top + 0.008, cz, shade, 1, 0)
	const midBot = pushVert(pos, col, cx, top - thick, cz, shade * 0.65, 0.2, 0.75)
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n
		idx.push(midTop, topIds[i], topIds[j])
		idx.push(midBot, botIds[j], botIds[i])
		idx.push(topIds[i], botIds[i], botIds[j], topIds[i], botIds[j], topIds[j])
	}
	return geom(THREE, pos, col, idx)
}

/** 把矩形切成大小不一的石板，外緣往外破碎，不往內縮 */
export function flagstones(THREE, r, y, seed = 11) {
	const rand = rng(seed + r.x0 * 13 + r.z0 * 7)
	const pad = 0.5
	const x0 = r.x0 - pad,
		x1 = r.x1 + pad,
		z0 = r.z0 - pad,
		z1 = r.z1 + pad
	const cols = Math.max(2, Math.round((x1 - x0) / 0.72))
	const rows = Math.max(2, Math.round((z1 - z0) / 0.72))
	const meshes = []
	for (let i = 0; i < cols; i++)
		for (let j = 0; j < rows; j++) {
			const u0 = x0 + ((x1 - x0) * i) / cols
			const u1 = x0 + ((x1 - x0) * (i + 1)) / cols
			const v0 = z0 + ((z1 - z0) * j) / rows
			const v1 = z0 + ((z1 - z0) * (j + 1)) / rows
			const jx = () => (rand() - 0.5) * 0.1
			const jz = () => (rand() - 0.5) * 0.1
			const inset = 0.025
			const poly = [
				[u0 + inset + jx(), v0 + inset + jz()],
				[u1 - inset + jx(), v0 + inset + jz()],
				[u1 - inset + jx(), v1 - inset + jz()],
				[u0 + inset + jx(), v1 - inset + jz()],
			]
			const thick = 0.16 + rand() * 0.05
			const shade = 0.42 + rand() * 0.4
			const mesh = new THREE.Mesh(slabMesh(THREE, poly, y + (rand() - 0.5) * 0.012, thick, shade))
			meshes.push(mesh)
		}
	return meshes
}

/** 泥土碎石：幾塊不規則補丁 */
export function earthPatches(THREE, spots, y = 0.01) {
	return spots.map((s, n) => {
		const rand = rng(40 + n * 9)
		const poly = []
		const sides = 7
		for (let i = 0; i < sides; i++) {
			const a = (i / sides) * Math.PI * 2
			const rad = s.r * (0.72 + rand() * 0.4)
			poly.push([s.x + Math.cos(a) * rad, s.z + Math.sin(a) * rad])
		}
		return new THREE.Mesh(slabMesh(THREE, poly, y, 0.04, 0.5 + rand() * 0.3))
	})
}

/** 一塊帶倒角感覺的木板：頂點色帶木紋深淺 */
export function plankMesh(THREE, w, h, d, shade = 0.55) {
	const hw = w / 2,
		hh = h / 2,
		hd = d / 2
	const bevel = Math.min(0.012, hw * 0.2, hh * 0.4, hd * 0.2)
	const faces = [
		[
			[-hw + bevel, hh, -hd],
			[hw - bevel, hh, -hd],
			[hw - bevel, hh, hd],
			[-hw + bevel, hh, hd],
			0.02,
		],
		[[-hw, -hh, hd], [hw, -hh, hd], [hw, -hh, -hd], [-hw, -hh, -hd], 0.7],
	]
	const pos = [],
		col = [],
		idx = []
	for (const [a, b, c, d0, depth] of faces) {
		const i0 = pos.length / 3
		for (const p of [a, b, c, d0]) {
			const g = 0.35 + 0.5 * (1 - Math.abs(p[0]) / hw)
			pushVert(pos, col, p[0], p[1], p[2], shade, g, depth)
		}
		idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3)
	}
	// 四面側邊
	const sides = [
		[-hw, -hd, -hw, hd],
		[hw, hd, hw, -hd],
		[-hw, hd, hw, hd],
		[hw, -hd, -hw, -hd],
	]
	for (const [x0, z0, x1, z1] of sides) {
		const i0 = pos.length / 3
		pushVert(pos, col, x0, hh, z0, shade * 0.85, 0.1, 0.2)
		pushVert(pos, col, x1, hh, z1, shade * 0.85, 0.1, 0.2)
		pushVert(pos, col, x1, -hh, z1, shade * 0.7, 0.08, 0.65)
		pushVert(pos, col, x0, -hh, z0, shade * 0.7, 0.08, 0.65)
		idx.push(i0, i0 + 1, i0 + 2, i0, i0 + 2, i0 + 3)
	}
	return measureGrain(geom(THREE, pos, col, idx))
}

/** 布袋：底寬、腰收、口紮起來，不是球 */
export function sackMesh(THREE, r = 0.28) {
	const pts = [
		[0.02, 0],
		[r * 0.82, 0.02],
		[r, r * 0.38],
		[r * 0.92, r * 0.78],
		[r * 0.5, r * 1.12],
		[r * 0.2, r * 1.28],
		[r * 0.26, r * 1.42],
		[0.02, r * 1.46],
	].map(([x, y]) => new THREE.Vector2(x, y))
	return new THREE.LatheGeometry(pts, 12)
}

export function markYard(mesh, extra = {}) {
	mesh.castShadow = mesh.receiveShadow = true
	Object.assign(mesh.userData, { yard: true, ...extra })
	return mesh
}
