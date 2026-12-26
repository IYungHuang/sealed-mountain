// 掛著的布：知道自己的邊在哪、從哪裡垂下來，所以有收邊與縫線、下緣會磨壞抽鬚，風來了越往下動得越多。
// 量測值由 tools/world/drape.py 的 measure 寫進模型：uv 是（離左右邊, 離下緣），uv1 是（離左邊, 離釘住的那一排），單位公尺。
import { float, mix, normalLocal, positionLocal, sin, time, uv, vec3 } from 'three/tsl'
import { crumb, speckle } from '../grain.js'
import { Aging } from './aging.js'

const edge = () => ({ side: uv().x, hem: uv().y })
const hang = () => ({ along: uv(1).x, deep: uv(1).y })

/** 沿著垂墜方向一絲一絲的磨白與褪色：布的方向感來自這裡，不是織紋 */
export class Streaked extends Aging {
	static traits = { fine: 34, power: 0.55 }
	leave({ color, rough, high }, _at) {
		const { along, deep } = hang(),
			thread = crumb(vec3(along.mul(this.fine), deep.mul(1.4), 3)),
			broad = speckle(vec3(along.mul(5.5), deep.mul(0.7), 8)),
			k = thread.mul(0.16).add(broad.mul(0.24)).mul(this.power)
		return { color: color.mul(k.add(1)), rough, high }
	}
}

/** 收邊與接縫：邊上摺了兩層所以比較深，縫線一針一針，兩幅布接起來的地方有一道凹痕 */
export class Stitched extends Aging {
	/** fold：摺進去多寬；panel：一幅布多寬（公尺） */
	static traits = { fold: 0.045, panel: 0.62 }
	leave({ color, rough, high }, _at) {
		const { side, hem } = edge(),
			{ along, deep } = hang(),
			rim = side.min(hem),
			thick = rim.smoothstep(this.fold, this.fold + 0.006).oneMinus(),
			row = rim
				.sub(this.fold * 0.8)
				.abs()
				.smoothstep(0.0015, 0.004)
				.oneMinus(),
			run = side.lessThan(hem).select(deep, along),
			needle = run.mul(70).fract().sub(0.5).abs().smoothstep(0.2, 0.3).oneMinus(),
			join = along.div(this.panel).add(0.5).fract().sub(0.5).abs().mul(this.panel),
			seam = join.smoothstep(0.003, 0.009).oneMinus().mul(side.smoothstep(0.1, 0.12)),
			dark = thick.mul(0.24).add(row.mul(needle).mul(0.4)).add(seam.mul(0.42)).mul(this.power)
		return {
			color: color.mul(dark.oneMinus()),
			rough,
			high: high.add(thick.mul(0.002)).sub(seam.mul(0.003)),
		}
	}
}

/** 下緣磨壞：越靠近地面越髒，邊上的線一根一根長短不齊 */
export class Frayed extends Aging {
	/** long：鬚最長多少；grime：髒到離下緣多高（公尺） */
	static traits = { long: 0.07, grime: 0.45, soot: vec3(0.34, 0.3, 0.26) }
	leave({ color, rough, high, cover = float(1) }, _at) {
		const { hem } = edge(),
			{ along } = hang(),
			bite = speckle(vec3(along.mul(4.2), 5, 2))
				.mul(0.5)
				.add(0.5),
			thread = crumb(vec3(along.mul(120), hem.mul(3), 1))
				.mul(0.5)
				.add(0.5),
			gone = hem.lessThan(
				bite
					.mul(0.55)
					.add(thread.mul(0.6))
					.mul(this.long * this.power),
			),
			dirt = hem
				.add(speckle(vec3(along.mul(3), hem.mul(3), 6)).mul(0.12))
				.smoothstep(0, this.grime)
				.oneMinus()
		return {
			color: color.mul(mix(vec3(1), this.soot, dirt.mul(0.6 * this.power))),
			rough: rough.add(dirt.mul(0.05)),
			high,
			cover: cover.mul(gone.select(0, 1)),
		}
	}
}

/**
 * 風吹布：釘住的那一排不動，越往下動得越多；一陣一陣的，而且從一邊傳到另一邊。
 * sway：垂一公尺的地方最多動多少公尺
 */
export function flutter({ sway = 0.07, pace = 1 } = {}) {
	const { along, deep } = hang(),
		t = time.mul(pace),
		place = positionLocal.x.mul(0.35).add(positionLocal.z.mul(0.27)),
		gust = sin(t.mul(0.53).add(place))
			.mul(sin(t.mul(0.31).add(1.3)))
			.mul(0.5)
			.add(0.5),
		wave = sin(t.mul(2.3).sub(deep.mul(3.1)).add(along.mul(2.2)).add(place.mul(4))),
		ripple = sin(t.mul(4.7).sub(deep.mul(7)).add(along.mul(6.3))).mul(0.3),
		k = deep.min(1.6).pow(1.5).mul(gust.mul(0.85).add(0.15)).mul(sway)
	return positionLocal.add(normalLocal.mul(wave.add(ripple).mul(k)))
}
