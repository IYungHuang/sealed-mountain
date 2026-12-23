// 特效池、殘影、鏡位混合、暗角與黑邊疊層
import { BossCine } from './core.js'

BossCine.createStage = (THREE, env) => {
	'use strict'
	const { T, clamp, lerp, smooth } = BossCine
	const { scene, camera, stageRig, heroes, bossGroup, renderer } = env
	const kindAt = (i) => (heroes[i] ? heroes[i].kind : i)
	const uTime = { value: 0 }
	const NOISE = [
		'float h21(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }',
		'float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
		'  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }',
		'float fbm(vec2 p) { return vn(p) * 0.55 + vn(p * 2.1 + 7.3) * 0.3 + vn(p * 4.3 + 1.7) * 0.15; }',
	].join('\n')
	const UV_VERT =
		'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }'
	// 預乘混合：rgb 直接加亮、a 壓暗背景，暗紅斬波在暗背景上才有實體感
	function fxMat(opts) {
		return new THREE.ShaderMaterial(
			Object.assign(
				{
					transparent: true,
					depthWrite: false,
					side: THREE.DoubleSide,
					toneMapped: false,
					blending: THREE.CustomBlending,
					blendEquation: THREE.AddEquation,
					blendSrc: THREE.OneFactor,
					blendDst: THREE.OneMinusSrcAlphaFactor,
				},
				opts,
			),
		)
	}
	function fxMesh(geo, mat, order) {
		const m = new THREE.Mesh(geo, mat)
		m.frustumCulled = false
		m.visible = false
		m.renderOrder = order || 20
		return m
	}
	const fxRoot = new THREE.Group()
	stageRig.add(fxRoot)
	// 四人的代表色：餘燼紅、奧術青、葉綠、聖金；STAR_AT 是霸王身上的三個命中點
	const KIND_COL = [0xff7a3c, 0x5fd0ff, 0x9be86a, 0xffc23d],
		STAR_AT = [
			[-0.45, 3.2, -3.9],
			[0.4, 3.9, -4.0],
			[0, 3.5, -3.8],
		],
		v3c = new THREE.Vector3()

	// ── 弧形劍氣：帶弓形厚度的彎月網格，沿弧長掃過並侵蝕消散 ──
	function arcGeometry() {
		const U = 56,
			V = 8,
			pos = [],
			uv = [],
			idx = []
		for (let i = 0; i <= U; i++) {
			const u = i / U,
				a = lerp(-1.4, 1.4, u) + Math.PI / 2
			const width = 0.4 * Math.pow(Math.sin(u * Math.PI), 0.9) + 0.004
			for (let j = 0; j <= V; j++) {
				const v = j / V,
					r = 1 - width * (1 - v)
				pos.push(Math.cos(a) * r, Math.sin(a) * r - 0.35, 0.42 * Math.cos((u - 0.5) * Math.PI) * v)
				uv.push(u, v)
			}
		}
		for (let i = 0; i < U; i++)
			for (let j = 0; j < V; j++) {
				const a = i * (V + 1) + j,
					b = a + V + 1
				idx.push(a, b, a + 1, b, b + 1, a + 1)
			}
		const g = new THREE.BufferGeometry()
		g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
		g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
		g.setIndex(idx)
		return g
	}
	const arcGeo = arcGeometry()
	function slashMat() {
		return fxMat({
			uniforms: {
				uTime,
				uHead: { value: 0 },
				uTail: { value: 0 },
				uFade: { value: 1 },
				uBody: { value: 0 },
				uSeed: { value: 0 },
				uCol: { value: new THREE.Color() },
				uHot: { value: new THREE.Color() },
			},
			vertexShader: UV_VERT,
			fragmentShader: [
				'uniform float uTime, uHead, uTail, uFade, uBody, uSeed; uniform vec3 uCol, uHot; varying vec2 vUv;',
				NOISE,
				'void main() {',
				'  float u = vUv.x, v = vUv.y;',
				'  float streak = fbm(vec2(u * 5.0 - uTime * 3.0 + uSeed, v * 15.0 + uSeed * 3.1));',
				'  float rag = fbm(vec2(u * 13.0 + uSeed, v * 3.0 - uTime * 1.5));',
				'  float head = smoothstep(uHead, uHead - 0.10, u);',
				'  float tail = smoothstep(uTail - 0.05, uTail + 0.22, u + (rag - 0.5) * 0.35);',
				'  float edge = smoothstep(0.45, 0.93, v) * smoothstep(1.0, 0.965, v);',
				'  float veil = pow(v, 1.7) * smoothstep(1.0, 0.94, v) * smoothstep(0.18, 0.78, streak + v * 0.28);',
				'  float ends = smoothstep(0.0, 0.13, u) * smoothstep(1.0, 0.87, u);',
				'  float m = head * tail * ends * uFade;',
				'  float lead = exp(-pow((uHead - u) * 9.0, 2.0)) * edge;',
				'  vec3 c = uCol * (veil * 0.62 + edge * 0.55) + uHot * (pow(edge, 3.5) * (0.35 + 0.5 * rag) + lead * 0.45);',
				'  float a = clamp((veil * 0.9 + edge * 0.5) * uBody, 0.0, 0.92);',
				'  gl_FragColor = vec4(c * m, a * m);',
				'}',
			].join('\n'),
		})
	}
	// 特效直接輸出 sRGB（不經 tone mapping），顏色要先轉回顯示值
	function setCol(u, c) {
		u.value.set(c).convertLinearToSRGB()
	}
	function pool(n, make) {
		const a = []
		for (let i = 0; i < n; i++) {
			const m = make()
			m.userData.age = -1
			a.push(m)
		}
		return a
	}
	function take(arr) {
		let best = arr[0]
		for (const m of arr) {
			if (!m.visible) return m
			if (m.userData.age > best.userData.age) best = m
		}
		return best
	}
	const slashes = pool(8, () => {
		const m = fxMesh(arcGeo, slashMat(), 24)
		fxRoot.add(m)
		return m
	})
	function slash(o) {
		const m = take(slashes),
			u = m.material.uniforms
		m.userData.age = o.age === undefined ? 70 : o.age
		m.userData.life = o.life || 420
		m.userData.sweep = o.sweep || 150
		m.userData.grow = o.grow || 0.12
		m.userData.size = o.size
		m.position.set(o.x, o.y, o.z)
		m.rotation.set(o.rx || 0, o.ry || 0, o.rz || 0)
		m.userData.ry = o.ry || 0
		setCol(u.uCol, o.color)
		setCol(u.uHot, o.hot || 0xfff3d0)
		u.uBody.value = o.body || 0.25
		u.uSeed.value = Math.random() * 20
		m.userData.flip = o.flip ? -1 : 1
		m.visible = true
		updateSlash(m, 0)
	}
	function updateSlash(m, dt) {
		const d = m.userData
		d.age += dt
		if (d.age >= d.life) {
			d.age = -1
			m.visible = false
			return
		}
		const u = m.material.uniforms,
			k = d.age / d.life
		u.uHead.value = clamp(d.age / d.sweep, 0, 1) * 1.12
		u.uTail.value = lerp(-0.4, 1.25, smooth(0.28, 1, k))
		u.uFade.value = 1 - smooth(0.72, 1, k)
		const s = d.size * (1 + d.grow * k)
		m.scale.set(s * d.flip, s, s)
	}

	// ── 霸王斬波（位置由 lead 推算，不走壽命）──
	const waves = pool(3, () => {
		const m = fxMesh(arcGeo, slashMat(), 23)
		const u = m.material.uniforms
		setCol(u.uCol, 0xc40f1c)
		setCol(u.uHot, 0xff7a48)
		u.uBody.value = 0.95
		u.uHead.value = 1.3
		u.uTail.value = -0.5
		fxRoot.add(m)
		return m
	})
	const WAVE_STYLE = {
		abyss_slash: [
			{ rz: 2.5, s: 2.5 },
			{ rz: -2.5, s: 2.5 },
		],
		wolnir_slam: [
			{ rz: 0, s: 2.9, ground: 1 },
			{ rz: 0, s: 3.5, ground: 1 },
		],
		void_barrage: [
			{ rz: 1.95, s: 2.0 },
			{ rz: -1.95, s: 2.0 },
			{ rz: 3.14, s: 2.6 },
		],
		shield_ritual: [{ rz: 0, s: 3.2, ground: 1 }],
	}

	// ── 衝擊環 ──
	const ringGeo = new THREE.PlaneGeometry(2, 2)
	const rings = pool(14, () => {
		const m = fxMesh(
			ringGeo,
			fxMat({
				uniforms: {
					uTime,
					uK: { value: 0 },
					uSeed: { value: 0 },
					uCol: { value: new THREE.Color() },
				},
				vertexShader: UV_VERT,
				fragmentShader: [
					'uniform float uTime, uK, uSeed; uniform vec3 uCol; varying vec2 vUv;',
					NOISE,
					'void main() {',
					'  vec2 p = (vUv - 0.5) * 2.0; float r = length(p), a = atan(p.y, p.x);',
					'  float n = fbm(vec2(cos(a), sin(a)) * 3.2 + uSeed + uK * 1.5);',
					'  float R = 0.92 * uK, w = mix(0.16, 0.05, uK);',
					'  float d = r - R + (n - 0.5) * 0.10;',
					'  float ring = exp(-pow(d / w, 2.0)) + 0.5 * exp(-pow((d + w * 2.0) / (w * 2.6), 2.0)) * n;',
					'  float dust = smoothstep(R, R * 0.45, r) * smoothstep(0.0, R * 0.7, r) * n * 0.3;',
					'  float f = (1.0 - uK) * smoothstep(1.0, 0.86, r) * smoothstep(0.32, 0.6, n + (1.0 - uK) * 0.4);',
					'  vec3 c = uCol * (ring + dust) + vec3(1.0, 0.92, 0.75) * pow(ring, 3.0) * 0.22;',
					'  gl_FragColor = vec4(c * f * 0.8, ring * f * 0.45);',
					'}',
				].join('\n'),
			}),
			22,
		)
		fxRoot.add(m)
		return m
	})
	function ring(o) {
		if (quiet && o.z > -2) return
		const m = take(rings),
			u = m.material.uniforms
		m.userData.age = o.age || 40
		m.userData.life = o.life || 520
		m.position.set(o.x, o.y, o.z)
		m.rotation.set(o.ground ? -Math.PI / 2 : o.rx || 0, 0, 0)
		m.userData.ground = !!o.ground
		m.scale.setScalar(o.size)
		setCol(u.uCol, o.color)
		u.uSeed.value = Math.random() * 30
		m.visible = true
		updateRing(m, 0)
	}
	function updateRing(m, dt) {
		const d = m.userData
		d.age += dt
		if (d.age >= d.life) {
			d.age = -1
			m.visible = false
			return
		}
		m.material.uniforms.uK.value = 1 - Math.pow(1 - d.age / d.life, 2.2)
	}

	// ── 十字星芒（面向鏡頭）──
	const BILL_VERT = [
		'uniform float uSize, uRot; varying vec2 vUv;',
		'void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);',
		'  float c = cos(uRot), s = sin(uRot); mv.xy += mat2(c, s, -s, c) * position.xy * uSize; gl_Position = projectionMatrix * mv; }',
	].join('\n')
	const stars = pool(8, () => {
		const m = fxMesh(
			ringGeo,
			fxMat({
				depthTest: false,
				uniforms: {
					uK: { value: 0 },
					uSize: { value: 1 },
					uRot: { value: 0 },
					uSeed: { value: 0 },
					uCol: { value: new THREE.Color() },
				},
				vertexShader: BILL_VERT,
				fragmentShader: [
					'uniform float uK, uSeed; uniform vec3 uCol; varying vec2 vUv;',
					NOISE,
					'void main() {',
					'  vec2 p = (vUv - 0.5) * 2.0; float r = length(p); vec2 q = abs(p);',
					'  float len = mix(1.0, 0.45, uK);',
					'  float w = mix(0.020, 0.006, uK);',
					'  float fx = w / (q.y + w * 0.6) * pow(max(0.0, 1.0 - q.x / len), 2.2);',
					'  float fy = w / (q.x + w * 0.6) * pow(max(0.0, 1.0 - q.y / len), 2.2);',
					'  float a = atan(p.y, p.x);',
					'  float rays = pow(vn(vec2(a * 9.0 + uSeed, uSeed)), 5.0) * pow(max(0.0, 1.0 - r / (0.45 + 0.35 * uK)), 1.6);',
					'  float core = exp(-r * r * mix(70.0, 130.0, uK));',
					'  float halo = exp(-r * r * 7.0) * 0.32;',
					'  float f = pow(1.0 - uK, 1.4) * smoothstep(1.0, 0.75, r);',
					'  float hot = fx + fy + core;',
					'  vec3 c = uCol * (halo * 0.7 + rays * 1.5 + min(hot, 1.3) * 0.6) + vec3(1.0, 0.95, 0.82) * smoothstep(0.55, 1.8, hot) * 0.85;',
					'  gl_FragColor = vec4(c * f, 0.0);',
					'}',
				].join('\n'),
			}),
			40,
		)
		fxRoot.add(m)
		return m
	})
	function star(o) {
		if (quiet && o.z > -2) return
		const m = take(stars),
			u = m.material.uniforms
		m.userData.age = 25
		m.userData.life = o.life || 340
		m.position.set(o.x, o.y, o.z)
		u.uSize.value = o.size
		u.uRot.value = o.rot || 0
		setCol(u.uCol, o.color || 0xffc23d)
		u.uSeed.value = Math.random() * 50
		m.visible = true
		updateStar(m, 0)
	}
	function updateStar(m, dt) {
		const d = m.userData
		d.age += dt
		if (d.age >= d.life) {
			d.age = -1
			m.visible = false
			return
		}
		m.material.uniforms.uK.value = d.age / d.life
	}

	// ── 法術光束／光矢 ──
	const beams = pool(8, () => {
		const m = fxMesh(
			ringGeo,
			fxMat({
				uniforms: {
					uTime,
					uA: { value: new THREE.Vector3() },
					uB: { value: new THREE.Vector3() },
					uW: { value: 0.3 },
					uK: { value: 0 },
					uThin: { value: 0 },
					uCol: { value: new THREE.Color() },
				},
				vertexShader: [
					'uniform vec3 uA, uB; uniform float uW; varying vec2 vUv; varying float vD;',
					'void main() { vUv = uv; vec3 a = (modelViewMatrix * vec4(uA, 1.0)).xyz, b = (modelViewMatrix * vec4(uB, 1.0)).xyz;',
					'  vec3 p = mix(a, b, uv.x); vec3 s = normalize(cross(b - a, -p)); p += s * (uv.y - 0.5) * 2.0 * uW; vD = -p.z; gl_Position = projectionMatrix * vec4(p, 1.0); }',
				].join('\n'),
				fragmentShader: [
					'uniform float uTime, uK, uThin; uniform vec3 uCol; varying vec2 vUv; varying float vD;',
					NOISE,
					'void main() {',
					'  float u = vUv.x, v = (vUv.y - 0.5) * 2.0;',
					'  float n = fbm(vec2(u * 7.0 - uTime * 9.0, v * 2.5 + 3.0));',
					'  float wob = (vn(vec2(u * 5.0 - uTime * 7.0, 2.0)) - 0.5) * 0.35 * (1.0 - uThin);',
					'  float d = abs(v + wob);',
					'  float reach = smoothstep(uK * 5.0 + 0.02, uK * 5.0 - 0.12, u);',
					'  float tail = smoothstep(uK * 1.6 - 0.75, uK * 1.6 - 0.45, u + (n - 0.5) * 0.3);',
					'  float core = exp(-d * d * mix(60.0, 180.0, uThin));',
					'  float veil = exp(-d * d * 7.0) * smoothstep(0.25, 0.75, n);',
					'  float f = reach * tail * (1.0 - smoothstep(0.6, 1.0, uK)) * smoothstep(0.0, 0.04, u) * smoothstep(1.6, 3.2, vD);',
					'  gl_FragColor = vec4((uCol * (veil * 1.2 + core * 0.9) + vec3(1.0) * pow(core, 1.6) * 0.9) * f, veil * f * 0.25);',
					'}',
				].join('\n'),
			}),
			25,
		)
		fxRoot.add(m)
		return m
	})
	function beam(a, b, color, thin) {
		if (quiet) return
		const m = take(beams),
			u = m.material.uniforms
		m.userData.age = 55
		m.userData.life = thin ? 380 : 560
		u.uA.value.copy(a)
		u.uB.value.copy(b)
		u.uW.value = thin ? 0.24 : 0.62
		u.uThin.value = thin ? 1 : 0
		setCol(u.uCol, color)
		m.visible = true
		updateStar(m, 0)
	}

	// ── 法師的三顆光點：蓄力時繞著杖頭逐顆亮起，放開後依序飛向霸王 ──
	const motes = pool(3, () => {
		const m = fxMesh(
			ringGeo,
			fxMat({
				uniforms: {
					uTime,
					uSize: { value: 0.3 },
					uRot: { value: 0 },
					uLit: { value: 0 },
					uSeed: { value: 0 },
					uCol: { value: new THREE.Color() },
				},
				vertexShader: BILL_VERT,
				fragmentShader: [
					'uniform float uTime, uLit, uSeed; uniform vec3 uCol; varying vec2 vUv;',
					NOISE,
					'void main() {',
					'  vec2 p = (vUv - 0.5) * 2.0; float r = length(p), a = atan(p.y, p.x);',
					'  float n = fbm(vec2(cos(a), sin(a)) * 2.0 + uTime * 1.4 + uSeed);',
					'  float core = exp(-r * r * mix(60.0, 26.0, uLit)), halo = exp(-r * r * 6.0) * (0.35 + 0.65 * n);',
					'  float rune = exp(-pow((r - 0.52) * 16.0, 2.0)) * smoothstep(0.35, 0.6, vn(vec2(a * 2.6 + uTime * 2.0, uSeed))) * uLit;',
					'  float f = smoothstep(1.0, 0.7, r) * mix(0.32, 1.0, uLit);',
					'  gl_FragColor = vec4((uCol * (halo * 0.8 + rune * 0.9 + core * 0.7) + vec3(1.0) * core * uLit) * f, halo * f * 0.2);',
					'}',
				].join('\n'),
			}),
			32,
		)
		m.userData.lit = 0
		m.material.uniforms.uSeed.value = Math.random() * 9
		fxRoot.add(m)
		return m
	})
	const MOTE_FLY = 190
	/** p：正在演的法師普攻（沒有則 null） */
	function stepMotes(p, dv) {
		const tip = v3c,
			has = p && muzzle(p.hero, tip),
			beats = p ? BossCine.beatsOf(p) : null,
			w = p ? BossCine.windOf(p) : null
		motes.forEach((m, i) => {
			const u = m.material.uniforms
			if (!has || p.abort) {
				m.visible = false
				m.userData.lit = 0
				return
			}
			const pat = BossCine.patternOf(1, 'steady'),
				lit =
					p.own && p.impactT === null
						? (p.loose === null ? p.t : p.loose) >= pat.steps[i]
						: w.k > 0.25 + i * 0.25 || p.impactT !== null
			if (lit && m.userData.lit < 0.05) {
				sparks({
					x: tip.x,
					y: tip.y,
					z: tip.z,
					count: 8,
					speed: 2.4,
					color: KIND_COL[1],
					life: 0.35,
					size: 0.018,
				})
			}
			m.userData.lit += ((lit ? 1 : 0) - m.userData.lit) * (1 - Math.exp(-dv * 0.02))
			const t = uTime.value * 3.2 + (i * Math.PI * 2) / 3,
				tight = 0.34 - 0.1 * w.k
			const toHit = BossCine.moteLeft(p, i)
			if (toHit <= -20) {
				m.visible = false
				return
			}
			const u0 = clamp(1 - toHit / Math.min(MOTE_FLY, pat.loose + beats[i]), 0, 1),
				e = u0 * u0 * 0.6 + u0 * 0.4,
				bow = Math.sin(u0 * Math.PI) * 0.9
			if (e === 0 || !m.userData.from)
				m.userData.from = {
					x: tip.x + Math.cos(t) * tight,
					y: tip.y + 0.12 + Math.sin(t) * tight,
					z: tip.z + Math.sin(t * 0.7) * 0.12,
				}
			const f = m.userData.from,
				to = STAR_AT[i]
			m.position.set(
				lerp(f.x, to[0], e) + [-0.7, 0.2, 0.8][i] * bow,
				lerp(f.y, to[1], e) + [0.5, 0.9, 0.2][i] * bow,
				lerp(f.z, to[2], e),
			)
			u.uLit.value = m.userData.lit
			u.uSize.value = lerp(0.3, 0.5, e)
			setCol(u.uCol, i === 1 ? 0xb48cff : KIND_COL[1])
			m.visible = true
			if (e > 0 && dv > 0)
				sparks({
					x: m.position.x,
					y: m.position.y,
					z: m.position.z,
					count: 3,
					speed: 0.8,
					color: KIND_COL[1],
					life: 0.35,
					size: 0.02,
					spread: 0.1,
				})
		})
	}

	// ── 火花：速度方向拉長的亮絲，軌跡在 GPU 算（頓幀時跟著視覺時鐘停住）──
	const SN = 420
	const sGeo = new THREE.InstancedBufferGeometry()
	sGeo.setAttribute(
		'position',
		new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3),
	)
	sGeo.setIndex([0, 1, 2, 0, 2, 3])
	const sPos = new THREE.InstancedBufferAttribute(new Float32Array(SN * 3), 3),
		sVel = new THREE.InstancedBufferAttribute(new Float32Array(SN * 3), 3)
	const sMeta = new THREE.InstancedBufferAttribute(new Float32Array(SN * 4), 4),
		sCol = new THREE.InstancedBufferAttribute(new Float32Array(SN * 3), 3)
	for (const at of [sPos, sVel, sMeta, sCol]) at.setUsage(THREE.DynamicDrawUsage)
	for (let i = 0; i < SN; i++) sMeta.setXYZW(i, -100, 0.01, 0, 0)
	sGeo.setAttribute('aPos', sPos)
	sGeo.setAttribute('aVel', sVel)
	sGeo.setAttribute('aMeta', sMeta)
	sGeo.setAttribute('aCol', sCol)
	sGeo.instanceCount = SN
	const sparkMesh = fxMesh(
		sGeo,
		fxMat({
			uniforms: { uTime },
			vertexShader: [
				'uniform float uTime; attribute vec3 aPos, aVel, aCol; attribute vec4 aMeta; varying vec2 vQ; varying vec3 vC; varying float vK;',
				'void main() {',
				'  float age = uTime - aMeta.x; float k = age / aMeta.y; vK = k; vQ = position.xy; vC = aCol;',
				'  if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }',
				'  float drag = (1.0 - exp(-3.2 * age)) / 3.2;',
				'  vec3 p = aPos + aVel * drag - vec3(0.0, aMeta.w * age * age, 0.0);',
				'  vec3 v = aVel * exp(-3.2 * age) - vec3(0.0, 2.0 * aMeta.w * age, 0.0);',
				'  vec4 mv = modelViewMatrix * vec4(p, 1.0); vec3 vv = (modelViewMatrix * vec4(v, 0.0)).xyz;',
				'  vec2 dir = length(vv.xy) > 0.001 ? normalize(vv.xy) : vec2(0.0, 1.0);',
				'  float len = aMeta.z * (1.0 + length(vv.xy) * 0.9);',
				'  mv.xy += dir * position.y * len + vec2(-dir.y, dir.x) * position.x * aMeta.z * (1.0 - k * 0.5);',
				'  gl_Position = projectionMatrix * mv;',
				'}',
			].join('\n'),
			fragmentShader: [
				'varying vec2 vQ; varying vec3 vC; varying float vK;',
				'void main() {',
				'  float d = exp(-vQ.x * vQ.x * 5.0) * pow(max(0.0, 1.0 - abs(vQ.y)), 1.3);',
				'  float f = d * (1.0 - vK * vK);',
				'  gl_FragColor = vec4(mix(vC, vec3(1.0, 0.95, 0.82), d * d * (1.0 - vK)) * f * 1.5, 0.0);',
				'}',
			].join('\n'),
		}),
		30,
	)
	sparkMesh.visible = true
	fxRoot.add(sparkMesh)
	let sNext = 0
	const tmpC = new THREE.Color()
	function sparks(o) {
		const n = o.count || 40,
			t0 = uTime.value - (o.age === undefined ? 0.03 : o.age),
			sp = o.speed || 6
		tmpC.set(o.color || 0xffb52e).convertLinearToSRGB()
		for (let i = 0; i < n; i++) {
			const k = sNext
			sNext = (sNext + 1) % SN
			const a = Math.random() * Math.PI * 2,
				z = Math.random() * 2 - 1,
				r = Math.sqrt(1 - z * z),
				s = sp * (0.25 + Math.random() * Math.random() * 1.2)
			sPos.setXYZ(
				k,
				o.x + (Math.random() - 0.5) * (o.spread || 0.2),
				o.y + (Math.random() - 0.5) * (o.spread || 0.2),
				o.z + (Math.random() - 0.5) * (o.spread || 0.2),
			)
			sVel.setXYZ(
				k,
				Math.cos(a) * r * s + (o.dx || 0),
				Math.sin(a) * r * s + (o.dy === undefined ? sp * 0.18 : o.dy),
				z * s * 0.8 + (o.dz || 0),
			)
			sMeta.setXYZW(
				k,
				t0,
				(o.life || 0.6) * (0.5 + Math.random() * 0.8),
				(o.size || 0.028) * (0.6 + Math.random()),
				2.4,
			)
			sCol.setXYZ(k, tmpC.r, tmpC.g * (0.8 + Math.random() * 0.3), tmpC.b)
		}
		for (const at of [sPos, sVel, sMeta, sCol]) at.needsUpdate = true
	}

	// ── 殘影：與英雄共用幾何，凍結當下骨骼矩陣，菲涅耳薄殼 ──
	const ghosts = []
	const ghostVert = [
		'#include <common>',
		'#include <skinning_pars_vertex>',
		'varying vec3 vN, vV;',
		'void main() {',
		'#include <beginnormal_vertex>',
		'#include <skinbase_vertex>',
		'#include <skinnormal_vertex>',
		'#include <defaultnormal_vertex>',
		'#include <begin_vertex>',
		'#include <skinning_vertex>',
		'#include <project_vertex>',
		'  vN = normalize(transformedNormal); vV = normalize(-mvPosition.xyz);',
		'}',
	].join('\n')
	const ghostFrag = [
		'uniform vec3 uCol; uniform float uA; varying vec3 vN, vV;',
		'void main() { float f = 1.0 - abs(dot(normalize(vN), normalize(vV))); float g = pow(f, 1.6) * 0.85 + 0.10; gl_FragColor = vec4(uCol * g * uA, g * uA * 0.22); }',
	].join('\n')
	/** 換角色時先拿掉舊模型的殘影 */
	function dropHero(i) {
		heroes[i].skinned = null
		heroReact[i] = null
		for (let n = ghosts.length - 1; n >= 0; n--)
			if (ghosts[n].userData.hero === i) {
				const g = ghosts[n]
				scene.remove(g)
				g.skeleton.dispose()
				g.material.dispose()
				ghosts.splice(n, 1)
			}
	}
	function addHero(i) {
		// 弓手的弓是另一個材質（另一個 SkinnedMesh），殘影取面數最多的身體
		const v = heroes[i]
		let sm = null
		v.group.traverse((o) => {
			if (o.isSkinnedMesh && (!sm || o.geometry.index.count > sm.geometry.index.count)) sm = o
		})
		if (!sm) return
		v.skinned = sm
		for (let n = 0; n < 2; n++) {
			const g = new THREE.SkinnedMesh(
				sm.geometry,
				fxMat({
					uniforms: { uCol: { value: new THREE.Color(0x6fb7ff) }, uA: { value: 0 } },
					vertexShader: ghostVert,
					fragmentShader: ghostFrag,
					side: THREE.FrontSide,
				}),
			)
			const sk = new THREE.Skeleton(sm.skeleton.bones, sm.skeleton.boneInverses)
			sk.computeBoneTexture()
			sk.update = () => {}
			g.bind(sk, sm.bindMatrix)
			g.castShadow = false
			g.receiveShadow = false
			g.frustumCulled = false
			g.visible = false
			g.renderOrder = 18
			g.userData = { age: -1, life: 300, hero: i, a: 1 }
			scene.add(g)
			ghosts.push(g)
		}
		warm()
	}
	function ghost(i, color, life, alpha) {
		const src = heroes[i] && heroes[i].skinned
		if (!src || !src.skeleton.boneMatrices) return
		let best = null
		for (const g of ghosts)
			if (
				g.userData.hero === i &&
				(!best ||
					g.userData.age < 0 ||
					(best.userData.age >= 0 && g.userData.age > best.userData.age))
			)
				best = g
		if (!best) return
		// 直接取「這一刻」的骨骼世界矩陣，殘影不受之後的動作影響
		heroes[i].group.updateWorldMatrix(true, true)
		const sk = best.skeleton,
			m = new THREE.Matrix4()
		for (let b = 0; b < sk.bones.length; b++)
			m.multiplyMatrices(sk.bones[b].matrixWorld, sk.boneInverses[b]).toArray(
				sk.boneMatrices,
				b * 16,
			)
		sk.boneTexture.needsUpdate = true
		best.userData.age = 0
		best.userData.life = life || 300
		best.userData.a = alpha || 0.9
		setCol(best.material.uniforms.uCol, color)
		best.visible = true
	}
	const lastGhost = heroes.map(() => -999)
	function trail(i, color, gap, life, alpha) {
		const now = uTime.value * 1000
		if (now - lastGhost[i] < gap) return
		lastGhost[i] = now
		ghost(i, color, life, alpha)
	}

	// ── 全螢幕疊層：暗角、黑邊、閃光、俯衝速度線 ──
	const ovScene = new THREE.Scene(),
		ovCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1)
	const ovU = {
		uTime,
		uVig: { value: 0 },
		uTint: { value: new THREE.Color(0.1, 0.0, 0.015) },
		uBar: { value: 0 },
		uFlash: { value: 0 },
		uFlashCol: { value: new THREE.Color(1, 0.86, 0.55) },
		uSpeed: { value: 0 },
		uAspect: { value: 1.6 },
	}
	const ovMesh = new THREE.Mesh(
		new THREE.PlaneGeometry(2, 2),
		fxMat({
			depthTest: false,
			uniforms: ovU,
			vertexShader:
				'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
			fragmentShader: [
				'uniform float uTime, uVig, uBar, uFlash, uSpeed, uAspect; uniform vec3 uTint, uFlashCol; varying vec2 vUv;',
				NOISE,
				'void main() {',
				'  vec2 p = (vUv - 0.5) * 2.0; float r = length(p * vec2(0.86, 0.92));',
				'  float v = smoothstep(0.42, 1.28, r) * uVig;',
				'  vec3 c = uTint * v; float a = v * 0.88;',
				'  float ang = atan(p.y, p.x * uAspect) * 26.0;',
				'  float st = smoothstep(0.70, 0.92, vn(vec2(ang, uTime * 9.0))) * smoothstep(0.55, 1.25, r) * uSpeed;',
				'  c += vec3(1.0, 0.86, 0.66) * st * 0.38;',
				'  c += uFlashCol * uFlash * (0.35 + 0.65 * smoothstep(1.5, 0.0, r));',
				'  float bar = step(1.0 - uBar * 0.115, abs(vUv.y - 0.5) * 2.0 * 0.5 + 0.5);',
				'  c = mix(c, vec3(0.0), bar); a = mix(a, 1.0, bar);',
				'  gl_FragColor = vec4(c, a);',
				'}',
			].join('\n'),
		}),
	)
	ovMesh.frustumCulled = false
	ovScene.add(ovMesh)

	// 首次觸發不卡：所有特效先編譯一次（連同隱藏物件）
	function warm() {
		try {
			renderer.compile(scene, camera)
			renderer.compile(ovScene, ovCam)
		} catch {}
	}

	let flash = 0,
		shake = 0,
		thud = 0,
		punch = 0,
		defW = 0,
		vig = 0,
		reel = 0,
		sink = 0,
		stuck = 0
	// ── 蓄力光：掛在指尖、弓弦或錘頭，按住越久越亮，分段蓄力一段跳一級 ──
	const glows = pool(4, () => {
		const m = fxMesh(ringGeo, motes[0].material.clone(), 32)
		m.material.uniforms.uTime = uTime
		m.material.uniforms.uSeed.value = Math.random() * 9
		m.userData.lit = 0
		fxRoot.add(m)
		return m
	})
	function stepGlow(m, p, dv) {
		const kind = BossCine.kindOf(p),
			pat = BossCine.patternOf(kind, p.card),
			u = m.material.uniforms,
			w = BossCine.windOf(p)
		if (
			p.impactT !== null ||
			p.abort ||
			(!p.cam && out.shot) ||
			!muzzle(p.hero, v3c, BossCine.moveOf(kind, p.card).tip)
		) {
			m.visible = false
			m.userData.lit = 0
			m.userData.stage = 0
			return
		}
		const held = p.loose === null || p.loose === undefined ? p.t : p.loose,
			stage =
				pat.type !== 'charge'
					? 0
					: p.own
						? pat.steps.filter((s) => held >= s).length
						: Math.min(3, Math.floor(w.k * 3.4))
		const want = pat.type === 'charge' ? stage / 3 : clamp(w.k / 0.84, 0, 1)
		if (stage > (m.userData.stage || 0))
			sparks({
				x: v3c.x,
				y: v3c.y,
				z: v3c.z,
				count: 10 + stage * 8,
				speed: 2.2 + stage * 0.8,
				color: KIND_COL[kind],
				life: 0.4,
				size: 0.02,
			})
		m.userData.stage = stage
		m.userData.lit += (want - m.userData.lit) * (1 - Math.exp(-dv * 0.018))
		m.position.copy(v3c)
		u.uLit.value = m.userData.lit
		u.uSize.value =
			0.22 + 0.62 * m.userData.lit + 0.03 * Math.sin(uTime.value * 22) * m.userData.lit
		setCol(u.uCol, KIND_COL[kind])
		m.visible = w.k > 0.05
	}

	// ── 隕石：帶裂紋的岩塊拖著火尾，位置由「還有幾毫秒命中」推算 ──
	const rockGeo = (() => {
		const g = new THREE.IcosahedronGeometry(1, 5),
			pos = g.attributes.position,
			v = new THREE.Vector3()
		for (let i = 0; i < pos.count; i++) {
			v.fromBufferAttribute(pos, i).normalize()
			const n =
				Math.sin(v.x * 3.1 + v.y * 2.3) * 0.13 +
				Math.sin(v.y * 5.7 - v.z * 4.1) * 0.09 +
				Math.sin(v.z * 9.3 + v.x * 7.9) * 0.045 +
				Math.sin(v.x * 17 + v.y * 13 + v.z * 19) * 0.02
			v.multiplyScalar(1 + n - 0.12 * Math.max(0, Math.sin(v.x * 4.4 + v.z * 5.2)))
			pos.setXYZ(i, v.x, v.y, v.z)
		}
		g.computeVertexNormals()
		return g
	})()
	const meteors = pool(
		3,
		(() => {
			let no = 0
			return () => {
				const rock = fxMesh(
					rockGeo,
					fxMat({
						depthWrite: true,
						side: THREE.FrontSide,
						uniforms: { uTime, uSeed: { value: no * 3.7 }, uCol: { value: new THREE.Color() } },
						vertexShader:
							'varying vec3 vN, vV, vP; void main() { vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
						fragmentShader: [
							'uniform float uTime, uSeed; uniform vec3 uCol; varying vec3 vN, vV, vP;',
							NOISE,
							'void main() {',
							'  float n = fbm(vP.xy * 2.6 + vP.z * 1.9 + uSeed), m = fbm(vP.yz * 5.0 - vP.x * 3.0 + uSeed);',
							'  float crack = pow(1.0 - abs(n * 2.0 - 1.0), 26.0) + 0.25 * pow(1.0 - abs(m * 2.0 - 1.0), 30.0);',
							'  float f = pow(1.0 - max(0.0, dot(normalize(vN), normalize(vV))), 2.2);',
							'  vec3 stone = vec3(0.34, 0.29, 0.40) * (0.35 + 1.1 * m) * (0.62 + 0.38 * vN.y);',
							'  gl_FragColor = vec4(stone + uCol * (crack * 1.5 + f * 0.9) + vec3(1.0) * pow(crack, 3.0) * 0.5, 1.0);',
							'}',
						].join('\n'),
					}),
					21,
				)
				const tail = fxMesh(
					ringGeo,
					fxMat({
						uniforms: {
							uTime,
							uA: { value: new THREE.Vector3() },
							uB: { value: new THREE.Vector3() },
							uW: { value: 0.6 },
							uSeed: { value: no * 2.1 },
							uCol: { value: new THREE.Color() },
						},
						vertexShader: [
							'uniform vec3 uA, uB; uniform float uW; varying vec2 vUv;',
							'void main() { vUv = uv; vec3 a = (modelViewMatrix * vec4(uA, 1.0)).xyz, b = (modelViewMatrix * vec4(uB, 1.0)).xyz;',
							'  vec3 p = mix(a, b, uv.x); vec3 s = normalize(cross(b - a, -p)); p += s * (uv.y - 0.5) * 2.0 * uW * mix(1.0, 0.35, uv.x); gl_Position = projectionMatrix * vec4(p, 1.0); }',
						].join('\n'),
						fragmentShader: [
							'uniform float uTime, uSeed; uniform vec3 uCol; varying vec2 vUv;',
							NOISE,
							'void main() {',
							'  float y = abs(vUv.y - 0.5) * 2.0, x = vUv.x;',
							'  float n = fbm(vec2(x * 4.0 - uTime * 7.0, vUv.y * 5.0 + uSeed)), e = y + (n - 0.5) * 0.9 + x * 0.35;',
							'  float body = smoothstep(1.0, 0.25, e) * (1.0 - x) * smoothstep(0.0, 0.05, x), hot = smoothstep(0.55, 0.0, e + x * 0.9) * (1.0 - x);',
							'  gl_FragColor = vec4(uCol * body * 0.9 + vec3(1.0, 0.95, 0.9) * hot * 0.7, body * 0.35);',
							'}',
						].join('\n'),
					}),
					20,
				)
				rock.userData.tail = tail
				rock.userData.no = no++
				fxRoot.add(rock)
				fxRoot.add(tail)
				return rock
			}
		})(),
	)
	const METEOR_FLY = 460,
		METEOR_AT = [
			[-1.15, 3.1, -3.6, 0.8],
			[1.3, 4.1, -3.8, 0.85],
			[0.1, 4.6, -3.4, 1.5],
		]
	function stepMeteors(p) {
		meteors.forEach((m, i) => {
			const left = p && !p.abort ? BossCine.moteLeft(p, i) : -1,
				t = m.userData.tail
			if (!(left > 0 && left < METEOR_FLY)) {
				m.visible = t.visible = false
				return
			}
			const u = 1 - left / METEOR_FLY,
				e = u * u * 0.55 + u * 0.45,
				to = METEOR_AT[i],
				fx = to[0] * 1.6 - 1.4,
				fy = 12.5,
				fz = to[2] + 6.5,
				tu = t.material.uniforms
			m.position.set(lerp(fx, to[0], e), lerp(fy, to[1], e), lerp(fz, to[2], e))
			m.scale.setScalar(to[3])
			m.rotation.set(uTime.value * 7 + i, uTime.value * 4, i)
			tu.uA.value.set(m.position.x, m.position.y, m.position.z)
			const back = Math.max(0, e - 0.42)
			tu.uB.value.set(lerp(fx, to[0], back), lerp(fy, to[1], back), lerp(fz, to[2], back))
			tu.uW.value = to[3] * 1.5
			setCol(m.material.uniforms.uCol, i === 1 ? 0xa77dff : KIND_COL[1])
			setCol(tu.uCol, i === 1 ? 0xa77dff : KIND_COL[1])
			m.visible = t.visible = true
		})
	}

	// ── 天槌：直接取聖騎士模型手上那把錘，放大成光錘 ──
	const hammer = fxMesh(
		ringGeo,
		fxMat({
			side: THREE.FrontSide,
			depthWrite: true,
			uniforms: { uTime, uK: { value: 0 }, uCol: { value: new THREE.Color() } },
			vertexShader:
				'varying vec3 vN, vV, vP; void main() { vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
			fragmentShader: [
				'uniform float uTime, uK; uniform vec3 uCol; varying vec3 vN, vV, vP;',
				NOISE,
				'void main() {',
				'  float n = fbm(vP.xy * 7.0 + vP.z * 5.0); if (n < uK * 1.05 - 0.05) discard;',
				'  float f = pow(1.0 - max(0.0, dot(normalize(vN), normalize(vV))), 1.8), edge = uK > 0.01 ? smoothstep(0.12, 0.0, n - uK) : 0.0;',
				'  float vein = smoothstep(0.55, 0.75, fbm(vP.zy * 9.0 - uTime * 0.8));',
				'  gl_FragColor = vec4(uCol * (0.3 + 0.22 * vN.y + f * 1.25 + vein * 0.4) + vec3(1.0, 0.97, 0.85) * (0.1 + f * f * 0.7 + edge), 0.4);',
				'}',
			].join('\n'),
		}),
		21,
	)
	fxRoot.add(hammer)
	/** 只取跟著右手骨走、位在握把以外的三角形；頂點搬到手骨座標：原點在握把，+y 是錘頭 */
	function hammerFrom(i) {
		const sm = heroes[i].skinned
		if (hammer.userData.ready || !sm) return hammer.userData.ready
		const b = sm.skeleton.bones.findIndex((x) => x.name === 'HandR'),
			g = sm.geometry
		if (b < 0 || !g.index) return false
		const mat = new THREE.Matrix4().multiplyMatrices(sm.skeleton.boneInverses[b], sm.bindMatrix),
			si = g.attributes.skinIndex,
			sw = g.attributes.skinWeight,
			pos = g.attributes.position
		const held = (k) => {
			let w = 0
			for (let c = 0; c < 4; c++) if (si.getComponent(k, c) === b) w += sw.getComponent(k, c)
			return w > 0.9
		}
		const out0 = [],
			a = new THREE.Vector3(),
			tri = [0, 0, 0]
		let top = -Infinity
		for (let k = 0; k < g.index.count; k += 3) {
			for (let c = 0; c < 3; c++) tri[c] = g.index.getX(k + c)
			if (!tri.every(held)) continue
			const pts = tri.map((q) => a.fromBufferAttribute(pos, q).applyMatrix4(mat).toArray())
			if (pts.some((q) => q[1] < 0.12)) continue
			for (const q of pts) {
				out0.push(q[0], q[1], q[2])
				top = Math.max(top, q[1])
			}
		}
		if (out0.length < 300) return false
		const span = [0, 0]
		for (let k = 0; k < out0.length; k += 3) {
			span[0] = Math.max(span[0], Math.abs(out0[k]))
			span[1] = Math.max(span[1], Math.abs(out0[k + 2]))
		}
		hammer.userData.spin = span[0] > span[1] ? Math.PI / 2 : 0 // 錘面朝下砸：長軸要落在揮動的平面上
		const geo = new THREE.BufferGeometry()
		geo.setAttribute('position', new THREE.Float32BufferAttribute(out0, 3))
		geo.computeVertexNormals()
		// 打擊面：錘頭中段朝揮動方向最外側的一點，命中的光要從這裡炸開
		const headAt = top - Math.min(span[0], span[1])
		hammer.userData.face = [headAt, Math.max(span[0], span[1])]
		hammer.geometry = geo
		hammer.userData.ready = true
		hammer.userData.tall = top
		return true
	}
	const HAMMER_FLY = 420,
		HAMMER_STAY = 460,
		HAMMER_END = -0.7
	function hammerPivot(home) {
		return { x: home.x * 0.2, y: 3.9, z: -0.1 }
	}
	function hammerHit(home) {
		const o = hammerPivot(home),
			f = hammer.userData.face
		if (!f) return { x: o.x, y: CHEST.y, z: CHEST.z }
		const k = 3.9 / hammer.userData.tall,
			c = Math.cos(HAMMER_END),
			s = Math.sin(HAMMER_END)
		return { x: o.x, y: o.y + k * (f[0] * c + f[1] * s), z: o.z + k * (f[0] * s - f[1] * c) }
	}
	function stepHammer(p) {
		const left = p && !p.abort && hammerFrom(p.hero) ? BossCine.moteLeft(p, 0) : -9999
		if (!(left < HAMMER_FLY && left > -HAMMER_STAY)) {
			hammer.visible = false
			return
		}
		const u = clamp(1 - left / HAMMER_FLY, 0, 1),
			e = u * u * (0.4 + 0.6 * u),
			gone = smooth(120, HAMMER_STAY, -left),
			rise = left < 0 ? 0.25 * Math.sin(clamp(-left / 160, 0, 1) * Math.PI) : 0
		// 跟聖騎士同一個動作：從他頭上往後仰，整支往前掄下
		const o = hammerPivot(heroes[p.hero].home)
		hammer.position.set(o.x, o.y, o.z)
		hammer.rotation.set(lerp(0.9, HAMMER_END, e) + rise, hammer.userData.spin, 0)
		hammer.scale.setScalar(3.9 / hammer.userData.tall)
		hammer.material.uniforms.uK.value = gone
		setCol(hammer.material.uniforms.uCol, KIND_COL[3])
		hammer.visible = true
	}

	// ── 煙：會長大、會飄的雲團，壓在英雄腳邊與身後 ──
	const smokes = pool(18, () => {
		const m = fxMesh(
			ringGeo,
			fxMat({
				uniforms: {
					uTime,
					uSize: { value: 1 },
					uRot: { value: 0 },
					uK: { value: 0 },
					uSeed: { value: 0 },
					uCol: { value: new THREE.Color() },
				},
				vertexShader: BILL_VERT,
				fragmentShader: [
					'uniform float uTime, uK, uSeed; uniform vec3 uCol; varying vec2 vUv;',
					NOISE,
					'void main() {',
					'  vec2 p = (vUv - 0.5) * 2.0; float r = length(p);',
					'  float n = fbm(p * 1.7 + uSeed + vec2(0.0, -uTime * 0.25)), m = fbm(p * 4.2 - uSeed + uTime * 0.12);',
					'  float d = smoothstep(1.0, 0.15, r + (n - 0.5) * 0.9) * smoothstep(0.12 + uK * 0.55, 0.6 + uK * 0.35, n * 0.65 + m * 0.5);',
					'  float a = d * smoothstep(0.0, 0.08, uK) * (1.0 - smoothstep(0.55, 1.0, uK)) * 0.72;',
					'  vec3 c = uCol * (0.42 + 0.75 * m + 0.35 * p.y);',
					'  gl_FragColor = vec4(c * a, a);',
					'}',
				].join('\n'),
			}),
			19,
		)
		fxRoot.add(m)
		return m
	})
	function smoke(o) {
		if (quiet) return
		const m = take(smokes),
			d = m.userData,
			u = m.material.uniforms
		d.age = 0
		d.life = (o.life || 1100) * (0.8 + Math.random() * 0.4)
		d.size = o.size * (0.8 + Math.random() * 0.4)
		d.vx = o.vx || 0
		d.vy = o.vy === undefined ? 0.35 : o.vy
		d.vz = o.vz || 0
		m.position.set(o.x, o.y, o.z)
		u.uSeed.value = Math.random() * 40
		u.uRot.value = Math.random() * 6.28
		setCol(u.uCol, o.color)
		m.visible = true
		updateSmoke(m, 0)
	}
	function updateSmoke(m, dt) {
		const d = m.userData
		d.age += dt
		if (d.age >= d.life) {
			d.age = -1
			m.visible = false
			return
		}
		const k = d.age / d.life,
			s = (dt / 1000) * Math.exp(-k * 2.5)
		m.position.x += d.vx * s
		m.position.y += d.vy * s
		m.position.z += d.vz * s
		m.material.uniforms.uK.value = k
		m.material.uniforms.uSize.value = d.size * (0.45 + 0.75 * (1 - Math.pow(1 - k, 3)))
	}

	// ── 冰霜：結晶紋從落點長出去，停一下再化掉 ──
	const frosts = pool(3, () => {
		const m = fxMesh(
			ringGeo,
			fxMat({
				uniforms: {
					uTime,
					uK: { value: 0 },
					uSeed: { value: 0 },
					uCol: { value: new THREE.Color() },
				},
				vertexShader: UV_VERT,
				fragmentShader: [
					'uniform float uTime, uK, uSeed; uniform vec3 uCol; varying vec2 vUv;',
					NOISE,
					'vec2 h2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }',
					'vec2 cell(vec2 p) { vec2 g = floor(p), f = fract(p); float a = 8.0, b = 8.0;',
					'  for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)); float d = length(o + h2(g + o) - f); if (d < a) { b = a; a = d; } else if (d < b) b = d; }',
					'  return vec2(a, b - a); }',
					'void main() {',
					'  vec2 p = (vUv - 0.5) * 2.0; float r = length(p), a = atan(p.y, p.x);',
					'  float spike = 0.72 + 0.28 * fbm(vec2(cos(a), sin(a)) * 4.0 + uSeed), grow = 1.0 - pow(1.0 - clamp(uK * 3.2, 0.0, 1.0), 3.0);',
					'  vec2 c1 = cell(p * vec2(5.0, 5.0) + uSeed), c2 = cell(p * 12.0 - uSeed);',
					'  float line = smoothstep(0.09, 0.0, c1.y) + 0.5 * smoothstep(0.12, 0.0, c2.y), rim = exp(-pow((r - spike * grow) * 14.0, 2.0));',
					'  float in0 = smoothstep(spike * grow, spike * grow - 0.12, r) * smoothstep(1.0, 0.9, r), fade = 1.0 - smoothstep(0.6, 1.0, uK + (c1.x - 0.4) * 0.3);',
					'  float glint = pow(max(0.0, sin(c1.x * 9.0 + uTime * 3.0 + uSeed)), 12.0) * 0.4;',
					'  vec3 c = uCol * (line * 0.65 + 0.16 + glint) + vec3(1.0) * (line * line * 0.12 + rim * 0.4);',
					'  gl_FragColor = vec4(c * in0 * fade + uCol * rim * fade * 0.6 * step(r, 1.0), in0 * fade * 0.38);',
					'}',
				].join('\n'),
			}),
			17,
		)
		fxRoot.add(m)
		return m
	})
	function frost(o) {
		if (quiet) return
		const m = take(frosts)
		m.userData.age = 0
		m.userData.life = o.life || 1300
		m.position.set(o.x, o.y, o.z)
		m.rotation.set(-Math.PI / 2, 0, 0)
		m.scale.setScalar(o.size)
		setCol(m.material.uniforms.uCol, 0x9fe4ff)
		m.material.uniforms.uSeed.value = Math.random() * 20
		m.visible = true
		updateStar(m, 0)
	}

	// ── 信號彈：升空那一段；炸開由第二拍觸發 ──
	const FLARE_TOP = { y: 5.6, z: 1.6 }
	function stepFlare(m, p, dv) {
		const d = m.userData,
			b = BossCine.beatsOf(p)[1],
			q = p.impactT === null ? -1 : p.t - p.impactT
		if (p.abort || q < 20 || q > b || !d.from || hidden(p)) {
			m.visible = false
			return
		}
		const e = 1 - Math.pow(1 - q / b, 2),
			h = heroes[p.hero].home,
			u = m.material.uniforms
		m.position.set(
			lerp(d.from.x, h.x * 0.9, e),
			lerp(d.from.y, FLARE_TOP.y, e),
			lerp(d.from.z, FLARE_TOP.z, e),
		)
		u.uLit.value = 1
		u.uSize.value = 0.42
		setCol(u.uCol, 0xffd27a)
		m.visible = true
		if (dv > 0)
			sparks({
				x: m.position.x,
				y: m.position.y - 0.1,
				z: m.position.z,
				count: 4,
				speed: 0.6,
				dy: -1.6,
				color: 0xffb85a,
				life: 0.7,
				size: 0.022,
				spread: 0.08,
			})
	}

	/** 各角色專屬招式中，要跟著進度走的東西 */
	function stepActs(perfs, dv) {
		const find = (kind, card) =>
			perfs.find((p) => p.card === card && BossCine.kindOf(p) === kind) || null
		stepMeteors(find(1, 'smash'))
		stepHammer(find(3, 'smash'))
		for (const [n, kind] of [
			[0, 1],
			[1, 2],
			[2, 3],
		]) {
			const p = find(kind, 'power')
			if (p) stepGlow(glows[n], p, dv)
			else {
				glows[n].visible = false
				glows[n].userData.lit = 0
				glows[n].userData.stage = 0
			}
		}
		const fl = find(2, 'rally')
		if (fl) stepFlare(glows[3], fl, dv)
		else {
			glows[3].visible = false
			glows[3].userData.from = null
		}
		for (const m of smokes) if (m.visible) updateSmoke(m, dv)
		for (const m of frosts) if (m.visible) updateStar(m, dv)
	}

	const heroReact = heroes.map(() => null)
	const v3a = new THREE.Vector3(),
		v3b = new THREE.Vector3()
	const CHEST = { x: 0, y: 3.6, z: -3.9 }
	const CARD_COL = {
		steady: 0x54e0a0,
		power: 0xff6a3c,
		smash: 0xffc23d,
		guard: 0x5ab4ff,
		rally: 0xff9a2e,
		topple: 0xffa050,
		rescue: 0x7df0c0,
	}

	/** 光束起點：直接取杖頭、弓握把的骨頭位置（舞台座標） */
	function muzzle(i, to, at) {
		const tip = at || BossCine.moveOf(kindAt(i), 'tip'),
			sk = tip && heroes[i].skinned && heroes[i].skinned.skeleton
		const bone = sk && sk.bones.find((b) => b.name === tip[0])
		if (!bone) return false
		bone.updateWorldMatrix(true, false)
		to.set(0, tip[1], 0).applyMatrix4(bone.matrixWorld)
		stageRig.worldToLocal(to)
		return true
	}
	// 命中當下骨架還停在前一幀；遠程要等動作貼到接觸格，下一幀才開火
	const late = []
	/** 普攻每一下：形狀、顏色依角色，完美只加強度，不換色 */
	function basicFx(p, i) {
		const kind = BossCine.kindOf(p),
			home = heroes[p.hero].home,
			g = (p.grades && p.grades[i]) || p.grade || 'good',
			perfect = g === 'perfect',
			miss = g === 'miss'
		const col = KIND_COL[kind],
			pow = miss ? 0.6 : perfect ? 1.25 : 1,
			x = home.x * 0.45,
			last = i === BossCine.beatsOf(p).length - 1
		if (kind === 0) {
			// 鋼白彎月，刀緣帶餘燼：右上劈左下 → 反手 → 直刺
			if (i < 2)
				slash({
					x,
					y: 2.5,
					z: -3.55,
					size: 1.75 * pow,
					rz: i ? -0.8 : 0.7,
					ry: 0.2,
					flip: !!i,
					color: 0x9fc4ff,
					hot: 0xffffff,
					body: 0.5,
					age: 40,
					life: 340,
					sweep: 110,
				})
			else {
				v3a.set(x, 1.75, -2.9)
				v3b.set(x * 0.6, 3.0, -4.7)
				beam(v3a, v3b, 0xcfe2ff, true)
				ring({ x, y: 2.7, z: -4.0, size: 2.0 * pow, color: col, life: 420 })
			}
			sparks({
				x,
				y: 2.6,
				z: -3.7,
				count: miss ? 10 : perfect ? 60 : 30,
				speed: 6.5 * pow,
				color: col,
				life: 0.55,
				dz: 1.6,
				dx: i === 1 ? -2 : 2,
			})
		} else if (kind === 1) {
			const at = STAR_AT[i]
			ring({
				x: at[0],
				y: at[1],
				z: at[2],
				size: (last ? 2.6 : 1.5) * pow,
				color: i === 1 ? 0xa77dff : col,
				life: 560,
			})
			star({ x: at[0], y: at[1], z: at[2] + 0.1, size: 1.1 * pow, color: col, life: 260 })
			sparks({
				x: at[0],
				y: at[1],
				z: at[2] + 0.1,
				count: miss ? 8 : perfect ? 46 : 26,
				speed: 3.2,
				dy: 2.2,
				color: col,
				life: 0.9,
				spread: 0.5,
			})
		} else if (kind === 2) {
			const at = STAR_AT[i]
			if (!muzzle(p.hero, v3a)) v3a.set(home.x, 1.8, home.z - 0.7)
			v3a.y += (i - 1) * 0.07
			v3b.set(at[0], at[1], at[2] - 0.2)
			beam(v3a, v3b, col, true)
			star({
				x: at[0],
				y: at[1],
				z: at[2] + 0.1,
				size: 0.85 * pow,
				color: 0xdcffc4,
				life: 200,
				rot: 0.785,
			})
			if (last) ring({ x: 0, y: 3.5, z: -3.9, size: 1.6 * pow, color: col, life: 360 })
			sparks({
				x: at[0],
				y: at[1],
				z: at[2] + 0.2,
				count: miss ? 6 : perfect ? 32 : 18,
				speed: 7,
				color: col,
				life: 0.35,
				size: 0.02,
				dz: 3,
			})
		} else if (i === 0) {
			// 錘：貼地橫掃的金色寬弧
			slash({
				x,
				y: 2.0,
				z: -3.5,
				size: 1.9 * pow,
				rz: 0.16,
				color: col,
				hot: 0xfff2c8,
				body: 0.3,
				age: 40,
				life: 400,
				sweep: 150,
			})
			sparks({
				x,
				y: 2.2,
				z: -3.7,
				count: miss ? 10 : 40,
				speed: 6,
				color: col,
				life: 0.6,
				dx: 3,
				dz: 1.4,
			})
		} else {
			// 盾：正面撞出直立衝擊環，腳下震起一圈
			// 環與閃光都在盾前（霸王身上），不蓋住聖騎士自己
			ring({ x: x * 0.6, y: 2.7, z: -4.3, size: 2.3 * pow, color: col, life: 440, age: 90 })
			ring({ x: x * 0.8, y: 0.44, z: -3.6, size: 3.0 * pow, color: col, life: 620, ground: true })
			star({ x: x * 0.6, y: 2.6, z: -4.2, size: 1.1 * pow, color: col, life: 260 })
			sparks({
				x: x * 0.7,
				y: 0.7,
				z: -3.9,
				count: miss ? 14 : perfect ? 80 : 44,
				speed: 5,
				dy: 3.4,
				color: col,
				life: 0.8,
				spread: 1.4,
			})
		}
		reel = Math.max(reel, miss ? 0.1 : (last ? 0.5 : 0.28) * pow)
		if (p.cam) {
			if (kind === 3) thud = Math.max(thud, miss ? 0.4 : i ? 1.6 : 0.9)
			else shake = Math.max(shake, (kind === 0 ? 0.45 : 0.22) * pow)
		}
	}
	/** 騎士四招：鋼白刀光加餘燼，弧面順著劍走過的平面（直劈立著、橫掃躺平）。完美只加強度 */
	function knightFx(p, i) {
		const home = heroes[p.hero].home,
			hp = BossCine.heroPose(p, home).pos,
			g = (p.grades && p.grades[i]) || p.grade || 'good',
			perfect = g === 'perfect',
			miss = g === 'miss'
		const pow = miss ? 0.6 : perfect ? 1.25 : 1,
			col = KIND_COL[0],
			steel = 0x9fc4ff,
			x = home.x * 0.45
		if (p.card === 'power') {
			// 一道直劈貫穿霸王，裂痕沿地面往前竄
			slash({
				x: hp.x,
				y: 2.0,
				z: -3.0,
				size: 1.7 * pow,
				rz: -1.57,
				ry: 1.4,
				color: steel,
				hot: 0xeaf2ff,
				body: 0.35,
				age: 40,
				life: 460,
				sweep: 90,
				grow: 0.1,
			})
			if (!miss) {
				v3a.set(x, 0.55, -3.2)
				v3b.set(x * 0.3, 0.55, -8.5)
				beam(v3a, v3b, col, false)
				v3a.set(x * 0.7, 0.6, -4.2)
				v3b.set(x * 0.7, 7.4, -4.8)
				beam(v3a, v3b, 0xcfe2ff, true)
			}
			ring({ x, y: 0.44, z: -3.3, size: 3.2 * pow, color: col, life: 640, ground: true })
			sparks({
				x,
				y: 0.7,
				z: -3.6,
				count: miss ? 14 : perfect ? 120 : 70,
				speed: 6 * pow,
				dy: 4.5,
				color: col,
				life: 0.8,
				dz: -3,
				spread: 0.7,
			})
			reel = Math.max(reel, 0.62 * pow)
			if (p.cam) {
				shake = Math.max(shake, 1.25 * pow)
				if (perfect) flash = 0.08
			}
		} else if (p.card === 'smash' && i === 0) {
			// 貼地橫掃
			slash({
				x: hp.x,
				y: 1.45,
				z: -2.8,
				size: 1.6 * pow,
				rx: -1.4,
				flip: true,
				color: steel,
				hot: 0xeaf2ff,
				body: 0.3,
				age: 40,
				life: 360,
				sweep: 110,
			})
			sparks({
				x,
				y: 1.4,
				z: -3.7,
				count: miss ? 8 : 34,
				speed: 6,
				color: col,
				life: 0.5,
				dx: 4,
				dz: 1.2,
			})
			reel = Math.max(reel, 0.22 * pow)
			if (p.cam) shake = Math.max(shake, 0.4 * pow)
		} else if (p.card === 'smash') {
			// 過頂重砸：地面震開兩圈，碎石往上噴
			slash({
				x: hp.x,
				y: 1.8,
				z: -3.0,
				size: 1.6 * pow,
				rz: -1.57,
				ry: 1.4,
				color: col,
				hot: 0xfff0dc,
				body: 0.3,
				age: 45,
				life: 340,
				sweep: 80,
			})
			ring({ x, y: 0.44, z: -3.5, size: 4.6 * pow, color: col, life: 800, ground: true })
			ring({
				x,
				y: 0.46,
				z: -3.5,
				size: 2.4 * pow,
				color: 0xfff0dc,
				life: 480,
				ground: true,
				age: 80,
			})
			sparks({
				x,
				y: 0.6,
				z: -3.7,
				count: miss ? 16 : perfect ? 120 : 76,
				speed: 4.6,
				dy: 5.5,
				color: 0xffb27a,
				life: 0.95,
				spread: 1.8,
			})
			reel = Math.max(reel, 0.7 * pow)
			if (p.cam) thud = Math.max(thud, 2.4 * pow)
		} else if (p.card === 'guard') {
			// 劍尖釘進地面：只有自己腳下震一圈
			star({ x: hp.x, y: 0.6, z: hp.z - 0.5, size: 1.1, color: 0xdfeaff, life: 220 })
			ring({
				x: hp.x,
				y: 0.44,
				z: hp.z - 0.4,
				size: 2.4 * pow,
				color: 0x7fb2ff,
				life: 620,
				ground: true,
			})
			sparks({
				x: hp.x,
				y: 0.5,
				z: hp.z - 0.5,
				count: miss ? 10 : 44,
				speed: 3.6,
				dy: 2.6,
				color: col,
				life: 0.6,
				spread: 0.4,
			})
			reel = Math.max(reel, 0.1)
			if (p.cam) thud = Math.max(thud, 1.3 * pow)
		} else {
			// 吼聲：從身後一圈圈往外推，不蓋住騎士，餘燼往上捲
			for (const n of [0, 1, 2])
				ring({
					x: hp.x,
					y: 1.9,
					z: hp.z + 0.9 + n * 0.3,
					size: (1.5 + n * 1.0) * pow,
					color: n === 1 ? 0xffd0a0 : col,
					life: 460 + n * 120,
					age: n ? n * 80 : undefined,
				})
			sparks({
				x: hp.x,
				y: 0.6,
				z: hp.z,
				count: miss ? 14 : 70,
				speed: 2.4,
				dy: 5,
				color: col,
				life: 1.1,
				spread: 1.2,
			})
			reel = Math.max(reel, 0.28 * pow)
			if (p.cam) shake = Math.max(shake, 0.8 * pow)
		}
	}
	/** 三人共用的讀數：評價、強弱、站位 */
	function actInfo(p, i) {
		const g = (p.grades && p.grades[i]) || p.grade || 'good',
			home = heroes[p.hero].home,
			kind = BossCine.kindOf(p)
		return {
			home,
			hp: BossCine.heroPose(p, home).pos,
			perfect: g === 'perfect',
			miss: g === 'miss',
			pow: g === 'miss' ? 0.6 : g === 'perfect' ? 1.25 : 1,
			col: KIND_COL[kind],
			x: home.x * 0.45,
			last: i === BossCine.beatsOf(p).length - 1,
		}
	}
	function kick(p, r, s, t) {
		reel = Math.max(reel, r)
		if (p.cam) {
			if (s) shake = Math.max(shake, s)
			if (t) thud = Math.max(thud, t)
		}
	}
	/** 法師：藍紫星光，結晶與隕石 */
	function mageFx(p, i) {
		const { hp, perfect, miss, pow, col, last } = actInfo(p, i),
			violet = 0xa77dff
		if (p.card === 'power') {
			// 一道細而亮的主光，外面繞一層紫光，貫穿到霸王身後
			if (!muzzle(p.hero, v3a, BossCine.moveOf(1, 'power').tip)) v3a.set(hp.x, 1.9, hp.z - 0.7)
			star({ x: v3a.x, y: v3a.y, z: v3a.z - 0.1, size: 1.0 * pow, color: col, life: 240 })
			v3b.set(0.1, 4.0, -8.5)
			beam(v3a, v3b, col, false)
			if (!miss) beam(v3a, v3b, 0xe8f6ff, true)
			for (const n of [0, 1, 2]) {
				const k = 0.3 + n * 0.22
				ring({
					x: lerp(v3a.x, 0.1, k),
					y: lerp(v3a.y, 4, k),
					z: lerp(v3a.z, -8.5, k),
					size: (0.55 + n * 0.25) * pow,
					color: violet,
					life: 420 + n * 90,
					age: 60,
				})
			}
			star({ x: 0.05, y: 3.6, z: -3.7, size: 2.0 * pow, color: col, life: 320 })
			ring({ x: 0.05, y: 3.6, z: -3.8, size: 2.7 * pow, color: col, life: 600 })
			sparks({
				x: 0.05,
				y: 3.6,
				z: -3.7,
				count: miss ? 14 : perfect ? 110 : 64,
				speed: 7 * pow,
				color: col,
				life: 0.8,
				dz: 2,
			})
			kick(p, 0.62 * pow, 1.0 * pow)
			if (p.cam && perfect) flash = 0.08
		} else if (p.card === 'smash') {
			const at = METEOR_AT[i],
				c = i === 1 ? violet : col,
				s = last ? 1.6 : 1
			star({ x: at[0], y: at[1], z: at[2] + 0.4, size: 1.3 * s * pow, color: c, life: 280 })
			ring({ x: at[0], y: at[1], z: at[2] + 0.2, size: 1.7 * s * pow, color: c, life: 480 })
			if (last) {
				ring({ x: 0, y: 0.44, z: -3.4, size: 4.8 * pow, color: col, life: 820, ground: true })
				ring({
					x: 0,
					y: 0.46,
					z: -3.4,
					size: 2.6 * pow,
					color: violet,
					life: 560,
					ground: true,
					age: 80,
				})
			}
			sparks({
				x: at[0],
				y: at[1],
				z: at[2] + 0.3,
				count: miss ? 10 : (perfect ? 56 : 34) * s,
				speed: 5 * s,
				dy: 2.6,
				color: c,
				life: 0.8,
				spread: 0.6,
				dz: 1.5,
			})
			sparks({
				x: at[0],
				y: at[1],
				z: at[2] + 0.2,
				count: miss ? 4 : 18 * s,
				speed: 3.4,
				dy: 3,
				color: 0x6f6480,
				life: 1.0,
				spread: 0.7,
				size: 0.05,
			})
			kick(p, (last ? 0.7 : 0.3) * pow, last ? 0 : 0.35 * pow, last ? 2.2 * pow : 0)
		} else if (p.card === 'guard') {
			const s = miss ? 0.6 : 1
			frost({ x: hp.x, y: 0.42, z: hp.z - 0.5, size: 3.4 * s, life: 1500 })
			star({ x: hp.x + 0.2, y: 0.6, z: hp.z - 0.4, size: 1.0 * pow, color: 0xd6f2ff, life: 220 })
			for (let n = 0; n < (miss ? 3 : 7); n++) {
				const a = -0.9 + n * 0.3
				smoke({
					x: hp.x + Math.sin(a) * 0.7,
					y: 0.6,
					z: hp.z - 0.7 - Math.cos(a) * 0.5,
					size: 0.8,
					vx: Math.sin(a) * 2.2,
					vy: 0.2,
					vz: -Math.cos(a) * 3.2,
					color: 0x9fcfe6,
					life: 1000,
				})
			}
			sparks({
				x: hp.x,
				y: 0.55,
				z: hp.z - 0.5,
				count: miss ? 10 : 54,
				speed: 3,
				dy: 2.4,
				color: 0xbfeaff,
				life: 0.9,
				spread: 0.6,
				size: 0.022,
			})
			kick(p, 0.1, 0, 1.0 * pow)
		} else if (i === 0) {
			// 低：掌心按地，光從腳邊的地面亮起
			ring({ x: hp.x, y: 0.44, z: hp.z, size: 1.9 * pow, color: violet, life: 760, ground: true })
			ring({ x: hp.x, y: 0.46, z: hp.z, size: 1.1, color: col, life: 520, ground: true, age: 60 })
			sparks({
				x: hp.x,
				y: 0.5,
				z: hp.z,
				count: miss ? 10 : 36,
				speed: 0.9,
				dy: 2.2,
				color: violet,
				life: 1.0,
				spread: 1.4,
			})
			kick(p, 0.05, 0.15)
		} else {
			// 高：光柱從地面升起，立環放在身後
			v3a.set(hp.x, 0.4, hp.z + 0.9)
			v3b.set(hp.x, 7.5, hp.z + 1.2)
			beam(v3a, v3b, col, false)
			for (const n of [0, 1])
				ring({
					x: hp.x,
					y: 1.8 + n * 0.7,
					z: hp.z + 0.9 + n * 0.2,
					size: (1.3 + n * 0.8) * pow,
					color: n ? violet : col,
					life: 640 + n * 160,
					age: 40,
				})
			ring({ x: hp.x, y: 0.44, z: hp.z, size: 3.6 * pow, color: col, life: 860, ground: true })
			sparks({
				x: hp.x,
				y: 0.7,
				z: hp.z + 0.3,
				count: miss ? 14 : 80,
				speed: 1.6,
				dy: 4.6,
				color: 0xbfe6ff,
				life: 1.3,
				spread: 1.4,
			})
			kick(p, 0.2 * pow, 0.4 * pow)
		}
	}
	/** 弓手：葉綠箭光、灰綠煙、琥珀色信號彈 */
	function archerFx(p, i) {
		const { home, hp, perfect, miss, pow, col, last } = actInfo(p, i)
		if (!muzzle(p.hero, v3a)) v3a.set(home.x, 1.8, home.z - 0.7)
		if (p.card === 'power') {
			// 一箭貫穿：箭身亮白、風壓環沿路張開、霸王身後噴出去
			v3b.set(0, 3.9, -9)
			beam(v3a, v3b, col, false)
			if (!miss) beam(v3a, v3b, 0xf4ffe6, true)
			star({
				x: v3a.x,
				y: v3a.y,
				z: v3a.z - 0.2,
				size: 0.9 * pow,
				color: 0xdcffc4,
				life: 180,
				rot: 0.785,
			})
			for (const n of [0, 1, 2]) {
				const k = 0.12 + n * 0.13
				ring({
					x: lerp(v3a.x, 0, k),
					y: lerp(v3a.y, 3.9, k),
					z: lerp(v3a.z, -9, k),
					size: (0.6 + n * 0.35) * pow,
					color: 0xdcffc4,
					life: 360 + n * 80,
					age: 40,
				})
			}
			star({ x: 0, y: 3.4, z: -3.7, size: 1.9 * pow, color: col, life: 260, rot: 0.785 })
			ring({ x: 0, y: 3.4, z: -3.8, size: 2.4 * pow, color: col, life: 520 })
			sparks({
				x: 0,
				y: 3.4,
				z: -3.8,
				count: miss ? 12 : perfect ? 100 : 60,
				speed: 6 * pow,
				color: col,
				life: 0.6,
				dz: -6,
				size: 0.024,
			})
			sparks({
				x: hp.x,
				y: 0.5,
				z: hp.z,
				count: 24,
				speed: 3,
				dy: 1,
				dz: 2,
				color: 0xb9a48c,
				life: 0.6,
				spread: 0.7,
			})
			kick(p, 0.6 * pow, 0.95 * pow)
			if (p.cam && perfect) flash = 0.07
		} else if (p.card === 'smash') {
			const at = [
				[-0.7, 4.3, -3.9],
				[0.7, 3.6, -3.9],
				[0, 2.8, -3.7],
			][i]
			v3b.set(at[0], at[1], at[2] - 0.3)
			beam(v3a, v3b, col, true)
			if (last && !miss) {
				v3a.x += 0.08
				beam(v3a, v3b, 0xf4ffe6, true)
			}
			star({
				x: at[0],
				y: at[1],
				z: at[2] + 0.2,
				size: (last ? 1.6 : 0.95) * pow,
				color: 0xdcffc4,
				life: 220,
				rot: 0.785,
			})
			ring({ x: at[0], y: at[1], z: at[2], size: (last ? 2.4 : 1.3) * pow, color: col, life: 420 })
			sparks({
				x: at[0],
				y: at[1],
				z: at[2] + 0.2,
				count: miss ? 8 : last ? 64 : 28,
				speed: 6.5,
				color: col,
				life: 0.5,
				size: 0.024,
				dz: 2.5,
			})
			if (last) {
				ring({ x: hp.x, y: 0.44, z: hp.z, size: 1.8, color: 0xb9a48c, life: 520, ground: true })
				sparks({
					x: hp.x,
					y: 0.5,
					z: hp.z,
					count: 26,
					speed: 2.8,
					dy: 1.4,
					color: 0xb9a48c,
					life: 0.6,
					spread: 0.6,
				})
			}
			kick(p, (last ? 0.55 : 0.26) * pow, (last ? 0.7 : 0.25) * pow)
		} else if (p.card === 'guard') {
			const gx = hp.x,
				gz = hp.z - 1.25
			v3b.set(gx, 0.45, gz)
			beam(v3a, v3b, 0xdcffc4, true)
			ring({ x: gx, y: 0.44, z: gz, size: 1.8 * pow, color: col, life: 460, ground: true })
			// 前面只留貼地的薄煙，厚的往兩側與身後捲，人還看得到
			const N = miss ? 5 : 12
			for (let n = 0; n < N; n++) {
				const a = (n / N) * Math.PI * 2,
					back = Math.cos(a) > -0.2
				smoke({
					x: gx + Math.sin(a) * 0.5,
					y: back ? 0.9 : 0.45,
					z: gz + Math.cos(a) * 0.5 + (back ? 0.6 : 0),
					size: back ? 1.25 : 0.7,
					vx: Math.sin(a) * 3.4,
					vy: back ? 0.8 : 0.1,
					vz: Math.cos(a) * 3.4,
					color: 0x8f9c86,
					life: 1400,
				})
			}
			sparks({
				x: gx,
				y: 0.5,
				z: gz,
				count: 30,
				speed: 3.4,
				dy: 2,
				color: 0xb9a48c,
				life: 0.5,
				spread: 0.4,
			})
			kick(p, 0.08, 0, 0.8 * pow)
		} else if (i === 0) {
			glows[3].userData.from = { x: v3a.x, y: v3a.y + 0.4, z: v3a.z }
			star({
				x: v3a.x,
				y: v3a.y + 0.3,
				z: v3a.z,
				size: 0.8,
				color: 0xffd27a,
				life: 180,
				rot: 0.785,
			})
			sparks({
				x: v3a.x,
				y: v3a.y + 0.2,
				z: v3a.z,
				count: 18,
				speed: 2,
				dy: 3,
				color: 0xffb85a,
				life: 0.4,
			})
			kick(p, 0.05, 0.2)
		} else {
			const x = home.x * 0.9,
				y = FLARE_TOP.y,
				z = FLARE_TOP.z
			star({ x, y, z, size: 2.4 * pow, color: 0xffd27a, life: 420 })
			star({ x, y, z, size: 1.5 * pow, color: col, life: 520, rot: 0.785 })
			ring({ x, y, z, size: 2.6 * pow, color: 0xffc46a, life: 760 })
			sparks({
				x,
				y,
				z,
				count: miss ? 30 : 150,
				speed: 4.4,
				dy: 0.4,
				color: 0xffc46a,
				life: 1.5,
				size: 0.034,
			})
			sparks({
				x,
				y,
				z,
				count: miss ? 10 : 60,
				speed: 2.6,
				dy: -0.6,
				color: col,
				life: 1.7,
				size: 0.028,
			})
			kick(p, 0.2 * pow, 0.5 * pow)
		}
	}
	/** 聖騎士：聖金光柱、巨錘、盾牆 */
	function paladinFx(p, i) {
		const { hp, perfect, miss, pow, col, x, last } = actInfo(p, i),
			white = 0xfff2c8
		if (p.card === 'power') {
			// 錘落地的同時，光柱從天上貫下來
			v3a.set(x * 0.6, 11, -4.4)
			v3b.set(x * 0.6, 0.4, -3.9)
			beam(v3a, v3b, col, false)
			if (!miss) beam(v3a, v3b, white, true)
			slash({
				x: hp.x,
				y: 1.8,
				z: -3.0,
				size: 1.55 * pow,
				rz: -1.57,
				ry: 1.4,
				color: col,
				hot: white,
				body: 0.3,
				age: 45,
				life: 360,
				sweep: 90,
			})
			ring({ x, y: 0.44, z: -3.4, size: 4.0 * pow, color: col, life: 780, ground: true })
			star({ x: x * 0.6, y: 2.4, z: -3.7, size: 1.9 * pow, color: col, life: 300 })
			sparks({
				x,
				y: 0.7,
				z: -3.6,
				count: miss ? 14 : perfect ? 120 : 72,
				speed: 5 * pow,
				dy: 5,
				color: col,
				life: 1.0,
				spread: 1.2,
			})
			kick(p, 0.66 * pow, 0, 2.2 * pow)
			if (p.cam && perfect) flash = 0.08
		} else if (p.card === 'smash') {
			const at = hammerHit(heroes[p.hero].home)
			star({ x: at.x, y: at.y, z: at.z + 0.2, size: 2.6 * pow, color: col, life: 340 })
			ring({ x: at.x, y: at.y, z: at.z, size: 3.2 * pow, color: white, life: 520 })
			ring({ x: 0, y: 0.44, z: -3.4, size: 5.4 * pow, color: col, life: 900, ground: true })
			ring({
				x: 0,
				y: 0.46,
				z: -3.4,
				size: 3.0 * pow,
				color: white,
				life: 560,
				ground: true,
				age: 90,
			})
			sparks({
				x: at.x,
				y: at.y,
				z: at.z + 0.1,
				count: miss ? 20 : perfect ? 140 : 96,
				speed: 7 * pow,
				dy: 2,
				color: col,
				life: 0.9,
				spread: 1.0,
				dz: 2,
			})
			sparks({
				x: 0,
				y: 0.6,
				z: -3.4,
				count: miss ? 8 : 50,
				speed: 4,
				dy: 5,
				color: 0xffdf9a,
				life: 1.0,
				spread: 2.4,
			})
			kick(p, 0.85 * pow, 0, 3.0 * pow)
			if (p.cam && perfect) flash = 0.1
		} else if (p.card === 'guard') {
			star({ x: hp.x, y: 0.7, z: hp.z - 0.6, size: 1.2 * pow, color: white, life: 240 })
			ring({
				x: hp.x,
				y: 0.44,
				z: hp.z - 0.5,
				size: 3.0 * pow,
				color: col,
				life: 700,
				ground: true,
			})
			for (const n of [-1, 0, 1]) {
				v3a.set(hp.x + n * 0.75, 0.4, hp.z - 0.75 + Math.abs(n) * 0.25)
				v3b.set(hp.x + n * 0.75, n ? 2.1 : 2.7, hp.z - 0.75 + Math.abs(n) * 0.25)
				beam(v3a, v3b, col, true)
			}
			sparks({
				x: hp.x,
				y: 0.5,
				z: hp.z - 0.6,
				count: miss ? 10 : 60,
				speed: 3.4,
				dy: 3.2,
				color: col,
				life: 0.8,
				spread: 0.8,
			})
			kick(p, 0.12, 0, 1.6 * pow)
		} else {
			// 錘敲盾：盾面濺光，一下比一下大；最後一下從腳下升起光
			const s = 0.8 + i * 0.35
			star({
				x: hp.x + 0.12,
				y: 1.45,
				z: hp.z - 0.62,
				size: 0.75 * s * pow,
				color: white,
				life: 180,
			})
			ring({
				x: hp.x,
				y: 0.44,
				z: hp.z,
				size: 1.5 * s * pow,
				color: col,
				life: 520 + i * 90,
				ground: true,
			})
			sparks({
				x: hp.x + 0.12,
				y: 1.45,
				z: hp.z - 0.62,
				count: miss ? 6 : 16 + i * 12,
				speed: 3.6,
				color: col,
				life: 0.45,
				size: 0.022,
			})
			if (last) {
				for (const n of [0, 1])
					ring({
						x: hp.x,
						y: 1.9,
						z: hp.z + 0.9 + n * 0.3,
						size: (1.6 + n) * pow,
						color: n ? white : col,
						life: 620 + n * 160,
						age: 40,
					})
				sparks({
					x: hp.x,
					y: 0.6,
					z: hp.z + 0.2,
					count: miss ? 14 : 70,
					speed: 1.8,
					dy: 4.6,
					color: 0xffdf9a,
					life: 1.2,
					spread: 1.3,
				})
			}
			kick(p, 0.08 + 0.08 * i, 0, 0.5 + i * 0.4)
		}
	}
	const CONFIRM_COL = [
		{ shard: 0xa9caff, guard: 0x8db8ff, heal: 0xffb060 },
		{ shard: 0xb9a0ff, guard: 0x9fe4ff, heal: 0xa8dcff },
		{ shard: 0xc8f59a, guard: 0xa9b89a, heal: 0xb6f08a },
		{ shard: 0xffd873, guard: 0xffd468, heal: 0xffdf9a },
	]
	/** 伺服器確認成功才有的效果：碎盾、全隊減傷、全隊回血。各角色自己的顏色與質感 */
	function confirmFx(p) {
		const a = p.act,
			kind = BossCine.kindOf(p),
			C = CONFIRM_COL[kind]
		if (
			p.confirmed ||
			p.card === 'steady' ||
			!C ||
			!a ||
			p.impactT === null ||
			p.abort ||
			p.t - p.impactT < BossCine.lastBeat(p) + 60
		)
			return
		p.confirmed = true
		if (a.shieldBroken) {
			star({ x: 0, y: CHEST.y, z: CHEST.z + 0.3, size: 2.0, color: C.shard, life: 260 })
			ring({ x: 0, y: CHEST.y - 0.4, z: CHEST.z, size: 3.4, color: C.shard, life: 560 })
			sparks({
				x: 0,
				y: CHEST.y - 0.4,
				z: CHEST.z + 0.2,
				count: 130,
				speed: 8,
				dy: 1.5,
				color: C.shard,
				life: 1.0,
				spread: 1.6,
				size: 0.034,
			})
		}
		if (!a.guarded && !a.rallied) return
		// 冰霜緩刀：寒氣爬到霸王腳下，格擋變寬是因為刀真的慢了
		if (a.guarded && kind === 1) {
			frost({ x: 0, y: 0.45, z: -3.4, size: 3.2, life: 1300 })
			sparks({
				x: 0,
				y: 3.4,
				z: -3.6,
				count: 50,
				speed: 1.4,
				dy: -0.8,
				color: 0xd6f2ff,
				life: 1.2,
				spread: 1.8,
				size: 0.022,
			})
		}
		for (const v of heroes) {
			if (!v.group.visible || v.downed) continue
			const x = v.group.position.x,
				z = v.group.position.z
			if (a.guarded) {
				ring({ x, y: 0.44, z, size: 1.9, color: C.guard, life: 900, ground: true })
				ring({ x, y: 1.5, z: z + 0.6, size: 1.3, color: C.guard, life: 760, age: 70 }) // 立環放在身後，不蓋住臉
				sparks({
					x,
					y: 0.6,
					z: z - 0.4,
					count: 20,
					speed: 1.2,
					dy: 2.4,
					color: C.guard,
					life: 0.9,
					spread: 0.8,
				})
			} else {
				ring({ x, y: 0.44, z, size: 2.0, color: KIND_COL[kind], life: 800, ground: true })
				sparks({
					x,
					y: 0.5,
					z,
					count: 34,
					speed: 0.9,
					dy: 4.2,
					color: C.heal,
					life: 1.2,
					spread: 0.8,
				})
			}
		}
	}
	const ACT_FX = [knightFx, mageFx, archerFx, paladinFx],
		OWN_CARDS = { power: 1, smash: 1, guard: 1, rally: 1 }
	// 特寫中看不到的隊友也在出招：打在霸王身上的光照常，從他們身上發出來的收掉，不然畫面裡會有憑空的光球與光束
	let quiet = false
	function hidden(p) {
		return !p.cam && !!out.shot && !out.party
	}
	function ownFx(p) {
		return OWN_CARDS[p.card] && ACT_FX[BossCine.kindOf(p)]
	}
	function onBeat(p, i) {
		const fx = ownFx(p)
		quiet = hidden(p)
		if (fx) fx(p, i)
		else basicFx(p, i)
		quiet = false
	}
	/** 每一拍判定的回饋，落在霸王身上，不蓋住英雄 */
	function onTick(grade) {
		if (grade !== 'perfect') return
		const h = env.mySeat(),
			kind = kindAt(h)
		star({
			x: heroes[h].home.x * 0.45,
			y: 3.0,
			z: -3.6,
			size: 1.0,
			color: KIND_COL[kind],
			life: 220,
			rot: 0.785,
		})
	}
	function onImpact(p) {
		// 從杖頭、指尖、弓弦射出去的，要等骨架貼到接觸格才開火
		if (ownFx(p)) {
			if (p.style === 'ranged' || BossCine.kindOf(p) === 2) late.push(p)
			else onBeat(p, 0)
			return
		}
		if (p.card === 'steady' && BossCine.takesOf(BossCine.kindOf(p), 'steady')) {
			if (BossCine.kindOf(p) === 2) late.push(p)
			else onBeat(p, 0)
			return
		}
		if (p.style === 'ranged' && BossCine.moveOf(BossCine.kindOf(p), 'tip')) late.push(p)
		else impactFx(p)
		if (p.cam) {
			shake = Math.max(shake, p.grade === 'perfect' ? 1 : p.grade === 'miss' ? 0.2 : 0.5)
			if (p.grade === 'perfect') flash = 0.14
		}
	}
	function impactFx(p) {
		const home = heroes[p.hero].home,
			hp = BossCine.heroPose(p, home).pos
		const perfect = p.grade === 'perfect',
			col = perfect ? 0xffa01a : CARD_COL[p.card] || 0xffc23d
		const miss = p.grade === 'miss',
			side = home.x <= 0 ? 1 : -1
		if (p.style === 'shove') {
			star({ x: hp.x, y: 1.5, z: hp.z - 0.5, size: perfect ? 2.6 : 1.8, color: col })
			ring({ x: hp.x, y: 0.42, z: hp.z - 0.4, size: 2.8, color: col, ground: true })
			sparks({
				x: hp.x,
				y: 1.4,
				z: hp.z - 0.6,
				count: perfect ? 90 : 50,
				speed: 8,
				color: col,
				life: 0.6,
				dz: -3,
			})
		} else if (p.style === 'melee') {
			const kn = !!BossCine.moveOf(BossCine.kindOf(p), p.card),
				y = kn ? 2.55 : 0.35 + 1.55 + 1.15 // 有真的揮劍時，光效讓位給動作
			const base = { x: home.x * 0.45, y, z: -3.55, color: col, hot: perfect ? 0xfff0b8 : 0xfffaf0 }
			slash(
				Object.assign({}, base, {
					size: miss ? 1.25 : 1.95,
					rz: side * 0.62,
					ry: side * 0.25,
					flip: side < 0,
					body: 0.6,
				}),
			)
			if (p.card === 'steady' && !miss)
				slash(
					Object.assign({}, base, {
						size: 1.6,
						rz: side * -0.95,
						age: -60,
						life: 380,
						flip: side > 0,
					}),
				)
			if (p.card === 'power' || p.card === 'smash' || perfect)
				ring({ x: base.x, y, z: kn ? -4.1 : -3.6, size: perfect ? 3.0 : 2.3, color: col })
			if (perfect)
				star({
					x: base.x,
					y,
					z: kn ? -3.9 : -3.3,
					size: kn ? 1.5 : 2.2,
					life: kn ? 220 : undefined,
				})
			sparks({
				x: base.x,
				y,
				z: -3.4,
				count: perfect ? 110 : miss ? 14 : 44,
				speed: perfect ? 10 : 6.5,
				color: col,
				life: perfect ? 0.85 : 0.55,
				size: perfect ? 0.036 : 0.028,
				dz: 2.2,
			})
		} else if (p.style === 'ranged') {
			const mage = BossCine.kindOf(p) === 1,
				bc = perfect ? 0xffb21e : mage ? 0x6aa8ff : 0x7df0c0
			if (!muzzle(p.hero, v3a)) v3a.set(hp.x, 0.35 + 1.45, hp.z - 0.55)
			if (mage)
				star({
					x: v3a.x,
					y: v3a.y,
					z: v3a.z - 0.1,
					size: perfect ? 1.5 : 1.1,
					color: bc,
					life: 240,
				})
			v3b.set(CHEST.x + (Math.random() - 0.5) * 0.4, CHEST.y, CHEST.z)
			beam(v3a, v3b, bc, !mage)
			if (!mage && !miss) {
				v3a.x += 0.2
				v3a.y += 0.18
				v3b.x += 0.5
				v3b.y += 0.55
				beam(v3a, v3b, bc, true)
			}
			star({ x: v3b.x, y: CHEST.y, z: CHEST.z + 0.3, size: perfect ? 2.8 : 1.5, color: bc })
			ring({ x: v3b.x, y: CHEST.y, z: CHEST.z, size: perfect ? 3.2 : 2.1, color: bc })
			sparks({
				x: v3b.x,
				y: CHEST.y,
				z: CHEST.z + 0.2,
				count: perfect ? 110 : miss ? 12 : 48,
				speed: perfect ? 10 : 6,
				color: bc,
				life: perfect ? 0.85 : 0.6,
				dz: 2,
			})
		} else {
			ring({ x: hp.x, y: 0.42, z: hp.z, size: 3.6, color: col, ground: true, life: 760 })
			ring({ x: hp.x, y: 0.44, z: hp.z, size: 2.2, color: col, ground: true, life: 560, age: 90 })
			star({ x: hp.x, y: 2.5, z: hp.z, size: perfect ? 2.4 : 1.6, color: col })
			sparks({
				x: hp.x,
				y: 1.0,
				z: hp.z,
				count: perfect ? 90 : 46,
				speed: 2.6,
				dy: 3.6,
				color: col,
				life: 1.0,
				spread: 1.3,
			})
			ring({ x: 0, y: CHEST.y, z: CHEST.z, size: 1.9, color: col, age: 0 })
		}
		if (p.style !== 'shove') reel = Math.max(reel, miss ? 0.12 : perfect ? 0.6 : 0.32)
	}
	let parryNo = 0,
		tilt = 0,
		near = 0,
		nearAt = -1
	/** 格擋：接觸點的火花、環與鏡頭反應依角色；last：這一輪最後一刀，鏡頭繞近銜接反擊 */
	function onParry(last) {
		parryNo += 1
		const seat = env.mySeat(),
			h = heroes[seat] || heroes[0],
			kind = kindAt(seat),
			side = parryNo % 2 ? 1 : -1,
			big = last ? 1.35 : 1
		const at = BossCine.moveOf(kind, 'parryAt')[parryNo % 2],
			x = h.home.x * 0.94 + at[0],
			y = at[1],
			z = h.home.z - 0.95,
			col = KIND_COL[kind]
		// 斬波被打碎：紅光往霸王那邊倒飛
		sparks({
			x,
			y: y - 0.2,
			z: z - 0.2,
			count: 26,
			speed: 5,
			color: 0xff3a1e,
			life: 0.5,
			dz: -5,
			spread: 0.9,
		})
		if (kind === 0) {
			// 兩刃相擊：細而硬的白星，火花沿刀身斜飛
			star({ x, y, z, size: 1.25 * big, life: 220, color: 0xdfeaff, rot: 0.5 })
			slash({
				x,
				y: y - 0.1,
				z: z - 0.1,
				size: 0.55,
				rz: side * 0.9,
				color: 0x9fc4ff,
				hot: 0xffffff,
				body: 0.3,
				age: 50,
				life: 170,
				sweep: 60,
				flip: side < 0,
			})
			sparks({
				x,
				y,
				z,
				count: last ? 110 : 64,
				speed: 8.5,
				color: col,
				life: 0.55,
				dx: side * 4,
				dy: 3,
				size: 0.02,
			})
			shake = Math.max(shake, 0.9)
			tilt = side * 0.075 * big
			punch = 0.55
		} else if (kind === 1) {
			// 結界漣漪：兩圈錯開的青紫光環，碎光慢慢飄起
			ring({ x, y: y - 0.25, z: z - 0.1, size: 1.35 * big, color: col, life: 620 })
			ring({ x, y: y - 0.25, z: z - 0.25, size: 1.9 * big, color: 0xa77dff, life: 760, age: 90 })
			star({ x, y, z, size: 0.8 * big, life: 260, color: col, rot: 0.785 })
			sparks({
				x,
				y: y - 0.2,
				z,
				count: last ? 70 : 40,
				speed: 2.2,
				dy: 1.8,
				color: col,
				life: 1.1,
				spread: 1.1,
				size: 0.024,
			})
			shake = Math.max(shake, 0.3)
			punch = 0.35
		} else if (kind === 2) {
			// 弓身一撥：斬波被切成兩道細光斜斜滑開
			v3a.set(x, y, z)
			v3b.set(x + side * 2.4, y + 1.5, z - 1.2)
			beam(v3a, v3b, 0xff6a4a, true)
			v3b.set(x - side * 0.8, y - 1.2, z + 2.2)
			beam(v3a, v3b, col, true)
			star({ x, y, z, size: 0.9 * big, life: 170, color: 0xdcffc4, rot: 0.785 })
			sparks({
				x,
				y,
				z,
				count: last ? 54 : 32,
				speed: 7,
				color: col,
				life: 0.35,
				dx: side * 6,
				size: 0.018,
			})
			shake = Math.max(shake, 0.4)
			tilt = side * -0.05 * big
			punch = 0.25
		} else {
			// 整面盾頂住：盾前直立金環、腳下震起一圈，只有上下震
			ring({ x, y: y - 0.45, z: z - 0.15, size: 1.3 * big, color: col, life: 420 })
			ring({
				x: h.home.x,
				y: 0.43,
				z: h.home.z - 0.3,
				size: 2.6 * big,
				color: col,
				life: 560,
				ground: true,
			})
			star({ x, y: y - 0.3, z: z - 0.1, size: 1.1 * big, life: 240, color: 0xffe7a8 })
			sparks({
				x: h.home.x,
				y: 0.6,
				z: h.home.z - 0.5,
				count: last ? 70 : 40,
				speed: 3.4,
				dy: 2.6,
				color: col,
				life: 0.7,
				spread: 1.4,
			})
			thud = Math.max(thud, 1.7 * big)
			punch = 0.4
		}
		flash = last ? 0.06 : 0.03
		if (last) nearAt = 0
		reactAll('Parry')
	}
	function onDodge(i, pillar) {
		const seat = env.mySeat(),
			h = heroes[seat]
		if (!h) return
		const dir = BossCine.dodgeSide(h.home.x, pillar, i),
			kind = kindAt(seat),
			col = KIND_COL[kind]
		if (kind === 1)
			sparks({
				x: h.home.x,
				y: 1.5,
				z: h.home.z,
				count: 46,
				speed: 1.6,
				dy: 1.4,
				color: col,
				life: 0.8,
				spread: 1.0,
			})
		else
			sparks({
				x: h.home.x,
				y: 0.5,
				z: h.home.z,
				count: kind === 3 ? 34 : 20,
				speed: 2.4,
				dy: 1.2,
				dx: dir * -2,
				color: kind === 3 ? col : 0xb9a48c,
				life: 0.5,
				spread: 0.7,
			})
		if (kind === 3) thud = Math.max(thud, 0.8)
		else tilt = dir * (kind === 2 ? 0.06 : 0.035)
		reactAll('Dodge', dir)
	}
	/** 落石或崩塌砸中霸王 */
	function onRubble(big) {
		ring({ x: 0, y: CHEST.y, z: CHEST.z, size: big ? 4 : 3, color: 0xffa050 })
		star({ x: 0, y: CHEST.y, z: CHEST.z + 0.3, size: 2.2, color: 0xffa050 })
		sparks({
			x: 0,
			y: CHEST.y,
			z: CHEST.z + 0.2,
			count: 120,
			speed: 9,
			color: 0xffa050,
			life: 0.8,
			dz: 2,
			spread: 0.8,
		})
		reel = Math.max(reel, 0.8)
		shake = Math.max(shake, 1.3)
	}
	/** 出刀閃光：看到才是真刀 */
	function onGleam(i) {
		star({
			x: i % 2 ? 1.5 : -1.5,
			y: 5.0,
			z: -3.6,
			size: 2.1,
			color: 0xff6a4a,
			life: 260,
			rot: 0.4,
		})
	}
	function onAftershock(lane) {
		ring({
			x: BossCine.LANE_X[lane],
			y: 0.44,
			z: 0.8,
			size: 5.2,
			color: 0xff4a22,
			ground: true,
			life: 620,
		})
	}
	function onHit() {
		const h = heroes[env.mySeat()] || heroes[0]
		ring({ x: h.home.x, y: 0.42, z: h.home.z - 0.4, size: 3.4, color: 0xff2a1c, ground: true })
		sparks({
			x: h.home.x,
			y: 1.4,
			z: h.home.z - 0.4,
			count: 60,
			speed: 7,
			color: 0xff3a1e,
			dz: 2.5,
			life: 0.6,
		})
		shake = 1.25
		reactAll('Hit')
	}
	// 只有自己：每個人面對的是不同站位的攻擊
	function reactAll(kind, dir) {
		const i = env.mySeat()
		if (heroes[i])
			heroReact[i] = { kind, t: 0, dir: dir || 1, from: heroReact[i] ? heroes[i].off : null }
	}
	// 反擊的畫面主角：自己；自己倒地時改拍第一位站著的隊友
	let lead = -1,
		crossT = 0
	function findLead() {
		const me = env.mySeat()
		if (heroes[me] && !heroes[me].downed) return me
		const i = heroes.findIndex((v) => v.group.visible && !v.downed)
		return i < 0 ? me : i
	}
	const leadSeat = () => (lead < 0 ? findLead() : lead)
	const slotFor = (i) => {
		const me = leadSeat()
		return i === me ? 0 : i < me ? i + 1 : i
	}
	/** 反擊的第 i 下。爆光一律落在霸王身上（z 約 -4 以後），不蓋住英雄 */
	function counterFx(i) {
		const seat = leadSeat(),
			kind = kindAt(seat),
			col = KIND_COL[kind],
			c = BossCine.counterSpot(0, kind),
			x = c.x * 0.55
		if (kind === 0) {
			// 兩刀分開落下，第二刀補成叉：鋼白刀光，刀緣才帶餘燼
			slash({
				x,
				y: 2.75,
				z: -4.35,
				size: 1.95,
				rz: i ? -0.85 : 0.6,
				ry: 0.15,
				flip: !!i,
				color: 0xa9caff,
				hot: 0xffffff,
				body: 0.45,
				age: 45,
				life: i ? 480 : 420,
				sweep: 90,
				grow: 0.08,
			})
			sparks({
				x,
				y: 2.9,
				z: -4.1,
				count: i ? 130 : 70,
				speed: 10,
				color: col,
				life: 0.9,
				size: 0.032,
				dx: i ? -4 : 4,
				dz: 2,
			})
			if (i) {
				ring({ x, y: 2.9, z: -4.5, size: 3.4, color: col, life: 620 })
				star({ x, y: 3.1, z: -4.5, size: 1.5, color: 0xdfeaff, life: 260, rot: 0.785 })
			}
			shake = Math.max(shake, i ? 1.7 : 1.1)
		} else if (kind === 1) {
			if (i === 0) {
				// 杖頭砸下：霸王腳下綻開法陣，碎光往上抽
				ring({ x: 0, y: 0.45, z: -4.0, size: 4.2, color: 0xa77dff, life: 1100, ground: true })
				ring({ x: 0, y: 0.47, z: -4.0, size: 2.8, color: col, life: 900, ground: true, age: 90 })
				sparks({
					x: 0,
					y: 0.7,
					z: -4.0,
					count: 90,
					speed: 2.6,
					dy: 7,
					color: 0xa77dff,
					life: 1.2,
					spread: 3.0,
				})
				shake = Math.max(shake, 0.5)
			} else {
				// 左掌轟出：粗光束貫到胸口
				if (!muzzle(seat, v3a, ['HandL', 0.2])) v3a.set(c.x, 1.8, c.z - 0.6)
				v3b.set(0, 3.7, -4.4)
				beam(v3a, v3b, col, false)
				for (const n of [0, 1, 2])
					ring({
						x: STAR_AT[n][0],
						y: STAR_AT[n][1],
						z: -4.4,
						size: 1.9 + n * 0.7,
						color: n === 1 ? 0xa77dff : col,
						life: 560 + n * 160,
						age: 20 + n * 40,
					})
				star({ x: 0, y: 3.7, z: -4.3, size: 1.7, color: col, life: 320 })
				sparks({
					x: 0,
					y: 3.7,
					z: -4.2,
					count: 120,
					speed: 6,
					dy: 2,
					color: col,
					life: 1.1,
					spread: 0.8,
				})
				shake = Math.max(shake, 1.1)
			}
		} else if (kind === 2) {
			if (i === 0) {
				// 貼臉滿弓：一箭貫穿，兩道風壓跟在旁邊
				if (!muzzle(seat, v3a)) v3a.set(c.x, 0.35 + c.y + 1.7, c.z - 0.6)
				for (const o of [
					[0, 0],
					[-0.16, 0.12],
					[0.16, -0.1],
				]) {
					v3b.set(o[0] * 3, 3.7 + o[1] * 3, -7.5)
					beam(v3a, v3b, o[0] ? col : 0xe9ffd8, true)
				}
				star({ x: 0, y: 3.6, z: -4.4, size: 1.3, color: 0xdcffc4, life: 200, rot: 0.785 })
				sparks({
					x: 0,
					y: 3.6,
					z: -4.4,
					count: 60,
					speed: 6,
					color: col,
					life: 0.45,
					dz: -8,
					size: 0.02,
				})
				shake = Math.max(shake, 0.7)
			} else {
				// 箭從背後穿出才炸開
				ring({ x: 0, y: 3.6, z: -4.8, size: 3.2, color: col, life: 460 })
				ring({ x: 0, y: 3.6, z: -4.9, size: 1.8, color: 0xdcffc4, life: 380, age: 80 })
				sparks({ x: 0, y: 3.6, z: -4.6, count: 120, speed: 11, color: col, life: 0.6, size: 0.024 })
				shake = Math.max(shake, 1)
			}
		} else if (i === 0) {
			// 重錘砸地：兩圈地震環，碎光被震得往上跳
			slash({
				x,
				y: 2.1,
				z: -4.1,
				size: 1.7,
				rz: -1.1,
				color: col,
				hot: 0xfff2c8,
				body: 0.3,
				age: 60,
				life: 300,
				sweep: 80,
			})
			ring({ x, y: 0.44, z: -3.5, size: 5.4, color: col, life: 900, ground: true })
			ring({ x, y: 0.46, z: -3.5, size: 3.0, color: 0xfff2c8, life: 560, ground: true, age: 90 })
			sparks({
				x,
				y: 0.6,
				z: -3.6,
				count: 110,
				speed: 4.5,
				dy: 6,
				color: col,
				life: 1.0,
				spread: 2.4,
			})
			thud = 3
		} else {
			// 盾擊把霸王頂開
			ring({ x: x * 0.6, y: 2.7, z: -4.5, size: 3.6, color: col, life: 560, age: 60 })
			star({ x: x * 0.6, y: 2.7, z: -4.5, size: 1.5, color: 0xffe7a8, life: 260 })
			sparks({
				x: x * 0.6,
				y: 2.4,
				z: -4.3,
				count: 100,
				speed: 9,
				color: col,
				life: 0.8,
				dz: -2,
				size: 0.032,
			})
			thud = Math.max(thud, 2)
		}
		if (i) reel = Math.max(reel, 0.55)
		flash = i ? 0.05 : 0.1
	}
	let allies = [] // 隊友同時反擊：特寫裡看不到人，用各自顏色的命中光表示
	function onCounterHit() {
		counterFx(0)
		allies = []
		for (let i = 0; i < heroes.length; i++)
			if (i !== leadSeat() && heroes[i].group.visible && !heroes[i].downed)
				allies.push({
					left: 70 + allies.length * 80,
					col: KIND_COL[kindAt(i)],
					at: STAR_AT[allies.length % 3],
				})
	}
	function stepAllies(dv) {
		allies = allies.filter((a) => {
			a.left -= dv
			if (a.left > 0) return true
			star({ x: a.at[0] * 2.2, y: a.at[1] + 0.5, z: -4.6, size: 1.1, color: a.col, life: 240 })
			sparks({
				x: a.at[0] * 2.2,
				y: a.at[1] + 0.5,
				z: -4.5,
				count: 34,
				speed: 6,
				color: a.col,
				life: 0.6,
			})
			return false
		})
	}

	/** 陣位跟著站位走。出招中的人由演出帶位，其他人滑步過去 */
	let camX = 0
	function stepHomes(dv, perfs, counter) {
		// 反擊中站位坍塌：鏡頭與出手都用舊陣位，收招要退回時才換到新陣位（這一刻位置還沒開始動，不會跳）
		const hold = counter && counter.t < T.COUNTER_IMPACT + BossCine.COUNTER_HOLD
		for (let i = 0; i < heroes.length; i++) {
			const v = heroes[i]
			if (!v.goal || hold) continue
			const k =
				counter || perfs.some((p) => p.hero === i && !p.abort) ? 1 : 1 - Math.exp(-dv * 0.007)
			v.home.x += (v.goal.x - v.home.x) * k
			v.home.z += (v.goal.z - v.home.z) * k
		}
		const me = heroes[env.mySeat()] || heroes[0]
		camX += (me.home.x - camX) * (1 - Math.exp(-dv * 0.004))
		out.camX = camX
	}
	const cam = { w: 0, pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 62, roll: 0 }
	const out = {
		sway: 1,
		camX: 0,
		camera(base) {
			return applyCamera(base)
		},
	}
	/**
	 * 每幀更新。f: { dir, dDir, dVis, realDt（毫秒）, director, def（防守場次或 null）, defElapsed, defending, reduced, narrow, won }
	 */
	function update(f) {
		uTime.value += f.dVis / 1000
		while (late.length) {
			const p = late.shift()
			if (p.card === 'steady' || ownFx(p)) onBeat(p, 0)
			else impactFx(p)
		}
		const dv = f.dVis,
			D = f.director,
			counter = D.counter(),
			red = f.reduced
		for (const m of slashes) if (m.userData.age !== -1 || m.visible) stepDelayed(m, dv, updateSlash)
		for (const m of rings) if (m.visible) updateRing(m, dv)
		for (const m of stars) if (m.visible) updateStar(m, dv)
		for (const m of beams) if (m.visible) updateStar(m, dv)
		for (const g of ghosts) {
			if (!g.visible) continue
			g.userData.age += dv
			const k = g.userData.age / g.userData.life
			if (k >= 1) {
				g.visible = false
				g.userData.age = -1
			} else g.material.uniforms.uA.value = g.userData.a * (1 - k) * (1 - k)
		}

		// 英雄
		const perfs = D.perfs()
		for (const p of perfs) confirmFx(p)
		if (!counter) lead = -1
		else if (lead < 0) lead = findLead()
		const me0 = heroes[env.mySeat()] || heroes[0]
		stepHomes(dv, perfs, counter)
		stepAllies(dv)
		for (let i = 0; i < heroes.length; i++) {
			const v = heroes[i]
			if (!v.group.visible) continue
			let pose = null
			if (counter && v.downed) pose = null
			else if (counter) pose = BossCine.counterHero(counter.t, v.home, slotFor(i), v.kind)
			else {
				for (const p of perfs) if (p.hero === i) pose = BossCine.heroPose(p, v.home)
			}
			let x = v.home.x,
				y = 0,
				z = v.home.z,
				lean = 0,
				roll = 0,
				clip = null,
				clipT = 0,
				snap = false
			const r = heroReact[i]
			v.ghosted = 1
			v.off = null
			if (pose) {
				x = pose.pos.x
				y = pose.pos.y
				z = pose.pos.z
				lean = pose.lean
				clip = pose.clip
				clipT = pose.clipT
				snap = pose.snap
				heroReact[i] = null
				if (pose.dash && v.seen > 0.5)
					trail(
						i,
						counter ? KIND_COL[v.kind] : 0x6fb7ff,
						counter ? 80 : 75,
						260,
						counter ? 0.42 : 0.9,
					)
			} else if (r) {
				r.t += dv
				const dur = r.kind === 'Dodge' ? BossCine.DODGE_MS : r.kind === 'Parry' ? 420 : 520
				if (r.t >= dur) heroReact[i] = null
				else if (r.kind === 'Dodge') {
					const d = BossCine.dodgePose(v.kind, r.t, r.dir)
					x += d.x
					y = d.y
					z += d.z
					roll = d.roll
					v.ghosted = d.seen
					clip = 'Dodge'
					clipT = clamp(0.06 + r.t / 1000, 0.033, 0.5)
					if (r.t < 190 && v.kind !== 3) trail(i, KIND_COL[v.kind], v.kind === 1 ? 90 : 60, 380)
				} else if (r.kind === 'Parry') {
					const s = 1 - smooth(40, dur, r.t)
					z += [0.24, 0.1, 0.18, 0.34][v.kind] * s
					const pc = BossCine.moveOf(v.kind, 'parry')
					if (pc) {
						clip = pc[parryNo % 2]
						clipT = Math.min(0.5, BossCine.moveOf(v.kind, 'parryContact') + r.t / 1000)
					} else {
						clip = 'Parry'
						clipT = clamp(0.167 + r.t / 1400, 0, 0.55)
					}
					snap = r.t < 30
				} else {
					const s = smooth(0, 60, r.t) * (1 - smooth(150, dur, r.t))
					z += 0.55 * s
					lean = -0.22 * s
					clip = 'Hit'
					clipT = clamp(0.1 + r.t / 1000, 0, 0.6)
				}
				const c = BossCine.carry(r.from, r.t)
				x += c.x
				y += c.y
				z += c.z
				roll += c.roll
				v.off = { x: x - v.home.x, y, z: z - v.home.z, roll }
			}
			v.group.position.set(
				x,
				0.35 + y + (pose ? 0 : Math.sin(uTime.value * 2.8 + v.phase) * 0.012),
				z,
			)
			// 倒地：往後躺下，被救起時站回來
			v.fall = clamp((v.fall || 0) + (v.downed && !pose ? dv / 520 : -dv / 420), 0, 1)
			if (v.fall > 0) {
				const e = smooth(0, 1, v.fall),
					dn = BossCine.moveOf(v.kind, 'down')
				if (dn) {
					clip = dn
					clipT = BossCine.moveOf(v.kind, 'downEnd') * v.fall
				} else {
					lean = lerp(lean, -1.42, e)
					v.group.position.y += 0.16 * e
					clip = 'Hit'
					clipT = 0.13
				}
			}
			// 沒有演出時擺起手式：選哪張牌就擺哪個架勢
			const stance = !clip && f.stance ? BossCine.stanceOf(v.kind, f.stance(i)) : null
			if (stance) {
				clip = stance
				clipT = uTime.value % (BossCine.STANCE_LEN[stance] || 2)
			}
			v.group.rotation.set(lean, v.yaw, roll)
			if (v.shadow) v.shadow.position.y = 0.02 - y
			if (v.anim) v.anim.drive(clip, clipT, snap, !!stance)
		}

		stepActs(perfs, dv)
		stepMotes(perfs.find((p) => p.card === 'steady' && BossCine.kindOf(p) === 1) || null, dv)

		// 霸王
		const D0 = f.def
		let rear = 0,
			bossClip = null,
			bossT = 0,
			bossSnap = false
		const bp = D0 ? BossCine.bossPose(f.defElapsed, D0.hits, D0.results, D0.at, D0.feintAt) : null
		if (bp) {
			rear = bp.rear
			bossClip = bp.clip
			bossT = bp.clipT
			bossSnap = Math.abs(bp.lead) < 20
		}
		const side = me0.home.x > 1 ? -0.5 : 0.5 // 斬波面向防守鏡頭；右路的鏡頭在另一側
		for (let i = 0; i < waves.length; i++) {
			const m = waves[i]
			const w =
				D0 && i < D0.hits.length ? BossCine.waveAt(D0.hits[i] - f.defElapsed, D0.results[i]) : null
			m.visible = !!w
			if (!w) continue
			const st = (WAVE_STYLE[D0.id] || WAVE_STYLE.abyss_slash)[i] || { rz: 0, s: 2.4 }
			const u = m.material.uniforms
			m.position.set(
				lerp(0, BossCine.LANE_X[D0.lane] * 0.94, w.k),
				st.ground ? lerp(0.9, 0.35, Math.min(1, w.k)) : lerp(3.4, 1.35, Math.min(1, w.k)),
				lerp(-4.2, 1.05, w.k),
			)
			m.rotation.set(st.ground ? -0.25 : 0, st.ground ? 0 : side, st.rz)
			m.scale.setScalar(st.s * lerp(0.55, 1, Math.min(1, w.k)))
			u.uFade.value = w.fade
			u.uSeed.value = i * 4.7
			if (w.k > 0.1 && w.k < 1 && dv > 0)
				sparks({
					x: m.position.x,
					y: m.position.y,
					z: m.position.z,
					count: 2,
					speed: 2.5,
					color: 0xff3a1e,
					spread: st.s * 1.1,
					life: 0.4,
					size: 0.02,
				})
		}
		const cr = counter ? BossCine.counterReel(counter.t) : 0
		reel *= Math.exp(-dv * 0.0052)
		if (!bossClip) {
			let q = -1
			if (counter) {
				if (counter.hit) q = (counter.t - T.COUNTER_IMPACT) * 0.55
			} else
				for (const p of perfs)
					if (p.impactT !== null && !p.abort && p.grade !== 'miss') {
						const since = p.t - p.impactT,
							hits = BossCine.beatsOf(p).filter((b) => b <= since)
						q = Math.max(q, since - hits[hits.length - 1])
					}
			if (q >= 0 && q < 480) {
				bossClip = 'Hit'
				bossT = clamp(0.12 + q / 1000, 0, 0.6)
				bossSnap = q < 30
			}
		}
		const boss = env.getBossAnim()
		if (boss) boss.drive(bossClip, bossT, bossSnap)
		sink = clamp(sink + (f.won ? dv / 1500 : -dv / 300), 0, 1)
		const sk = sink * sink
		// 反擊演完才陷進斷橋，否則霸王往前沉會蓋住落點
		stuck += ((f.stuck && !counter ? 1 : 0) - stuck) * (1 - Math.exp(-dv * 0.006))
		const st0 = stuck,
			strain = st0 * Math.sin(uTime.value * 9) * 0.025
		out.rear = rear
		bossGroup.position.set(
			0,
			-5.2 + Math.sin(uTime.value * 1.55) * 0.22 * (1 - sk) - sk * 11 - st0 * 1.5,
			-5.8 + st0 * 0.9 + rear * 0.9 - reel * 0.9 - cr * 0.95 - sk * 1.5,
		)
		bossGroup.rotation.set(
			0.12 + rear * 0.14 - reel * 0.16 - cr * 0.2 - sk * 0.35 + st0 * 0.16,
			strain,
			cr * 0.05 + st0 * 0.09 * (f.stuckLane === 0 ? 1 : -1) + strain,
		)

		// 鏡位
		const kd = 1 - Math.exp(-f.realDt * 0.007)
		// 右路的防守機位在英雄另一側，混合過去會穿過英雄與石柱：停在原鏡，等選單或反擊開始時直接切
		const across = !f.defending && defW > 0.02 && me0.home.x > 1
		out.cut = false
		crossT = across ? crossT + f.realDt : 0
		if (across && (counter || f.menuOpen || crossT > 900)) {
			out.cut = f.menuOpen && !counter
			defW = 0
			near = 0
		} else if (!across) defW += ((f.defending && !counter ? 1 : 0) - defW) * kd
		// 最後一刀格擋後繞近，直到輪到我方或反擊開始
		if (across) nearAt = -1
		else if (counter || !f.defending) nearAt = -1
		else if (nearAt >= 0) nearAt += f.realDt
		near = across ? near : nearAt < 0 ? near * (1 - kd) : smooth(0, 420, nearAt)
		vig += ((counter ? 0.7 : f.defending ? 1 : 0) - vig) * kd
		let c = null,
			star = env.mySeat()
		const me = heroes[counter ? lead : env.mySeat()] || heroes[0]
		if (counter) {
			star = lead
			c = BossCine.counterCam(counter.t, me.home, f.narrow, 0, me.kind, camera.aspect)
		} else
			for (const p of perfs)
				if (p.cam && !(f.menuOpen && !p.own)) {
					// 自己正在選招時，隊友出招不搶鏡頭
					// 出招當下就決定從哪側拍，石柱中途碎掉也不換邊
					if (p.camPillar === undefined) p.camPillar = f.pillarX
					star = p.hero
					c = BossCine.attackCam(
						p,
						heroes[p.hero].home,
						BossCine.heroPose(p, heroes[p.hero].home).pos,
						f.narrow,
						p.camPillar,
						camera.aspect,
					)
				}
		out.path = counter ? [me.home, BossCine.counterSpot(0, me.kind)] : null
		cam.w = c ? c.w : 0
		out.shot = c && c.w ? c.id : ''
		out.star = star
		out.party = !!(c && c.party)
		if (c) {
			cam.pos.set(c.pos.x, c.pos.y, c.pos.z)
			cam.look.set(c.look.x, c.look.y, c.look.z)
			cam.fov = c.fov
			cam.roll = c.roll
		}
		out.sway = 1 - Math.max(cam.w, defW * 0.55)
		ovU.uBar.value = counter ? BossCine.counterBars(counter.t) : 0
		ovU.uSpeed.value = c && c.speed && !red ? c.speed : 0
		ovU.uVig.value = vig
		flash *= Math.exp(-dv * 0.011)
		ovU.uFlash.value = red ? flash * 0.3 : flash
		tilt *= Math.exp(-dv * 0.0085)
		thud *= Math.exp(-dv * 0.009)
		shake *= Math.exp(-dv * 0.0075)
		punch *= Math.exp(-dv * 0.0085)
	}
	function stepDelayed(m, dt, fn) {
		// age < 0 且 visible：延後出場的第二刀
		if (m.userData.age < 0 && m.visible) {
			m.userData.age = Math.min(0.001, m.userData.age + dt)
			m.material.uniforms.uFade.value = 0
			return
		}
		if (m.visible) fn(m, dt)
	}
	/** 刀光與衝擊環轉向鏡頭（只轉水平），側拍才不會變成薄片。要在相機定位之後呼叫 */
	function faceFx() {
		v3a.copy(camera.position)
		fxRoot.updateWorldMatrix(true, false)
		fxRoot.worldToLocal(v3a)
		for (const m of slashes)
			if (m.visible)
				m.rotation.y = m.userData.ry * 0.5 + Math.atan2(v3a.x - m.position.x, v3a.z - m.position.z)
		for (const m of rings)
			if (m.visible && !m.userData.ground)
				m.rotation.y = Math.atan2(v3a.x - m.position.x, v3a.z - m.position.z)
	}
	const basePos = new THREE.Vector3(),
		baseLook = new THREE.Vector3()
	/** base: { pos, look, fov }（世界座標）；反應期鏡位、演出鏡位、震動依序疊上去 */
	function applyCamera(base) {
		const red = env.reduced(),
			rigY = stageRig.position.y,
			dw = red ? 0 : defW,
			w = red ? 0 : cam.w
		basePos.copy(base.pos)
		baseLook.copy(base.look)
		const me = heroes[env.mySeat()] || heroes[0],
			g = BossCine.guardCam(me.home, camera.aspect, me.kind, near)
		v3a.set(g.pos.x, g.pos.y + rigY, g.pos.z)
		basePos.lerp(v3a, dw)
		v3a.set(g.look.x, g.look.y + rigY, g.look.z)
		baseLook.lerp(v3a, dw)
		let fov = lerp(base.fov, g.fov, dw)
		v3a.copy(cam.pos)
		v3a.y += rigY
		basePos.lerp(v3a, w)
		v3a.copy(cam.look)
		v3a.y += rigY
		baseLook.lerp(v3a, w)
		fov = lerp(fov, cam.fov, w)
		let roll = cam.roll * w
		out.guard = dw > 0.3
		if (!red) {
			roll += tilt
			const t = uTime.value * 1000,
				s = shake * 0.075
			basePos.y += Math.sin(t * 0.055) * thud * 0.07 // 聖騎士：只有上下震
			basePos.x += Math.sin(t * 0.071) * s
			basePos.y += Math.sin(t * 0.093 + 1.3) * s
			roll += Math.sin(t * 0.059 + 0.6) * s * 0.14
			v3b.copy(baseLook).sub(basePos).normalize()
			basePos.addScaledVector(v3b, punch * 0.75)
			fov -= punch * 3
		}
		if (out.debugCam) {
			const d = out.debugCam
			basePos.set(d[0], d[1] + rigY, d[2])
			baseLook.set(d[3], d[4] + rigY, d[5])
			fov = d[6]
			roll = 0
		}
		camera.position.copy(basePos)
		camera.lookAt(baseLook)
		camera.rotateZ(roll)
		if (Math.abs(camera.fov - fov) > 0.001) {
			camera.fov = fov
			camera.updateProjectionMatrix()
		}
		faceFx()
	}
	function cancel() {
		for (const m of slashes.concat(
			rings,
			stars,
			beams,
			motes,
			waves,
			ghosts,
			glows,
			meteors,
			smokes,
			frosts,
			[hammer],
		)) {
			m.visible = false
			m.userData.age = -1
		}
		for (let i = 0; i < heroReact.length; i++) heroReact[i] = null
		for (let i = 0; i < SN; i++) sMeta.setX(i, -100)
		sMeta.needsUpdate = true
		flash = 0
		shake = 0
		thud = 0
		punch = 0
		reel = 0
		tilt = 0
		near = 0
		nearAt = -1
		allies = []
		cam.w = 0
	}
	return Object.assign(out, {
		sunk: () => sink >= 0.9,
		lead: leadSeat,
		update,
		cancel,
		warm,
		addHero,
		dropHero,
		onImpact,
		onBeat,
		onTick,
		onParry,
		onDodge,
		onHit,
		onCounterHit,
		onCounterBeat: counterFx,
		onRubble,
		onGleam,
		onAftershock,
		sparks,
		/** goals: [{ x, z, downed }]，instant 用於開局 */
		setHomes(goals, instant) {
			goals.forEach((g, i) => {
				const v = heroes[i]
				if (!v || !g) return
				v.goal = { x: g.x, z: g.z }
				v.downed = !!g.downed
				if (instant) {
					v.home.x = g.x
					v.home.z = g.z
					v.fall = 0
				}
			})
		},
		renderOverlay() {
			if (
				ovU.uVig.value < 0.004 &&
				ovU.uBar.value < 0.002 &&
				ovU.uFlash.value < 0.004 &&
				ovU.uSpeed.value < 0.004
			)
				return
			ovU.uAspect.value = camera.aspect
			renderer.clearDepth()
			renderer.render(ovScene, ovCam)
		},
	})
}
