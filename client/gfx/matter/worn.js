// 地面被用過的痕跡：哪裡天天有人走、哪裡一直濕、哪裡沒人掃。每一種痕跡是一個 Wear，場地用資料列出來。
import { float, mix, mx_noise_float, positionWorld, smoothstep, vec2, vec3 } from 'three/tsl'

/** 痕跡的範圍，抽象：給舞台上的一點 q（vec2：x, z），回傳有多重 0～1 */
export class Wear {
	constructor() {
		if (new.target === Wear) throw new Error('Wear 是抽象的')
	}
	/** 離痕跡中線多遠（公尺） */
	away(_q) {
		throw new Error('Wear.away 要由子類別實作')
	}
	/** 顏色與粗糙度怎麼變。stone：{ color, rough }，k：這裡有多重 */
	leave(_stone, _k, _q) {
		throw new Error('Wear.leave 要由子類別實作')
	}
	apply(stone, q) {
		const ragged = mx_noise_float(q.mul(1.3).add(this.seed ?? 0)).mul(this.half * 0.55)
		const k = smoothstep(this.half, this.half * 0.35, this.away(q).add(ragged)).mul(this.power)
		return this.leave(stone, k, q)
	}
}

/** 沿著一條折線的痕跡。path：[[x, z], …] */
class Along extends Wear {
	constructor(path, { half, power = 1, seed = 0 }) {
		super()
		Object.assign(this, { path, half, power, seed })
	}
	away(q) {
		let best = null
		for (let i = 0; i + 1 < this.path.length; i++) {
			const [a, b] = [this.path[i], this.path[i + 1]],
				[dx, dz] = [b[0] - a[0], b[1] - a[1]],
				from = q.sub(vec2(...a)),
				t = from
					.dot(vec2(dx, dz))
					.div(dx * dx + dz * dz)
					.clamp(0, 1),
				d = from.sub(vec2(dx, dz).mul(t)).length()
			best = best ? best.min(d) : d
		}
		return best
	}
}

/** 人天天走的地方：石頭磨亮、縫隙填平，顏色淺一階 */
export class Lane extends Along {
	leave({ color, rough }, k) {
		return {
			color: mix(color, color.mul(2.1).add(vec3(0.03, 0.026, 0.02)), k),
			rough: mix(rough, 0.36, k),
		}
	}
}

/** 車輪壓出來的兩道槽，裡面積著黑泥。gauge：輪距的一半 */
export class Ruts extends Along {
	constructor(path, { gauge = 0.55, ...rest }) {
		super(path, rest)
		this.gauge = gauge
	}
	away(q) {
		return super.away(q).sub(this.gauge).abs()
	}
	leave({ color, rough }, deep, q) {
		// 泥只積在低的地方，斷斷續續
		const k = deep.mul(mx_noise_float(q.mul(0.9).add(31)).smoothstep(-0.12, 0.3))
		return { color: mix(color, vec3(0.03, 0.024, 0.018), k), rough: mix(rough, 0.5, k) }
	}
}

/** 水邊：石頭吃飽了水，顏色深、反光，縫裡長青苔 */
export class Damp extends Along {
	leave({ color, rough }, k, q) {
		const moss = mx_noise_float(q.mul(3.1).add(this.seed)).smoothstep(-0.05, 0.4)
		const wet = mix(color.mul(0.42), vec3(0.03, 0.042, 0.02), moss.mul(0.8))
		return { color: mix(color, wet, k), rough: mix(rough, mix(float(0.2), 0.8, moss), k) }
	}
}

/** 沒人掃的地方：灰土與碎草積成一片 */
export class Litter extends Along {
	leave({ color, rough }, k, q) {
		const straw = mx_noise_float(q.mul(vec2(26, 7)))
			.smoothstep(0.12, 0.3)
			.max(mx_noise_float(q.mul(vec2(6, 24)).add(9)).smoothstep(0.16, 0.34))
		const dirt = mix(vec3(0.05, 0.04, 0.03), vec3(0.15, 0.115, 0.06), straw.mul(0.75))
		return { color: mix(color, dirt, k.mul(0.85)), rough: mix(rough, 0.95, k) }
	}
}

/** 照順序疊上去，後面的蓋過前面的 */
export const wearDown = (stone, wears) => {
	const q = positionWorld.xz
	return wears.reduce((s, w) => w.apply(s, q), stone)
}
