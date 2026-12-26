// 東西放久了的樣子：裂、崩角、垂流的水痕、積灰、返潮、鏽。每一種是一個 Aging，材料用資料列出自己有哪幾種。
// 跟 worn.js 的分別：那邊是「這塊地哪裡有人走」，照場地畫；這裡是材料自己老了，不必指定位置。
import { plankFrame } from './plank.js'
import {
	cameraPosition,
	float,
	mix,
	normalViewGeometry,
	normalWorldGeometry,
	positionView,
	positionViewDirection,
	positionWorld,
	transformNormalToView,
	vec3,
} from 'three/tsl'
import { crumb, speckle } from '../grain.js'

/** 石灰與水垢 #A9A294、積灰、青苔、鐵鏽；都是線性色 */
const LIME = vec3(0.24, 0.22, 0.18)
const DUST = vec3(0.1, 0.088, 0.07)
const MOSS = vec3(0.028, 0.038, 0.016)
const RUSTED = vec3(0.13, 0.05, 0.022)

/** 朝上的面、直立的面各佔幾成 */
const flatness = () => normalWorldGeometry.y.smoothstep(0.55, 0.85)
const upright = () => normalWorldGeometry.y.abs().smoothstep(0.35, 0.7).oneMinus()

/** 一種老化，抽象。power：多重 0～1 */
export class Aging {
	/** 這一種老化自己的預設值；子類別寫在這裡，不要寫成欄位，欄位會蓋掉呼叫端給的 */
	static traits = {}
	constructor(opts = {}) {
		if (new.target === Aging) throw new Error('Aging 是抽象的')
		Object.assign(this, { power: 1 }, new.target.traits, opts)
	}
	/**
	 * 改這一點的樣子。look：{ color, rough, high }，high 是表面起伏（公尺，凹是負的）；
	 * 會破洞的再多回傳 cover：1 是還在，0 是破掉了
	 * at：{ p 模型座標（公尺）, big 大片的深淺 -1～1, edge 離稜邊多近 0～1 }
	 */
	leave(_look, _at) {
		throw new Error('Aging.leave 要由子類別實作')
	}
}

/** 大片深淺不一：有的石頭吃了油煙，有的褪了色 */
export class Mottle extends Aging {
	leave({ color, rough, high }, { big }) {
		const k = big.smoothstep(-0.6, 0.6)
		return {
			color: color.mul(mix(1, mix(0.6, 1.28, k), this.power)),
			rough: rough.add(k.mul(0.2 * this.power)),
			high,
		}
	}
}

/** 表面坑坑疤疤：細孔與淺凹。size：一個坑多大（公尺） */
export class Pits extends Aging {
	static traits = { size: 0.34, deep: 0.006 }
	leave({ color, rough, high }, { p }) {
		const face = crumb(p.div(this.size)),
			hole = face.negate().smoothstep(0.12, 0.62)
		return {
			color: color.mul(face.mul(0.34).sub(hole.mul(0.3)).mul(this.power).add(1)),
			rough: rough.add(hole.mul(0.2)),
			high: high.add(face.sub(hole).mul(this.deep * this.power)),
		}
	}
}

/** 裂縫：不是到處都有，成片地裂。size：裂紋多長（公尺） */
export class Cracks extends Aging {
	static traits = { size: 0.75, wide: 0.02 }
	leave({ color, rough, high }, { p, big }) {
		const line = speckle(
				p
					.div(this.size)
					.add(crumb(p.mul(0.9)).mul(0.16))
					.add(5),
			)
				.abs()
				.smoothstep(this.wide * 0.25, this.wide)
				.oneMinus(),
			k = line.mul(big.negate().smoothstep(0, 0.2)).mul(this.power)
		return {
			color: color.mul(k.mul(-0.82).add(1)),
			rough: mix(rough, 0.95, k),
			high: high.sub(k.mul(0.01)),
		}
	}
}

/** 稜邊崩掉，露出裡面沒被燻黑的石頭 */
export class Chips extends Aging {
	static traits = { raw: vec3(0.15, 0.148, 0.15) }
	leave({ color, rough, high }, { p, edge }) {
		const bite = crumb(p.mul(1.3).add(11)),
			k = edge.add(bite.mul(0.9)).smoothstep(0.8, 1.35).mul(this.power)
		return {
			color: mix(color, color.mul(1.55).add(this.raw.mul(0.16)), k.mul(bite.mul(0.5).add(0.75))),
			rough: mix(rough, 0.96, k),
			high: high.sub(k.mul(0.012)),
		}
	}
}

/** 牆上往下流的水痕：多半是黑的，偶爾是析出來的石灰白 */
export class Runs extends Aging {
	static traits = { stain: vec3(0.012, 0.012, 0.012), pale: LIME }
	leave({ color, rough, high }, { p, big }) {
		const frayed = crumb(p.mul(0.8)).mul(0.22),
			run = speckle(p.mul(vec3(4.3, 0.32, 4.3))).add(frayed),
			wall = upright().mul(this.power),
			dark = run.smoothstep(-0.05, 0.3).mul(big.smoothstep(-0.4, 0.3)).mul(wall),
			white = run.negate().smoothstep(0.18, 0.5).mul(big.smoothstep(0, 0.45)).mul(wall)
		return {
			color: mix(mix(color, this.stain, dark.mul(0.8)), this.pale, white.mul(0.45)),
			rough: rough.add(white.mul(0.3)),
			high,
		}
	}
}

/** 朝上的面積灰：縫裡與角落最多，風掃過的地方露出底色 */
export class Settle extends Aging {
	static traits = { dust: DUST }
	leave({ color, rough, high }, { p, big, edge }) {
		const loose = crumb(p.mul(0.7).add(3)),
			k = edge
				.mul(0.6)
				.add(loose.mul(0.6))
				.add(big.mul(0.6))
				.smoothstep(0, 0.95)
				.mul(flatness())
				.mul(this.power)
		return {
			// 灰是同一種石頭磨下來的：跟著底色走，只淺一階、暖一點
			color: mix(color, color.mul(1.35).add(this.dust.mul(0.3)), k.mul(0.85)),
			rough: mix(rough, 0.98, k),
			high: high.add(k.mul(0.003)),
		}
	}
}

/** 地面返潮：低的地方深一塊，縫邊長苔。不是積水，不反光，才不會跟水元素混在一起 */
export class Seepage extends Aging {
	static traits = { moss: MOSS }
	leave({ color, rough, high }, { p, big, edge }) {
		const frayed = crumb(p.mul(0.9).add(6)),
			k = big.negate().add(frayed.mul(0.3)).smoothstep(0.05, 0.55).mul(flatness()).mul(this.power),
			green = edge.mul(0.7).add(frayed.mul(0.8)).smoothstep(0.4, 1).mul(k)
		return {
			color: mix(color.mul(k.mul(-0.45).add(1)), this.moss, green.mul(0.7)),
			rough: mix(rough, 0.92, green),
			high,
		}
	}
}

/** 木頭風化：表面灰白、順著木紋開裂、釘子流下來的鏽水 */
export class Weathered extends Aging {
	directed = true
	static traits = { bare: vec3(0.125, 0.115, 0.1), stretch: vec3(26, 1.3, 5) }
	leave({ color, rough, high }, { p, big }) {
		const grain = speckle(plankFrame().into(p).mul(this.stretch)),
			split = grain.smoothstep(0.24, 0.42).mul(this.power),
			grey = big.smoothstep(-0.2, 0.4).mul(this.power),
			rot = big.negate().smoothstep(0.12, 0.4).mul(this.power)
		return {
			color: mix(color, this.bare, grey.mul(0.55))
				.mul(rot.mul(-0.55).add(1))
				.mul(split.mul(-0.72).add(1)),
			rough: rough.add(grey.mul(0.16)).add(split.mul(0.1)),
			high: high.sub(split.mul(0.01)).add(grain.mul(0.003)),
		}
	}
}

/** 鐵生鏽：一塊塊浮起來，把反光吃掉 */
export class Rust extends Aging {
	static traits = { tint: RUSTED }
	leave({ color, rough, high }, { p, big }) {
		const flake = crumb(p.mul(1.6)),
			k = flake.mul(0.7).add(big.mul(0.6)).smoothstep(0.05, 0.5).mul(this.power)
		return {
			color: mix(color, this.tint.mul(flake.mul(0.7).add(0.9)), k.mul(0.75)),
			rough: mix(rough, 0.95, k),
			high: high.add(k.mul(flake).mul(0.003)),
		}
	}
}

/** 布曬久了：朝上的一面褪成灰白，摺進去的地方還留著原本的顏色 */
export class Bleached extends Aging {
	static traits = { pale: vec3(0.3, 0.275, 0.23) }
	leave({ color, rough, high }, { p, big }) {
		const sun = normalWorldGeometry.y.smoothstep(-0.2, 0.8).mul(0.6).add(0.25),
			k = sun.mul(big.add(crumb(p.mul(0.5)).mul(0.4)).smoothstep(-0.7, 0.6)).mul(this.power),
			grey = color.dot(vec3(0.3, 0.5, 0.2))
		return { color: mix(color, mix(vec3(grey), this.pale, 0.35), k.mul(0.6)), rough, high }
	}
}

/** 布與紙上的汙漬：水乾掉留下一圈深色的邊，裡面泛黃，再加上油手印一樣的髒塊 */
export class Stained extends Aging {
	static traits = { size: 0.62, tea: vec3(0.72, 0.56, 0.36), soot: vec3(0.35, 0.31, 0.27) }
	leave({ color, rough, high }, { p, big }) {
		const pool = speckle(p.div(this.size).add(21)).add(crumb(p.mul(1.1)).mul(0.13)),
			inside = pool.smoothstep(0.12, 0.17),
			tide = inside.mul(pool.smoothstep(0.16, 0.3).oneMinus()),
			dirty = crumb(p.mul(0.8).add(9)).add(big.mul(0.7)).smoothstep(0.1, 0.8)
		return {
			color: color
				.mul(mix(vec3(1), this.tea, inside.mul(0.55).add(tide.mul(0.6)).mul(this.power)))
				.mul(mix(vec3(1), this.soot, dirty.mul(this.power))),
			rough: rough.add(dirty.mul(0.05)),
			high,
		}
	}
}

/** 發霉：一叢一叢的黑點，長在一直曬不乾的地方 */
export class Mildew extends Aging {
	static traits = { spot: vec3(0.02, 0.024, 0.016) }
	leave({ color, rough, high }, { p, big }) {
		const dots = speckle(p.mul(17)).smoothstep(0.2, 0.42),
			k = dots.mul(big.negate().smoothstep(0.02, 0.45)).mul(this.power)
		return { color: mix(color, this.spot, k.mul(0.75)), rough, high }
	}
}

/** 磨破：零星的破洞，洞邊的線頭顏色淺、毛毛的 */
export class Threadbare extends Aging {
	static traits = { size: 0.5, rare: 0.5 }
	leave({ color, rough, high, cover = float(1) }, { p }) {
		const rot = speckle(p.div(this.size).add(33)).add(crumb(p.mul(2.3)).mul(0.12)),
			gone = this.rare / this.power
		return {
			color: mix(color, color.mul(1.5).add(0.02), rot.smoothstep(gone - 0.14, gone)),
			rough,
			high,
			cover: cover.mul(rot.lessThan(gone).select(1, 0)),
		}
	}
}

/** 紙：舊了發黃變脆，邊上深、中間淺 */
export class Yellowed extends Aging {
	static traits = { aged: vec3(0.3, 0.215, 0.115) }
	leave({ color, rough, high }, { p, big, edge }) {
		const k = edge
			.mul(0.6)
			.add(big.mul(0.4))
			.add(crumb(p.mul(2)).mul(0.25))
			.smoothstep(-0.3, 0.9)
		return { color: mix(color, this.aged.mul(color.g.mul(2.2)), k.mul(this.power)), rough, high }
	}
}

/** 把起伏與掃描來的凹凸變成法線（視角空間）。遠處的起伏比像素還細，慢慢收掉，免得閃爍 */
function emboss(high, tilt) {
	// 快要轉到背面的地方，螢幕上的差分算不準，輪廓會碎成黑白點：起伏在那裡收掉
	const square = normalViewGeometry.dot(positionViewDirection).smoothstep(0.12, 0.5),
		n = tilt
			? normalViewGeometry.add(transformNormalToView(tilt).mul(square)).normalize()
			: normalViewGeometry,
		px = positionView.dFdx(),
		py = positionView.dFdy(),
		a = py.cross(n),
		b = n.cross(px),
		det = px.dot(a),
		near = positionWorld.distance(cameraPosition).smoothstep(14, 34).oneMinus().mul(square),
		lean = a.mul(high.dFdx()).add(b.mul(high.dFdy())).mul(det.sign()).mul(near)
	// 斜著看時一個像素跨過好幾個坑：起伏最多歪這麼多，不讓它亂閃
	const tip = lean.div(det.abs().max(1e-9)).toVar()
	return n.sub(tip.mul(float(0.5).div(tip.length().max(0.5)))).normalize()
}

/**
 * 照順序老化。look：{ color, rough }；p：模型座標（公尺）；edge：離稜邊多近 0～1，不知道就不給
 * 回傳 { color, rough, normal, cover, grit }；沒有老化的材料原樣回傳，其餘是 null。
 * cover：破洞；grit：掃描紋理的明暗 -1～1，打光時明暗交界照它碎開
 */
export function age({ color, rough }, agings, p, edge = float(0)) {
	if (!agings?.length) return { color, rough, normal: null, cover: null, grit: null }
	const at = {
		p,
		edge,
		big: speckle(p.mul(0.52))
			.add(speckle(p.mul(1.45).add(8)).mul(0.45))
			.toVar(),
	}
	const out = agings.reduce((look, a) => ({ ...look, ...a.leave(look, at) }), {
		color,
		rough: float(rough),
		high: float(0),
	})
	return {
		color: out.color.max(0),
		rough: out.rough.clamp(0.5, 1),
		normal: emboss(out.high.toVar(), out.tilt),
		cover: out.cover ?? null,
		grit: out.grit ?? null,
	}
}
