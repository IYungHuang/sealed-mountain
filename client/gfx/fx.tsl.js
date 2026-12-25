// 由 fx.glsl 產生，不要手改；改 fx.glsl 後執行 pnpm shaders
// Three.js Transpiler r187

import {
	Fn,
	clamp,
	mul,
	sub,
	vec2,
	fract,
	dot,
	floor,
	mix,
	add,
	exp,
	pow,
	vec4,
	length,
	atan,
	cos,
	sin,
	vec3,
	abs,
	max,
	min,
	normalize,
	step,
	select,
	float,
	int,
	Loop,
	fwidth,
	mod,
	If,
	div,
} from 'three/tsl'

export const sq = /*@__PURE__*/ Fn(
	([x]) => {
		return x.mul(x)
	},
	{ x: 'float', return: 'float' },
)

export const ss = /*@__PURE__*/ Fn(
	([a, b, x]) => {
		const t = clamp(x.sub(a).div(b.sub(a)), 0.0, 1.0)

		return t.mul(t).mul(sub(3.0, mul(2.0, t)))
	},
	{ a: 'float', b: 'float', x: 'float', return: 'float' },
)

export const h21 = /*@__PURE__*/ Fn(
	([q]) => {
		const p = fract(q.mul(vec2(123.34, 345.45)))
		const k = p.add(dot(p, p.add(34.345)))

		return fract(k.x.mul(k.y))
	},
	{ q: 'vec2', return: 'float' },
)

export const vn = /*@__PURE__*/ Fn(
	([p]) => {
		const i = floor(p)
		const g = fract(p)
		const f = g.mul(g).mul(sub(3.0, mul(2.0, g)))

		return mix(
			mix(h21(i), h21(i.add(vec2(1.0, 0.0))), f.x),
			mix(h21(i.add(vec2(0.0, 1.0))), h21(i.add(vec2(1.0, 1.0))), f.x),
			f.y,
		)
	},
	{ p: 'vec2', return: 'float' },
)

export const fbm = /*@__PURE__*/ Fn(
	([p]) => {
		return vn(p)
			.mul(0.55)
			.add(vn(p.mul(2.1).add(7.3)).mul(0.3))
			.add(vn(p.mul(4.3).add(1.7)).mul(0.15))
	},
	{ p: 'vec2', return: 'float' },
)

export const slash = /*@__PURE__*/ Fn(
	([vUv, uTime, uHead, uTail, uFade, uBody, uSeed, uCol, uHot]) => {
		const u = vUv.x
		const v = vUv.y
		const back = uHead.sub(u)
		const solid = ss(0.35, 0.95, uBody)
		const hair = fbm(
			vec2(u.mul(3.2).sub(uTime.mul(1.2)).add(uSeed), v.mul(15.0).add(uSeed.mul(2.0))),
		)
		const fine = vn(vec2(u.mul(7.0).add(uSeed), v.mul(42.0)))
		const torn = fbm(vec2(u.mul(9.0).add(uSeed), v.mul(5.0).sub(uTime.mul(1.5))))
		const head = ss(0.0, 0.05, back)
		const age = clamp(uTail.sub(u).mul(1.7).add(0.45), 0.0, 1.0)
		const bite = ss(
			age.mul(0.95),
			age.mul(0.95).add(0.22),
			hair.mul(0.72).add(fine.mul(0.28)).add(v.mul(0.38)).add(solid.mul(0.45)),
		)
		const ends = ss(0.0, 0.16, u).mul(ss(1.0, 0.86, u))
		const inner = ss(0.02, add(0.4, torn.mul(0.4)).sub(solid.mul(0.25)), v)
		const body = head.mul(bite).mul(inner).mul(ends).mul(uFade)
		const edge = ss(0.8, 0.97, v)
			.mul(ss(1.0, 0.985, v))
			.mul(head)
			.mul(ends)
			.mul(uFade)
			.mul(sub(1.0, ss(0.0, 0.7, back).mul(0.65)))
		const tip = exp(sq(back.sub(0.05).mul(11.0)).negate())
			.mul(ss(0.35, 1.0, v))
			.mul(ends)
			.mul(uFade)
		const strands = pow(hair, 1.5)
			.mul(1.5)
			.mul(add(0.45, mul(0.55, v)))
		const c = uCol.mul(body).mul(strands.mul(add(0.75, uBody.mul(0.5))).add(solid.mul(0.55)))
		const d = c
			.add(
				mix(uCol, uHot, add(0.55, solid.mul(0.3)))
					.mul(edge)
					.mul(add(0.95, solid.mul(0.35))),
			)
			.add(uHot.mul(tip).mul(0.75))

		return vec4(d, clamp(body.mul(add(0.45, uBody.mul(0.45))), 0.0, 0.9))
	},
	{
		vUv: 'vec2',
		uTime: 'float',
		uHead: 'float',
		uTail: 'float',
		uFade: 'float',
		uBody: 'float',
		uSeed: 'float',
		uCol: 'vec3',
		uHot: 'vec3',
		return: 'vec4',
	},
)

export const shock = /*@__PURE__*/ Fn(
	([vUv, uTime, uK, uSeed, uCol]) => {
		const p = vUv.sub(0.5).mul(2.0)
		const r = length(p),
			a = atan(p.y, p.x)
		const n = fbm(vec2(cos(a), sin(a)).mul(3.2).add(uSeed).add(uK.mul(1.5)))
		const R = mul(0.92, uK)
		const w = mix(0.16, 0.05, uK)
		const d = r.sub(R).add(n.sub(0.5).mul(0.1))
		const ring = exp(sq(d.div(w)).negate()).add(
			mul(0.5, exp(sq(d.add(w.mul(2.0)).div(w.mul(2.6))).negate())).mul(n),
		)
		const dust = ss(R, R.mul(0.45), r)
			.mul(ss(0.0, R.mul(0.7), r))
			.mul(n)
			.mul(0.3)
		const f = sub(1.0, uK)
			.mul(ss(1.0, 0.86, r))
			.mul(ss(0.32, 0.6, n.add(sub(1.0, uK).mul(0.4))))
		const c = uCol.mul(ring.add(dust)).add(vec3(1.0, 0.92, 0.75).mul(pow(ring, 3.0)).mul(0.22))

		return vec4(c.mul(f).mul(0.8), ring.mul(f).mul(0.45))
	},
	{ vUv: 'vec2', uTime: 'float', uK: 'float', uSeed: 'float', uCol: 'vec3', return: 'vec4' },
)

export const star = /*@__PURE__*/ Fn(
	([vUv, uTime, uK, uSeed, uCol]) => {
		const p = vUv.sub(0.5).mul(2.0)
		const r = length(p)
		const q = abs(p)
		const len = mix(1.0, 0.45, uK)
		const w = mix(0.02, 0.006, uK)
		const fx = w.div(q.y.add(w.mul(0.6))).mul(pow(max(0.0, sub(1.0, q.x.div(len))), 2.2))
		const fy = w.div(q.x.add(w.mul(0.6))).mul(pow(max(0.0, sub(1.0, q.y.div(len))), 2.2))
		const a = atan(p.y, p.x)
		const rays = pow(vn(vec2(a.mul(9.0).add(uSeed), uSeed)), 5.0).mul(
			pow(max(0.0, sub(1.0, r.div(add(0.45, mul(0.35, uK))))), 1.6),
		)
		const core = exp(
			r
				.negate()
				.mul(r)
				.mul(mix(70.0, 130.0, uK)),
		)
		const halo = exp(r.negate().mul(r).mul(7.0)).mul(0.32)
		const f = pow(sub(1.0, uK), 1.4).mul(ss(1.0, 0.75, r))
		const hot = fx.add(fy).add(core)
		const c = uCol.mul(halo.mul(0.7).add(rays.mul(1.5)).add(min(hot, 1.3).mul(0.6))).add(
			vec3(1.0, 0.95, 0.82)
				.mul(ss(0.55, 1.8, hot))
				.mul(0.85),
		)

		return vec4(c.mul(f), 0.0)
	},
	{ vUv: 'vec2', uTime: 'float', uK: 'float', uSeed: 'float', uCol: 'vec3', return: 'vec4' },
)

export const beam = /*@__PURE__*/ Fn(
	([vUv, vD, uTime, uK, uThin, uCol]) => {
		const u = vUv.x
		const v = vUv.y.sub(0.5).mul(2.0)
		const n = fbm(vec2(u.mul(7.0).sub(uTime.mul(9.0)), v.mul(2.5).add(3.0)))
		const wob = vn(vec2(u.mul(5.0).sub(uTime.mul(7.0)), 2.0))
			.sub(0.5)
			.mul(0.35)
			.mul(sub(1.0, uThin))
		const d = abs(v.add(wob))
		const reach = ss(uK.mul(5.0).add(0.02), uK.mul(5.0).sub(0.12), u)
		const tail = ss(uK.mul(1.6).sub(0.75), uK.mul(1.6).sub(0.45), u.add(n.sub(0.5).mul(0.3)))
		const core = exp(
			d
				.negate()
				.mul(d)
				.mul(mix(60.0, 180.0, uThin)),
		)
		const veil = exp(d.negate().mul(d).mul(7.0)).mul(ss(0.25, 0.75, n))
		const f = reach
			.mul(tail)
			.mul(sub(1.0, ss(0.6, 1.0, uK)))
			.mul(ss(0.0, 0.04, u))
			.mul(ss(1.6, 3.2, vD))

		return vec4(
			uCol
				.mul(veil.mul(1.2).add(core.mul(0.9)))
				.add(vec3(1.0).mul(pow(core, 1.6)).mul(0.9))
				.mul(f),
			veil.mul(f).mul(0.25),
		)
	},
	{
		vUv: 'vec2',
		vD: 'float',
		uTime: 'float',
		uK: 'float',
		uThin: 'float',
		uCol: 'vec3',
		return: 'vec4',
	},
)

export const mote = /*@__PURE__*/ Fn(
	([vUv, uTime, uLit, uSeed, uCol]) => {
		const p = vUv.sub(0.5).mul(2.0)
		const r = length(p),
			a = atan(p.y, p.x)
		const n = fbm(vec2(cos(a), sin(a)).mul(2.0).add(uTime.mul(1.4)).add(uSeed))
		const core = exp(
			r
				.negate()
				.mul(r)
				.mul(mix(60.0, 26.0, uLit)),
		)
		const halo = exp(r.negate().mul(r).mul(6.0)).mul(add(0.35, mul(0.65, n)))
		const rune = exp(sq(r.sub(0.52).mul(16.0)).negate())
			.mul(ss(0.35, 0.6, vn(vec2(a.mul(2.6).add(uTime.mul(2.0)), uSeed))))
			.mul(uLit)
		const f = ss(1.0, 0.7, r).mul(mix(0.32, 1.0, uLit))

		return vec4(
			uCol
				.mul(halo.mul(0.8).add(rune.mul(0.9)).add(core.mul(0.7)))
				.add(vec3(1.0).mul(core).mul(uLit))
				.mul(f),
			halo.mul(f).mul(0.2),
		)
	},
	{ vUv: 'vec2', uTime: 'float', uLit: 'float', uSeed: 'float', uCol: 'vec3', return: 'vec4' },
)

export const spark = /*@__PURE__*/ Fn(
	([vQ, vK, vC]) => {
		const d = exp(vQ.x.negate().mul(vQ.x).mul(5.0)).mul(pow(max(0.0, sub(1.0, abs(vQ.y))), 1.3))
		const f = d.mul(sub(1.0, vK.mul(vK)))

		return vec4(
			mix(vC, vec3(1.0, 0.95, 0.82), d.mul(d).mul(sub(1.0, vK)))
				.mul(f)
				.mul(1.5),
			0.0,
		)
	},
	{ vQ: 'vec2', vK: 'float', vC: 'vec3', return: 'vec4' },
)

export const ghost = /*@__PURE__*/ Fn(
	([vN, vV, uA, uCol]) => {
		const f = sub(1.0, abs(dot(normalize(vN), normalize(vV))))
		const g = pow(f, 1.6).mul(0.85).add(0.1)

		return vec4(uCol.mul(g).mul(uA), g.mul(uA).mul(0.22))
	},
	{ vN: 'vec3', vV: 'vec3', uA: 'float', uCol: 'vec3', return: 'vec4' },
)

export const overlay = /*@__PURE__*/ Fn(
	([vUv, uTime, uVig, uBar, uFlash, uSpeed, uAspect, uTint, uFlashCol]) => {
		const p = vUv.sub(0.5).mul(2.0)
		const r = length(p.mul(vec2(0.86, 0.92)))
		const v = ss(0.42, 1.28, r).mul(uVig)
		const c = uTint.mul(v).toVar()
		const a = v.mul(0.88).toVar()
		const ang = atan(p.y, p.x.mul(uAspect)).mul(26.0)
		const st = ss(0.7, 0.92, vn(vec2(ang, uTime.mul(9.0))))
			.mul(ss(0.55, 1.25, r))
			.mul(uSpeed)
		c.addAssign(vec3(1.0, 0.86, 0.66).mul(st).mul(0.38))
		c.addAssign(uFlashCol.mul(uFlash).mul(add(0.35, mul(0.65, ss(1.5, 0.0, r)))))
		const bar = step(sub(1.0, uBar.mul(0.115)), abs(vUv.y.sub(0.5)).mul(2.0).mul(0.5).add(0.5))
		c.assign(mix(c, vec3(0.0), bar))
		a.assign(mix(a, 1.0, bar))

		return vec4(c, a)
	},
	{
		vUv: 'vec2',
		uTime: 'float',
		uVig: 'float',
		uBar: 'float',
		uFlash: 'float',
		uSpeed: 'float',
		uAspect: 'float',
		uTint: 'vec3',
		uFlashCol: 'vec3',
		return: 'vec4',
	},
)

export const rock = /*@__PURE__*/ Fn(
	([vN, vV, vP, uTime, uSeed, uCol]) => {
		const n = fbm(vP.xy.mul(2.6).add(vP.z.mul(1.9)).add(uSeed))
		const m = fbm(vP.yz.mul(5.0).sub(vP.x.mul(3.0)).add(uSeed))
		const crack = pow(sub(1.0, abs(n.mul(2.0).sub(1.0))), 26.0).add(
			mul(0.25, pow(sub(1.0, abs(m.mul(2.0).sub(1.0))), 30.0)),
		)
		const f = pow(sub(1.0, max(0.0, dot(normalize(vN), normalize(vV)))), 2.2)
		const stone = vec3(0.34, 0.29, 0.4)
			.mul(add(0.35, mul(1.1, m)))
			.mul(add(0.62, mul(0.38, vN.y)))

		return vec4(
			stone
				.add(uCol.mul(crack.mul(1.5).add(f.mul(0.9))))
				.add(vec3(1.0).mul(pow(crack, 3.0)).mul(0.5)),
			1.0,
		)
	},
	{
		vN: 'vec3',
		vV: 'vec3',
		vP: 'vec3',
		uTime: 'float',
		uSeed: 'float',
		uCol: 'vec3',
		return: 'vec4',
	},
)

export const comet = /*@__PURE__*/ Fn(
	([vUv, uTime, uSeed, uCol]) => {
		const y = abs(vUv.y.sub(0.5)).mul(2.0)
		const x = vUv.x
		const n = fbm(vec2(x.mul(4.0).sub(uTime.mul(7.0)), vUv.y.mul(5.0).add(uSeed)))
		const e = y.add(n.sub(0.5).mul(0.9)).add(x.mul(0.35))
		const body = ss(1.0, 0.25, e)
			.mul(sub(1.0, x))
			.mul(ss(0.0, 0.05, x))
		const hot = ss(0.55, 0.0, e.add(x.mul(0.9))).mul(sub(1.0, x))

		return vec4(
			uCol
				.mul(body)
				.mul(0.9)
				.add(vec3(1.0, 0.95, 0.9).mul(hot).mul(0.7)),
			body.mul(0.35),
		)
	},
	{ vUv: 'vec2', uTime: 'float', uSeed: 'float', uCol: 'vec3', return: 'vec4' },
)

export const hammer = /*@__PURE__*/ Fn(
	([vN, vV, vP, uTime, uK, uCol]) => {
		const n = fbm(vP.xy.mul(7.0).add(vP.z.mul(5.0)))
		const keep = step(uK.mul(1.05).sub(0.05), n)
		const f = pow(sub(1.0, max(0.0, dot(normalize(vN), normalize(vV)))), 1.8)
		const edge = select(uK.greaterThan(0.01), ss(0.12, 0.0, n.sub(uK)), 0.0)
		const vein = ss(0.55, 0.75, fbm(vP.zy.mul(9.0).sub(uTime.mul(0.8))))

		return vec4(
			uCol
				.mul(add(0.3, mul(0.22, vN.y)).add(f.mul(1.25)).add(vein.mul(0.4)))
				.add(vec3(1.0, 0.97, 0.85).mul(add(0.1, f.mul(f).mul(0.7)).add(edge))),
			0.4,
		).mul(keep)
	},
	{ vN: 'vec3', vV: 'vec3', vP: 'vec3', uTime: 'float', uK: 'float', uCol: 'vec3', return: 'vec4' },
)

export const smoke = /*@__PURE__*/ Fn(
	([vUv, uTime, uK, uSeed, uCol]) => {
		const p = vUv.sub(0.5).mul(2.0)
		const r = length(p)
		const n = fbm(
			p
				.mul(1.7)
				.add(uSeed)
				.add(vec2(0.0, uTime.negate().mul(0.25))),
		)
		const m = fbm(p.mul(4.2).sub(uSeed).add(uTime.mul(0.12)))
		const d = ss(1.0, 0.15, r.add(n.sub(0.5).mul(0.9))).mul(
			ss(add(0.12, uK.mul(0.55)), add(0.6, uK.mul(0.35)), n.mul(0.65).add(m.mul(0.5))),
		)
		const a = d
			.mul(ss(0.0, 0.08, uK))
			.mul(sub(1.0, ss(0.55, 1.0, uK)))
			.mul(0.72)
		const c = uCol.mul(add(0.42, mul(0.75, m)).add(mul(0.35, p.y)))

		return vec4(c.mul(a), a)
	},
	{ vUv: 'vec2', uTime: 'float', uK: 'float', uSeed: 'float', uCol: 'vec3', return: 'vec4' },
)

export const h2 = /*@__PURE__*/ Fn(
	([p]) => {
		return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))).mul(43758.5453))
	},
	{ p: 'vec2', return: 'vec2' },
)

export const cell = /*@__PURE__*/ Fn(
	([p]) => {
		const g = floor(p)
		const f = fract(p)
		const a = float(8.0).toVar()
		const b = float(8.0).toVar()

		Loop({ start: int(-1), end: 1, name: 'y', condition: '<=' }, ({ y }) => {
			Loop({ start: int(-1), end: 1, name: 'x', condition: '<=' }, ({ x }) => {
				const o = vec2(float(x), float(y))
				const d = length(o.add(h2(g.add(o))).sub(f))
				b.assign(select(d.lessThan(a), a, min(b, d)))
				a.assign(min(a, d))
			})
		})

		return vec2(a, b.sub(a))
	},
	{ p: 'vec2', return: 'vec2' },
)

export const frost = /*@__PURE__*/ Fn(
	([vUv, uTime, uK, uSeed, uCol]) => {
		const p = vUv.sub(0.5).mul(2.0)
		const r = length(p),
			a = atan(p.y, p.x)
		const spike = add(0.72, mul(0.28, fbm(vec2(cos(a), sin(a)).mul(4.0).add(uSeed))))
		const grow = sub(1.0, pow(sub(1.0, clamp(uK.mul(3.2), 0.0, 1.0)), 3.0))
		const c1 = cell(p.mul(vec2(5.0, 5.0)).add(uSeed))
		const c2 = cell(p.mul(12.0).sub(uSeed))
		const line = ss(0.09, 0.0, c1.y).add(mul(0.5, ss(0.12, 0.0, c2.y)))
		const rim = exp(sq(r.sub(spike.mul(grow)).mul(14.0)).negate())
		const in0 = ss(spike.mul(grow), spike.mul(grow).sub(0.12), r).mul(ss(1.0, 0.9, r))
		const fade = sub(1.0, ss(0.6, 1.0, uK.add(c1.x.sub(0.4).mul(0.3))))
		const glint = pow(max(0.0, sin(c1.x.mul(9.0).add(uTime.mul(3.0)).add(uSeed))), 12.0).mul(0.4)
		const c = uCol
			.mul(line.mul(0.65).add(0.16).add(glint))
			.add(vec3(1.0).mul(line.mul(line).mul(0.12).add(rim.mul(0.4))))

		return vec4(
			c
				.mul(in0)
				.mul(fade)
				.add(uCol.mul(rim).mul(fade).mul(0.6).mul(step(r, 1.0))),
			in0.mul(fade).mul(0.38),
		)
	},
	{ vUv: 'vec2', uTime: 'float', uK: 'float', uSeed: 'float', uCol: 'vec3', return: 'vec4' },
)

export const threat = /*@__PURE__*/ Fn(
	([vUv, uSize, uTime, uOn, uHot]) => {
		const p = vUv.sub(0.5).mul(uSize)
		const ex = uSize.x.mul(0.5).sub(abs(p.x)),
			ez = uSize.y.mul(0.5).sub(abs(p.y))
		const n = fbm(vec2(p.x.mul(1.6), p.y.mul(1.6).sub(uTime.mul(mix(0.5, 1.8, uHot)))))
		const d = min(ex, ez.mul(0.6)).add(n.sub(0.5).mul(0.5))
		const rim = exp(sq(d.sub(0.12).div(0.16)).negate())
		const fill = add(0.22, ss(0.4, 0.75, n)).mul(mix(0.3, 0.6, uHot))
		const flow = pow(
			add(0.5, mul(0.5, sin(p.y.mul(2.6).add(uTime.mul(mix(3.0, 9.0, uHot)))))),
			6.0,
		).mul(ss(0.0, 0.5, ex))
		const a = rim
			.mul(0.9)
			.add(fill)
			.add(flow.mul(mix(0.18, 0.5, uHot)))
			.mul(ss(-0.05, 0.1, min(ex, ez)))
			.mul(uOn)
		const c = mix(vec3(0.86, 0.13, 0.07), vec3(1.0, 0.07, 0.05), uHot)

		return vec4(
			c
				.mul(a)
				.mul(0.8)
				.add(vec3(1.0, 0.6, 0.35).mul(pow(rim, 4.0)).mul(uOn).mul(0.4)),
			clamp(a.mul(0.75), 0.0, 0.85),
		)
	},
	{ vUv: 'vec2', uSize: 'vec2', uTime: 'float', uOn: 'float', uHot: 'float', return: 'vec4' },
)

export const vein = /*@__PURE__*/ Fn(
	([p, w]) => {
		const q = p.add(
			vec2(vn(p.mul(2.3).add(3.0)), vn(p.mul(2.3).add(11.0)))
				.sub(0.5)
				.mul(0.55),
		)

		return abs(vn(q).sub(0.5)).div(w)
	},
	{ p: 'vec2', w: 'float', return: 'float' },
)

export const crack = /*@__PURE__*/ Fn(
	([vUv, uSize, uTime, uOn]) => {
		const p = vUv.sub(0.5).mul(uSize)
		const mask = ss(1.0, 0.35, length(p.div(uSize.mul(0.5))))
		const a = vein(p.mul(vec2(1.0, 0.7)).add(5.0), mul(0.075, mask).add(0.0001))
		const b = vein(p.mul(vec2(1.9, 1.4)).add(21.0), mul(0.05, mask).add(0.0001))
		const d = min(a, b)
		const edge = ss(0.12, 0.45, mask).mul(uOn)
		const hole = ss(1.0, 0.7, d).mul(edge)
		const lava = ss(0.55, 0.0, d).mul(edge)
		const glow = ss(3.2, 0.6, d).mul(mask).mul(uOn)
		const beat = add(0.7, mul(0.3, sin(uTime.mul(2.2).add(p.y))))
		const c = vec3(1.0, 0.33, 0.05)
			.mul(lava)
			.mul(beat)
			.add(vec3(1.0, 0.8, 0.4).mul(pow(lava, 5.0)).mul(0.5))
			.add(vec3(0.7, 0.16, 0.03).mul(glow).mul(0.22))

		return vec4(c, max(hole.mul(0.95), glow.mul(0.35)))
	},
	{ vUv: 'vec2', uSize: 'vec2', uTime: 'float', uOn: 'float', return: 'vec4' },
)

export const rg = /*@__PURE__*/ Fn(
	([r, R, w]) => {
		const e = fwidth(r).add(0.001)

		return ss(w.add(e), w.sub(e), abs(r.sub(R)))
	},
	{ r: 'float', R: 'float', w: 'float', return: 'float' },
)

export const rune = /*@__PURE__*/ Fn(
	([vUv, uSize, uTime, uOn]) => {
		const p = vUv.sub(0.5).mul(2.0)
		const r = length(p),
			a = atan(p.y, p.x),
			t = uTime.mul(0.25)
		const k = max(rg(r, 0.92, 0.022), max(rg(r, 0.7, 0.014), rg(r, 0.3, 0.016))).toVar()
		const u = a.add(t).mul(12.0).div(6.28318)
		const cell = mod(floor(u), 12.0)
		const f = fract(u).sub(0.5)
		const y = r.sub(0.81).div(0.075)
		const h1 = h21(vec2(cell, 2.0))
		const h2 = h21(vec2(cell, 7.0))
		const e = fwidth(f.mul(0.4)).mul(1.5).add(0.02)

		If(abs(y).lessThan(1.0), () => {
			const stem = ss(add(0.07, e), 0.07, abs(f.sub(h1.sub(0.5).mul(0.4))))
			const arm = ss(0.24, 0.1, abs(y.sub(h2.sub(0.5).mul(1.2)))).mul(step(abs(f), 0.27))
			k.assign(max(k, max(stem, arm).mul(0.9)))
		})

		const q1 = a.sub(t)
		const s1 = cos(
			floor(add(0.5, q1.div(2.0944)))
				.mul(2.0944)
				.sub(q1),
		).mul(r)
		const q2 = q1.add(1.0472)
		const s2 = cos(
			floor(add(0.5, q2.div(2.0944)))
				.mul(2.0944)
				.sub(q2),
		).mul(r)
		k.assign(max(k, max(rg(s1, 0.345, 0.014), rg(s2, 0.345, 0.014)).mul(step(r, 0.71))))
		const disc = ss(1.0, 0.86, r)
		const glow = disc.mul(add(0.16, mul(0.34, exp(r.negate().mul(r).mul(3.0)))))
		const on = uOn.mul(add(0.85, mul(0.15, sin(uTime.mul(2.6)))))

		return vec4(
			vec3(0.16, 0.5, 1.0)
				.mul(k.mul(0.95).add(glow.mul(0.75)))
				.add(vec3(0.35, 0.45, 0.35).mul(k).mul(0.35))
				.mul(on),
			disc.mul(0.55).add(k.mul(0.35)).mul(on),
		)
	},
	{ vUv: 'vec2', uSize: 'vec2', uTime: 'float', uOn: 'float', return: 'vec4' },
)

export const plan = /*@__PURE__*/ Fn(
	([vUv, uSize, uTime, uOn]) => {
		const p = vUv.sub(0.5).mul(2.0)
		const r = length(p)
		const k = fract(uTime.mul(0.9))
		const ring = exp(sq(r.sub(mix(0.95, 0.45, k)).div(0.05)).negate())
			.mul(sub(1.0, k))
			.add(exp(sq(r.sub(0.72).div(0.035)).negate()).mul(0.8))

		return vec4(
			vec3(0.3, 1.0, 0.72)
				.mul(ring.add(exp(r.negate().mul(r).mul(6.0)).mul(0.25)))
				.mul(uOn)
				.mul(ss(1.0, 0.9, r)),
			0.0,
		)
	},
	{ vUv: 'vec2', uSize: 'vec2', uTime: 'float', uOn: 'float', return: 'vec4' },
)

/** 地上刻的幾道痕：還剩幾回合。uBurn 是第一道燒掉幾成 */
export const tally = /*@__PURE__*/ Fn(
	([vUv, uTime, uOn, uCount, uBurn]) => {
		const p = vUv.sub(0.5).mul(2.0)
		const gap = float(0.42)
		const first = uCount.sub(1.0).mul(gap).mul(-0.5)
		const near = clamp(floor(p.x.sub(first).div(gap).add(0.5)), 0.0, uCount.sub(1.0))
		// 鑿出來的：上寬下窄，邊緣不齊，最後一筆略斜
		const lean = near.sub(1.0).mul(0.05).mul(p.y)
		const x = abs(p.x.sub(first).sub(near.mul(gap)).add(lean))
		const rough = fbm(p.mul(7.0).add(near.mul(3.1)))
			.sub(0.5)
			.mul(0.07)
		const wide = mix(0.075, 0.13, p.y.mul(0.5).add(0.5))
		const cut = min(wide.sub(x), sub(0.72, abs(p.y))).add(rough)
		const body = ss(0.0, 0.035, cut)
		const edge = exp(sq(cut.div(0.03)).negate())
		// 只剩一道的時候由下往上燒亮
		const lit = step(uCount, 1.5).mul(ss(uBurn.mul(1.5).sub(0.7), uBurn.mul(1.5).sub(0.8), p.y))
		const beat = add(0.85, mul(0.15, sin(uTime.mul(mix(2.0, 9.0, uBurn)))))
		// 石灰抹的，人留下的記號；輪到了才燒紅
		const c = mix(vec3(0.86, 0.83, 0.74), vec3(1.0, 0.62, 0.26), lit)
		// 周圍壓暗一圈，落在紅光上也數得清
		const ditch = ss(-0.16, 0.0, cut).mul(0.75)
		return vec4(
			c
				.mul(body.mul(mix(0.8, 1.2, lit)).add(edge.mul(lit).mul(0.4)))
				.mul(beat)
				.mul(uOn),
			max(body.mul(0.95), ditch).mul(uOn),
		)
	},
	{ vUv: 'vec2', uTime: 'float', uOn: 'float', uCount: 'float', uBurn: 'float', return: 'vec4' },
)

export const pour = /*@__PURE__*/ Fn(
	([vUv, uTime, uHot, uCol]) => {
		const p = vUv.sub(0.5).mul(2.0)
		const r = length(p)
		const a = atan(p.y, p.x)
		const rim = exp(sq(r.sub(0.95).div(0.03)).negate())
		const tick = step(0.35, fract(a.mul(2.8648).add(uTime.mul(0.35))))
		const fill = ss(1.0, 0.2, r)
			.mul(0.12)
			.add(ss(0.55, 0.95, r).mul(step(r, 0.95)).mul(0.2))
		const beat = add(0.8, mul(0.2, sin(uTime.mul(7.0))))
		const g = mix(
			rim.mul(0.95).add(fill),
			rim.mul(tick).mul(beat).mul(1.2).add(fill.mul(0.7).mul(beat)),
			uHot,
		)

		return vec4(uCol.mul(g).mul(step(r, 1.0)), 0.0)
	},
	{ vUv: 'vec2', uTime: 'float', uHot: 'float', uCol: 'vec3', return: 'vec4' },
)

export const ln = /*@__PURE__*/ Fn(
	([d, w]) => {
		return sub(1.0, ss(w.mul(0.5).sub(0.6), w.mul(0.5).add(0.7), abs(d)))
	},
	{ d: 'float', w: 'float', return: 'float' },
)

export const stroke = /*@__PURE__*/ Fn(
	([vP, vL, uTime, uKind, uOn, uShow, uSeed, uFade, uW, uFlash, uCol]) => {
		const x = vP.x
		const y = vP.y
		const ax = abs(x)
		const ink = float(0).toVar()
		const hot = float(0).toVar()
		const w = uW
		const px = x.mul(vL)
		const in1 = sub(1, ss(0.985, 1, ax))

		If(uKind.lessThan(0.5), () => {
			const th = w.mul(1.5).mul(pow(max(0, sub(1, x.mul(x))), 0.8))
			const rough = vn(vec2(px.mul(0.35).add(uSeed), 2))
				.mul(th)
				.mul(0.55)
			ink.assign(
				ss(th.negate().sub(0.7), th.negate().add(0.5).add(rough), y)
					.mul(sub(1, ss(th.mul(0.35).sub(0.6), th.mul(0.35).add(0.6), y)))
					.mul(step(0.02, th)),
			)
			ink.assign(
				max(
					ink,
					ln(y.add(w.mul(2.3)).add(x.mul(w).mul(0.8)), 1)
						.mul(sub(1, ss(0.2, 0.62, abs(x.sub(0.2)))))
						.mul(0.6),
				),
			)
			hot.assign(ink.mul(ss(th.negate().mul(0.7), th.mul(0.4), y)))
		})
			.ElseIf(uKind.lessThan(1.5), () => {
				const gate = step(0.22, fract(px.div(23).add(uSeed)))
				ink.assign(
					ln(y.sub(w.mul(1.25)), 1.2)
						.mul(in1)
						.mul(0.9)
						.add(
							ln(y.add(w.mul(1.25)), 1.2)
								.mul(in1)
								.mul(gate)
								.mul(0.75),
						),
				)
				const cell = floor(px.div(7))
				const g = vec2(fract(px.div(7)).sub(0.5), y.div(7))
				const tw = h21(
					vec2(cell, floor(uTime.mul(1.4).add(h21(vec2(cell, uSeed)).mul(4))).add(uSeed)),
				)
				const gl = max(
					ln(g.x.mul(7), 1.1).mul(step(abs(g.y), 0.3)),
					ln(g.y.sub(tw.sub(0.5).mul(0.4)).mul(7), 1.1).mul(step(abs(g.x), 0.32)),
				).mul(step(0.3, tw))
				ink.assign(max(ink, gl.mul(in1).mul(step(ax, 0.9))))
				const st = vec2(ax.sub(1).mul(vL), y)
				const star = max(0, sub(1, abs(st.x).add(abs(st.y)).div(w.mul(1.5).add(1.5))))
				ink.assign(max(ink, ss(0, 0.35, star)))
				hot.assign(gl.mul(0.7).add(star))
			})
			.ElseIf(uKind.lessThan(2.5), () => {
				const v = y.sub(
					sin(px.mul(0.35).add(uTime.mul(46)))
						.mul(uOn)
						.mul(0.7)
						.mul(sub(1, x.mul(x))),
				)
				ink.assign(ln(v, add(0.9, w.mul(0.32))).mul(sub(1, ss(1.1, 1.25, ax))))
				ink.assign(
					max(
						ink,
						ln(ax.sub(1).mul(vL).add(y.mul(0.45)), 1.6).mul(step(abs(y), w.mul(1.9).add(1))),
					),
				)
				ink.assign(
					max(
						ink,
						ss(
							0,
							1,
							w
								.mul(1.1)
								.add(1)
								.sub(abs(px).mul(0.5))
								.sub(abs(y.add(w.mul(1.4)))),
						).mul(uOn),
					),
				)
				hot.assign(ink.mul(0.6))
			})
			.Else(() => {
				ink.assign(ln(y, w.mul(1.7).add(0.8)).mul(step(ax, 0.8)))
				ink.assign(
					max(
						ink,
						step(0.7, ax)
							.mul(step(ax, add(0.8, div(2, vL))))
							.mul(step(y, w.mul(0.85)))
							.mul(step(w.negate().mul(2.8).sub(2), y)),
					),
				)
				const rv = sub(
					1,
					ss(w.mul(1.5).add(1.5), w.mul(1.5).add(2.7), abs(px).add(abs(y.add(w.mul(0.2))))),
				)
				const cut = ln(y, 1).mul(step(ax, 0.6)).mul(sub(1, rv))
				ink.assign(max(ink.mul(sub(1, cut.mul(0.7))), rv))
				hot.assign(rv.mul(0.8))
			})

		const draw = ss(0, 0.25, uShow.mul(1.6).sub(x.add(1.25).div(2.5)))
		const run = exp(
			sq(fract(uTime.mul(0.45).add(uSeed)).mul(3.4).sub(1.7).sub(x).mul(3.2)).negate(),
		).mul(uOn)
		const c = mix(vec3(0.93, 0.95, 1), uCol, add(0.35, mul(0.65, uOn))).toVar()
		c.assign(
			mix(
				c,
				vec3(1),
				clamp(
					hot
						.mul(add(0.25, mul(0.35, uOn)))
						.add(run.mul(0.8))
						.add(uFlash),
					0,
					1,
				),
			),
		)
		const d = abs(y).div(w.mul(2).add(3))
		const edge = sub(1, ss(0.75, 1.22, ax))
		const dark = exp(d.negate().mul(d).mul(0.9)).mul(edge).mul(0.5)
		const glow = exp(d.negate().mul(d).mul(0.35))
			.mul(edge)
			.mul(uOn)
			.mul(add(0.3, mul(0.25, run)).add(uFlash))
		const a = max(ink, max(dark, glow)).toVar()
		c.assign(mix(mix(vec3(0.02, 0.025, 0.06), uCol, clamp(glow.mul(2), 0, 1)), c, ink))
		a.mulAssign(draw.mul(uFade))

		return vec4(c, a)
	},
	{
		vP: 'vec2',
		vL: 'float',
		uTime: 'float',
		uKind: 'float',
		uOn: 'float',
		uShow: 'float',
		uSeed: 'float',
		uFade: 'float',
		uW: 'float',
		uFlash: 'float',
		uCol: 'vec3',
		return: 'vec4',
	},
)

export const wick = /*@__PURE__*/ Fn(
	([vP, vL, uTime, uBurn, uFade, uCol]) => {
		const head = sub(1.0, mul(2.0, uBurn))
		const px = vP.x.sub(head).mul(vL)
		const wob = vn(vec2(vP.x.mul(vL).mul(0.12), 3.0))
			.sub(0.5)
			.mul(1.6)
		const rope = ln(vP.y.sub(wob), 2.4).mul(sub(1.0, ss(0.99, 1.01, abs(vP.x))))
		const left = sub(1.0, ss(-1.0, 1.0, px))
		const flick = add(0.75, mul(0.25, sin(uTime.mul(31.0))).mul(sin(uTime.mul(17.0))))
		const d = px.mul(px).add(vP.y.mul(vP.y))
		const core = exp(d.negate().div(12.0))
		const halo = exp(d.negate().div(150.0)).mul(flick)
		const warm = left.mul(exp(px.div(26.0)))
		const c = mix(vec3(0.3, 0.27, 0.26), uCol, left).toVar()
		c.assign(mix(c, vec3(1.0, 0.93, 0.76), clamp(core.add(warm.mul(0.6)), 0.0, 1.0)))
		c.assign(mix(c, uCol, halo.mul(sub(1.0, core)).mul(0.6)))
		const dark = exp(vP.y.negate().mul(vP.y).div(16.0))
			.mul(sub(1.0, ss(0.95, 1.05, abs(vP.x))))
			.mul(0.45)
		const ink = max(rope.mul(mix(0.5, 1.0, left)), max(core, halo.mul(0.75)))
		c.assign(mix(vec3(0.02, 0.025, 0.06), c, clamp(ink.mul(1.6), 0.0, 1.0)))

		return vec4(c, max(ink, dark).mul(uFade))
	},
	{
		vP: 'vec2',
		vL: 'float',
		uTime: 'float',
		uBurn: 'float',
		uFade: 'float',
		uCol: 'vec3',
		return: 'vec4',
	},
)

export const flame = /*@__PURE__*/ Fn(
	([vUv, uTime, uSeed]) => {
		const t = uTime.mul(0.9).add(uSeed)
		const x = vUv.x.sub(0.5).mul(2.0)
		const y = vUv.y
		const w1 = fbm(vec2(x.mul(1.3).add(uSeed), y.mul(1.6).sub(t.mul(1.5))))
		const w2 = fbm(vec2(x.mul(3.1).sub(uSeed), y.mul(3.4).sub(t.mul(2.6)).add(w1)))
		const bend = x.add(w1.sub(0.5).mul(1.3).mul(y)).add(w2.sub(0.5).mul(0.5).mul(y))
		const width = mul(0.62, pow(max(0.0, sub(1.0, y)), 0.55))
			.mul(ss(-0.02, 0.16, y))
			.add(0.001)
		const body = sub(1.0, ss(0.25, 1.0, abs(bend).div(width).add(w2.sub(0.35).mul(1.5).mul(y))))
		const tongue = ss(0.18, 0.62, w2.mul(0.75).add(sub(1.0, y).mul(0.55))).mul(body)
		const hot = ss(0.45, 1.0, tongue).mul(ss(0.85, 0.1, y))
		const c = mix(vec3(0.62, 0.07, 0.02), vec3(1.0, 0.36, 0.06), ss(0.1, 0.6, tongue))
		const d = mix(c, vec3(1.0, 0.86, 0.5), hot.mul(0.85))

		return vec4(d.mul(tongue), tongue.mul(0.35))
	},
	{ vUv: 'vec2', uTime: 'float', uSeed: 'float', return: 'vec4' },
)

export const blaze = /*@__PURE__*/ Fn(
	([vUv, uTime]) => {
		const p = vUv.sub(0.5).mul(vec2(9.0, 14.0))
		const a = fbm(p.add(vec2(0.0, uTime.mul(0.16))))
		const b = fbm(p.mul(2.3).add(vec2(a.mul(2.4), uTime.mul(-0.22))))
		const vein = pow(sub(1.0, abs(b.mul(2.0).sub(1.0))), 5.0)
		const fade = ss(0.5, 0.2, abs(vUv.x.sub(0.5))).mul(ss(0.5, 0.25, abs(vUv.y.sub(0.5))))
		const c = vec3(0.7, 0.13, 0.03)
			.mul(ss(0.3, 0.8, a))
			.mul(0.7)
			.add(vec3(1.0, 0.5, 0.12).mul(vein))

		return vec4(c.mul(fade), fade.mul(0.8))
	},
	{ vUv: 'vec2', uTime: 'float', return: 'vec4' },
)

export const inside = /*@__PURE__*/ Fn(
	([s, p, boss]) => {
		const d = p.sub(boss)
		const r = length(d)
		const si = sin(s.y)
		const co = cos(s.y)
		const band = min(r.sub(s.y), s.z.sub(r))
		const along = d.x.mul(si).add(d.y.mul(co))
		const len = select(s.w.greaterThan(0.0), s.w, 999.0)
		const strip = min(s.z.sub(abs(d.x.mul(co).sub(d.y.mul(si)))), min(along, len.sub(along)))
		const disc = s.w.sub(length(p.sub(vec2(s.y, s.z))))
		const slab = min(s.x.sub(10.0).sub(abs(p.x.sub(s.y))), s.w.sub(abs(p.y.sub(s.z))))

		return select(
			s.x.lessThan(0.5),
			-99.0,
			select(
				s.x.lessThan(1.5),
				band,
				select(s.x.lessThan(2.5), strip, select(s.x.lessThan(9.5), disc, slab)),
			),
		)
	},
	{ s: 'vec4', p: 'vec2', boss: 'vec2', return: 'float' },
)

export const fuse = /*@__PURE__*/ Fn(
	([s, p, boss, burn]) => {
		const d = p.sub(boss)
		const disc = length(p.sub(vec2(s.y, s.z))).div(max(s.w, 0.01))
		const band = length(d)
			.sub(s.y)
			.div(max(min(s.z, 15.0).sub(s.y), 0.01))
		const strip = d.x
			.mul(sin(s.y))
			.add(d.y.mul(cos(s.y)))
			.div(select(s.w.greaterThan(0.0), s.w, 15.0))
		// 長方形從中央往四邊燒
		const slab = max(
			abs(p.x.sub(s.y)).div(max(s.x.sub(10.0), 0.01)),
			abs(p.y.sub(s.z)).div(max(s.w, 0.01)),
		)
		const t = select(
			s.x.lessThan(1.5),
			band,
			select(s.x.lessThan(2.5), strip, select(s.x.lessThan(9.5), disc, slab)),
		)
		const on = ss(0.0, 0.08, inside(s, p, boss)).mul(step(0.001, burn))

		return vec2(
			sub(1.0, ss(burn.sub(0.05), burn, t)),
			exp(sq(t.sub(burn).div(0.028)).negate()),
		).mul(on)
	},
	{ s: 'vec4', p: 'vec2', boss: 'vec2', burn: 'float', return: 'vec2' },
)

export const zones = /*@__PURE__*/ Fn(
	([vP, uBoss, uA0, uA1, uB0, uB1, uTime, uOnA, uOnB, uHot, uBurn]) => {
		const n = fbm(vec2(vP.x.mul(1.6), vP.y.mul(1.6).sub(uTime.mul(mix(0.4, 1.8, uHot)))))
		const w = n.sub(0.5).mul(0.24)
		const a = max(inside(uA0, vP, uBoss), inside(uA1, vP, uBoss)).add(w)
		const b = max(inside(uB0, vP, uBoss), inside(uB1, vP, uBoss)).add(w)
		const ra = exp(sq(a.sub(0.1).div(0.09)).negate()).mul(uOnA)
		const rb = exp(sq(b.sub(0.1).div(0.09)).negate()).mul(uOnB)
		const hatch = ss(
			0.55,
			0.95,
			sin(
				vP.x
					.add(vP.y)
					.mul(5.0)
					.sub(uTime.mul(mix(0.8, 6.0, uHot))),
			),
		)
		const fa = ss(-0.02, 0.14, a).mul(uOnA)
		const fb = ss(-0.02, 0.14, b).mul(uOnB)
		const body = max(fa, fb)
		const both = min(fa, fb)
		const heat = body
			.mul(add(0.16, mul(0.2, ss(0.4, 0.75, n))).add(mul(0.12, hatch)))
			.mul(mix(1.0, 1.9, uHot))
			.add(both.mul(0.22))
		const rim = max(ra, rb)
		const c = mix(vec3(0.86, 0.15, 0.06), vec3(1.0, 0.07, 0.04), uHot)
		const q = vP.add(vec2(w, w).mul(0.5))
		const f0 = max(fuse(uA0, q, uBoss, uBurn.x), fuse(uA1, q, uBoss, uBurn.y)).mul(uOnA)
		const f1 = max(fuse(uB0, q, uBoss, uBurn.z), fuse(uB1, q, uBoss, uBurn.w)).mul(uOnB)
		const f = max(f0, f1)
		const ember = f.x.mul(add(0.06, mul(0.16, ss(0.4, 0.8, n))))
		const lit = vec3(1.0, 0.22, 0.05)
			.mul(ember)
			.add(vec3(1.0, 0.62, 0.26).mul(f.y).mul(1.1))

		return vec4(
			c
				.mul(heat.add(rim.mul(0.9)))
				.add(vec3(1.0, 0.6, 0.35).mul(pow(rim, 4.0)).mul(0.45))
				.add(lit),
			clamp(heat.mul(0.9).add(rim.mul(0.5)).add(ember.mul(0.5)).add(f.y.mul(0.5)), 0.0, 0.9),
		)
	},
	{
		vP: 'vec2',
		uBoss: 'vec2',
		uA0: 'vec4',
		uA1: 'vec4',
		uB0: 'vec4',
		uB1: 'vec4',
		uTime: 'float',
		uOnA: 'float',
		uOnB: 'float',
		uHot: 'float',
		uBurn: 'vec4',
		return: 'vec4',
	},
)
