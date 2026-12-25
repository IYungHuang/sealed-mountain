// 減面：給成群出現的人用的輕量版。骨架、動作、貼圖與蒙皮都不動，只換掉三角面，再丟掉用不到的頂點。
// node tools/livery/thin.mjs <來源.glb> <輸出.glb> <每一塊網格留幾個三角面，逗號分隔；0 是照舊>
import { readFileSync, writeFileSync } from 'node:fs'
import { MeshoptSimplifier } from 'three/examples/jsm/libs/meshopt_simplifier.module.js'

const [src, out, plan] = process.argv.slice(2)
const keep = plan.split(',').map(Number)
const raw = readFileSync(src)
const jsonLen = raw.readUInt32LE(12)
const doc = JSON.parse(raw.subarray(20, 20 + jsonLen).toString())
const bin = raw.subarray(20 + jsonLen + 8)
const KIND = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array }
const WIDE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }

function read(i) {
	const a = doc.accessors[i],
		v = doc.bufferViews[a.bufferView],
		T = KIND[a.componentType],
		wide = WIDE[a.type],
		size = T.BYTES_PER_ELEMENT,
		step = v.byteStride || wide * size,
		from = (v.byteOffset || 0) + (a.byteOffset || 0),
		to = new T(a.count * wide)
	for (let n = 0; n < a.count; n++) {
		const row = bin.subarray(from + n * step, from + n * step + wide * size)
		new Uint8Array(to.buffer).set(row, n * wide * size)
	}
	return { to, wide }
}
/** 換過內容的 accessor → 新的資料 */
const fresh = new Map()
await MeshoptSimplifier.ready
doc.meshes.forEach((mesh, k) => {
	if (!keep[k]) return
	for (const p of mesh.primitives) {
		const at = p.attributes,
			index = Uint32Array.from(read(p.indices).to),
			pos = read(at.POSITION).to
		const [less, off] = MeshoptSimplifier.simplify(index, pos, 3, keep[k] * 3, 0.08)
		const used = [...new Set(less)],
			seat = new Map(used.map((v, i) => [v, i]))
		for (const name in at) {
			const { to, wide } = read(at[name])
			const row = new to.constructor(used.length * wide)
			used.forEach((v, i) => row.set(to.subarray(v * wide, (v + 1) * wide), i * wide))
			fresh.set(at[name], row)
			doc.accessors[at[name]].count = used.length
			if (name === 'POSITION')
				for (const [side, best] of [
					['min', Math.min],
					['max', Math.max],
				])
					doc.accessors[at[name]][side] = [0, 1, 2].map((c) =>
						used.reduce((m, _, i) => best(m, row[i * 3 + c]), row[c]),
					)
		}
		const tris = Uint32Array.from(less, (v) => seat.get(v))
		fresh.set(p.indices, tris)
		Object.assign(doc.accessors[p.indices], { count: tris.length, componentType: 5125 })
		console.log(mesh.name, index.length / 3, '→', less.length / 3, '誤差', off.toFixed(4))
	}
})
const chunks = []
let size = 0
const views = []
const push = (bytes) => {
	const pad = (4 - (size % 4)) % 4
	if (pad) chunks.push(Buffer.alloc(pad))
	size += pad
	views.push({ buffer: 0, byteOffset: size, byteLength: bytes.length })
	chunks.push(bytes)
	size += bytes.length
	return views.length - 1
}
const bytesOf = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength)
for (const [i, a] of doc.accessors.entries()) {
	const data = fresh.get(i) || read(i).to
	a.bufferView = push(bytesOf(data))
	delete a.byteOffset
}
for (const im of doc.images || []) {
	const v = doc.bufferViews[im.bufferView]
	im.bufferView = push(bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength))
}
doc.bufferViews = views
doc.buffers = [{ byteLength: size }]
let head = Buffer.from(JSON.stringify(doc))
head = Buffer.concat([head, Buffer.alloc((4 - (head.length % 4)) % 4, ' ')])
const tail = Buffer.concat(chunks.concat(Buffer.alloc((4 - (size % 4)) % 4)))
const u32 = (...n) => Buffer.from(Uint32Array.from(n).buffer)
writeFileSync(
	out,
	Buffer.concat([
		u32(0x46546c67, 2, 28 + head.length + tail.length, head.length, 0x4e4f534a),
		head,
		u32(tail.length, 0x004e4942),
		tail,
	]),
)
