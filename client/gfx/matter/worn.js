// 地面被用過的痕跡：哪裡天天有人走、哪裡一直濕、哪裡沒人掃。每一種痕跡是一個 Wear，場地用資料列出來。
// 範圍在開場時算好、存成一張遮罩圖（一種痕跡一個色版，最多四種），著色器每個像素只查一次。
import * as THREE from 'three/webgpu'
import { speckleFlat } from '../grain.js'
import { mix, positionWorld, texture, vec2, vec3 } from 'three/tsl'

const smooth = (a, b, x) => {
	const t = Math.min(1, Math.max(0, (x - a) / (b - a)))
	return t * t * (3 - 2 * t)
}
/** 便宜的格點雜訊，-1～1 */
const speck = (x, z) => {
	const at = (i, j) => {
		const s = Math.sin(i * 127.1 + j * 311.7) * 43758.5453
		return (s - Math.floor(s)) * 2 - 1
	}
	const [i, j] = [Math.floor(x), Math.floor(z)],
		[u, v] = [smooth(0, 1, x - i), smooth(0, 1, z - j)]
	const row = (n) => at(i, n) * (1 - u) + at(i + 1, n) * u
	return row(j) * (1 - v) + row(j + 1) * v
}

/** 沿著一條折線的痕跡，抽象。path：[[x, z], …]；half：多寬的一半；power：最重有多重 */
export class Wear {
	constructor(path, { half, power = 1, seed = 0 }) {
		if (new.target === Wear) throw new Error('Wear 是抽象的')
		Object.assign(this, { path, half, power, seed })
	}
	/** 這一種痕跡怎麼改石頭。stone：{ color, rough }，k：這裡有多重，q：舞台上的位置 */
	static leave(_stone, _k, _q) {
		throw new Error('Wear.leave 要由子類別實作')
	}
	/** 離痕跡中線多遠（公尺） */
	away(x, z) {
		let best = Infinity
		for (let i = 0; i + 1 < this.path.length; i++) {
			const [[ax, az], [bx, bz]] = [this.path[i], this.path[i + 1]],
				[dx, dz] = [bx - ax, bz - az],
				t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz)))
			best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t))
		}
		return best
	}
	/** 這一點有多重 0～1 */
	weigh(x, z) {
		const ragged = speck(x * 1.7 + this.seed, z * 1.7) * this.half * 0.35
		return this.power * (1 - smooth(this.half * 0.35, this.half, this.away(x, z) + ragged))
	}
}

/** 人天天走的地方：石頭磨亮、縫隙填平，顏色淺一階 */
export class Lane extends Wear {
	static leave({ color, rough }, k) {
		const polished = color.mul(2.1).add(vec3(0.03, 0.026, 0.02))
		return { color: mix(color, polished, k), rough: mix(rough, 0.36, k) }
	}
}

/** 車輪壓出來的兩道槽，裡面積著黑泥，斷斷續續。gauge：輪距的一半 */
export class Ruts extends Wear {
	constructor(path, { gauge = 0.55, ...rest }) {
		super(path, rest)
		this.gauge = gauge
	}
	away(x, z) {
		return Math.abs(super.away(x, z) - this.gauge)
	}
	weigh(x, z) {
		return super.weigh(x, z) * smooth(-0.35, 0.45, speck(x * 0.8 + 31, z * 0.8))
	}
	static leave({ color, rough }, k) {
		return { color: mix(color, vec3(0.03, 0.024, 0.018), k), rough: mix(rough, 0.5, k) }
	}
}

/** 水邊：石頭吃飽了水，顏色深、反光，縫裡長青苔 */
export class Damp extends Wear {
	static leave({ color, rough }, k, q) {
		const moss = speckleFlat(q.mul(3.1)).smoothstep(-0.05, 0.4)
		const wet = mix(color.mul(0.42), vec3(0.03, 0.042, 0.02), moss.mul(0.8))
		return { color: mix(color, wet, k), rough: mix(rough, mix(0.2, 0.8, moss), k) }
	}
}

/** 沒人掃的地方：灰土與碎草積成一片 */
export class Litter extends Wear {
	static leave({ color, rough }, k, q) {
		const straw = speckleFlat(q.mul(vec2(26, 7)))
			.smoothstep(0.12, 0.3)
			.max(speckleFlat(q.mul(vec2(6, 24)).add(9)).smoothstep(0.16, 0.34))
		const dirt = mix(vec3(0.05, 0.04, 0.03), vec3(0.15, 0.115, 0.06), straw.mul(0.75))
		return { color: mix(color, dirt, k.mul(0.85)), rough: mix(rough, 0.95, k) }
	}
}

const CELLS = 512

/** 把一組痕跡畫成遮罩圖。kinds：第幾個色版是哪一種；box：[x0, z0, x1, z1] */
export function wearMask(wears, box) {
	const kinds = [...new Set(wears.map((w) => w.constructor))]
	if (kinds.length > 4) throw new Error('一塊地最多四種痕跡')
	const [x0, z0, x1, z1] = box,
		data = new Uint8Array(CELLS * CELLS * 4)
	for (let j = 0; j < CELLS; j++)
		for (let i = 0; i < CELLS; i++) {
			const x = x0 + ((i + 0.5) / CELLS) * (x1 - x0),
				z = z0 + ((j + 0.5) / CELLS) * (z1 - z0)
			for (const w of wears) {
				const at = (j * CELLS + i) * 4 + kinds.indexOf(w.constructor)
				data[at] = Math.max(data[at], Math.round(w.weigh(x, z) * 255))
			}
		}
	return { kinds, data }
}

/** 照種類第一次出現的順序疊上去，後面的蓋過前面的。worn：{ wears, box } */
export function wearDown(stone, worn) {
	if (!worn) return stone
	const { wears, box } = worn,
		{ kinds, data } = wearMask(wears, box),
		map = new THREE.DataTexture(data, CELLS, CELLS)
	map.magFilter = map.minFilter = THREE.LinearFilter
	map.needsUpdate = true
	const q = positionWorld.xz
	const uv = q.sub(vec2(box[0], box[1])).div(vec2(box[2] - box[0], box[3] - box[1]))
	const mask = texture(map, uv).toVar()
	return kinds.reduce((s, kind, i) => kind.leave(s, mask.element(i), q), stone)
}
