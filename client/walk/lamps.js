// 沿路的燈：照到哪裡、什麼顏色。掛在哪由各段路自己的那一份決定，光、霧、間接光與模型都讀它。
import { Color } from 'three/webgpu'
import { positionWorld, uniform, vec3 } from 'three/tsl'
import { cloud } from '../gfx/cloud.js'

export const OIL = [1, 0.7, 0.4]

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

const tinted = (rgb, power) => vec3(...new Color(...rgb).multiplyScalar(power).toArray())
/** 主光的形狀：每一處燈照亮自己那一塊，其他地方只剩 leak。gaps：門縫這類不是燈的，{ at(p), tint, share } */
export function lampShape({ lamps, gaps = [], power, leak, dark = [0.7, 0.72, 0.8] }) {
	const p = positionWorld,
		ragged = p.add(
			cloud(p.xz.add(p.y.mul(0.6)).mul(1.1))
				.sub(0.5)
				.mul(0.8),
		)
	return lamps.reduce(
		(sum, l) => sum.add(tinted(l.tint, power).mul(l.at_(ragged))),
		gaps.reduce(
			(sum, g) => sum.add(tinted(g.tint, power * g.share).mul(g.at(ragged))),
			tinted(dark, power * leak),
		),
	)
}
/** 真的那盞燈放哪：從牆邊往路中間讓開半公尺，牆上才不會燒出一塊白 */
export const wickOf = ({ at: [x, y, z], away = [0, 0] }) => [x + away[0], y - 0.1, z + away[1]]
