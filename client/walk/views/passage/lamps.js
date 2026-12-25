// 沿路的燈：照到哪裡、什麼顏色。掛在哪由這一份決定，光、霧、間接光與模型都讀它。
import { Color } from 'three/webgpu'
import { float, positionWorld, uniform, vec3 } from 'three/tsl'
import { cloud } from '../../../gfx/cloud.js'

const OIL = [1, 0.7, 0.4]
const COAL = [1, 0.36, 0.13]
/** 第 6 層漏下來的灰綠 */
const DAMP = [0.44, 0.72, 0.5]
const COLD = [0.55, 0.72, 1]

/** 一處光源 */
export class Lamp {
	/** at：燈在哪；floor：腳下的高度；r：照多遠；gain：多亮；kind：掛著、擺著，或是看不到燈本身 */
	constructor({ at, floor, r = 4, gain = 1, tint = OIL, kind = 'hung', flicker = 0.07, away }) {
		Object.assign(this, { at, floor, r, gain, tint, kind, flicker, away })
		this.level = uniform(1)
	}
	/** p 這個點有多亮 0～1（TSL 節點）；air.js 的光柱也是這個介面 */
	at_(p) {
		const off = p.sub(vec3(this.at[0], this.floor + 0.6, this.at[2])).mul(vec3(1, 0.7, 1))
		return off
			.length()
			.smoothstep(this.r * 0.22, this.r)
			.oneMinus()
			.pow(1.4)
			.mul(this.level)
			.mul(this.gain)
	}
	/** 給霧與塵當光柱用 */
	get beam() {
		return { at: (p) => this.at_(p) }
	}
}

export const LAMPS = {
	drift1: new Lamp({ at: [-1.55, 2.62, -11.9], floor: 0.42, r: 5.2, away: [0.7, 0] }),
	drift2: new Lamp({ at: [1.5, 3.42, -21.0], floor: 1.2, r: 5, away: [-0.7, 0] }),
	bend: new Lamp({ at: [-4.6, 4.2, -28.2], floor: 1.75, r: 4.6, away: [0, 0.7] }),
	/** 盡頭的小洞裡，箱子上一根快燒完的蠟燭 */
	stub: new Lamp({
		at: [11.9, 1.52, -27.75],
		floor: 0.8,
		r: 3,
		gain: 0.62,
		kind: 'candle',
		flicker: 0.2,
	}),
	table: new Lamp({ at: [-13.8, 4.45, -27.7], floor: 2.1, r: 6.4, gain: 1.15 }),
	/** 封死的門前面，有人一直在換的蠟燭 */
	vigil: new Lamp({
		at: [-18.15, 2.27, -27.35],
		floor: 2.1,
		r: 3.1,
		gain: 0.95,
		kind: 'candle',
		flicker: 0.16,
		away: [0.5, 0.2],
	}),
	bench: new Lamp({ at: [-9.95, 3.5, -32.55], floor: 2.1, r: 3.8, gain: 0.85, kind: 'set' }),
	stove: new Lamp({
		at: [-18.1, 2.5, -23.6],
		floor: 2.1,
		r: 3.6,
		gain: 0.8,
		tint: COAL,
		kind: 'coals',
		flicker: 0.24,
	}),
	stairs: new Lamp({ at: [-13.25, 6.1, -37.6], floor: 3.8, r: 4.8, away: [-0.8, 0] }),
	above: new Lamp({
		at: [-14.8, 7, -53],
		floor: 5,
		r: 9.5,
		gain: 0.8,
		tint: DAMP,
		kind: 'none',
		flicker: 0,
	}),
}
export const LIT_LAMPS = Object.values(LAMPS)
/** 某一處有多亮，不分顏色 */
export const lampsAt = (p) => LIT_LAMPS.reduce((sum, l) => sum.add(l.at_(p)), float(0))

/** 山門開著的縫漏進來的冷光：gap 1 是開著，0 是關上 */
export class GateGap {
	gap = uniform(1)
	/** half：門洞半寬；z：門在哪；reach：照到多深 */
	constructor({ z, half, reach }) {
		Object.assign(this, { z, half, reach })
	}
	at(p) {
		const deep = float(this.z).sub(p.z).max(0),
			wide = this.gap.mul(this.half).mul(deep.mul(0.045).add(1)).add(0.02)
		return p.x
			.abs()
			.smoothstep(wide.mul(0.72), wide.mul(1.08).add(0.05))
			.oneMinus()
			.mul(deep.smoothstep(this.reach * 0.25, this.reach).oneMinus())
			.mul(this.gap.smoothstep(0, 0.06))
	}
}

const tinted = (rgb, power) => vec3(...new Color(...rgb).multiplyScalar(power).toArray())
/** 主光的形狀：每一處燈照亮自己那一塊，其他地方只剩 leak */
export function lampShape(gate, power, leak) {
	const p = positionWorld,
		ragged = p.add(
			cloud(p.xz.add(p.y.mul(0.6)).mul(1.1))
				.sub(0.5)
				.mul(0.8),
		)
	return LIT_LAMPS.reduce(
		(sum, l) => sum.add(tinted(l.tint, power).mul(l.at_(ragged))),
		tinted(COLD, power * 0.7)
			.mul(gate.at(ragged))
			.add(tinted([0.7, 0.72, 0.8], power * leak)),
	)
}
/** 真的那盞燈放哪：從牆邊往路中間讓開半公尺，牆上才不會燒出一塊白 */
export const wickOf = ({ at: [x, y, z], away = [0, 0] }) => [x + away[0], y - 0.1, z + away[1]]
