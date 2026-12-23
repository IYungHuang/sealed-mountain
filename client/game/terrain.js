// 橋面三道、石柱、裂橋與符文
import { BossCine } from './core.js'

BossCine.createTerrain = (THREE, env) => {
	'use strict'
	const { clamp, lerp, smooth, LANE_X, pillarX } = BossCine
	const { stageRig, deckMat, curbMat, hooks } = env
	const TOP = 0.35,
		LANE_W = 2.4,
		DECK_L = 14.2,
		DECK_Z = 1.8,
		SEGS = 6
	const uTime = { value: 0 }

	// ── 石橋：原本一整塊，切成 3 路 × 6 段才能局部坍塌；UV 沿用整塊的座標，接縫看不出來 ──
	const segL = DECK_L / SEGS
	function slabGeo(lane, seg) {
		const g = new THREE.BoxGeometry(LANE_W, 1.1, segL),
			pos = g.attributes.position,
			uv = g.attributes.uv,
			nor = g.attributes.normal
		const cx = LANE_X[lane],
			cz = -DECK_L / 2 + segL * (seg + 0.5)
		for (let i = 0; i < pos.count; i++) {
			if (Math.abs(nor.getY(i)) > 0.5)
				uv.setXY(i, (cx + pos.getX(i) + 3.6) / 7.2, 1 - (cz + pos.getZ(i) + DECK_L / 2) / DECK_L)
			else
				uv.setXY(
					i,
					uv.getX(i) * (Math.abs(nor.getX(i)) > 0.5 ? segL / DECK_L : LANE_W / 7.2),
					uv.getY(i) * 0.08,
				)
		}
		return g
	}
	const lanes = LANE_X.map((x, lane) => {
		const group = new THREE.Group()
		stageRig.add(group)
		const parts = []
		for (let s = 0; s < SEGS; s++) {
			const m = new THREE.Mesh(slabGeo(lane, s), deckMat)
			m.position.set(x, -0.2, DECK_Z - DECK_L / 2 + segL * (s + 0.5))
			m.receiveShadow = true
			group.add(m)
			parts.push({
				mesh: m,
				home: m.position.clone(),
				delay: Math.abs(s - 2.4) * 110,
				spin: ((s * 37 + lane * 11) % 10) / 10 - 0.5,
			})
			if (lane !== 1) {
				const c = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.38, segL), curbMat)
				c.position.set(lane === 0 ? -3.75 : 3.75, 0.42, m.position.z)
				c.receiveShadow = true
				group.add(c)
				parts.push({
					mesh: c,
					home: c.position.clone(),
					delay: Math.abs(s - 2.4) * 110 + 60,
					spin: 0.4,
				})
			}
		}
		return {
			group,
			parts,
			x,
			fallT: -1,
			quake: 0,
			shown: null,
			id: null,
			threat: 0,
			target: 0,
			runeOn: 0,
			crackOn: 0,
			plan: 0,
			pillarGone: true,
		}
	})

	// ── 地面圖樣 ──
	const NOISE = [
		'float h21(vec2 p) { p = fract(p * vec2(123.34, 345.45)); p += dot(p, p + 34.345); return fract(p.x * p.y); }',
		'float vn(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);',
		'  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y); }',
		'float fbm(vec2 p) { return vn(p) * 0.55 + vn(p * 2.1 + 7.3) * 0.3 + vn(p * 4.3 + 1.7) * 0.15; }',
	].join('\n')
	function decal(w, l, body, uniforms, order) {
		const m = new THREE.Mesh(
			new THREE.PlaneGeometry(w, l),
			new THREE.ShaderMaterial({
				uniforms: Object.assign(
					{ uTime, uOn: { value: 0 }, uSize: { value: new THREE.Vector2(w, l) } },
					uniforms || {},
				),
				transparent: true,
				depthWrite: false,
				toneMapped: false,
				blending: THREE.CustomBlending,
				blendEquation: THREE.AddEquation,
				blendSrc: THREE.OneFactor,
				blendDst: THREE.OneMinusSrcAlphaFactor,
				vertexShader:
					'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
				fragmentShader:
					'uniform float uTime, uOn; uniform vec2 uSize; varying vec2 vUv;\n' + NOISE + '\n' + body,
			}),
		)
		m.rotation.x = -Math.PI / 2
		m.renderOrder = order
		m.visible = false
		return m
	}
	// 預告：餘燼從兩側往內燒；uHot = 1 是已確定的目標
	const THREAT = [
		'uniform float uHot;',
		'void main() {',
		'  vec2 p = (vUv - 0.5) * uSize; float ex = uSize.x * 0.5 - abs(p.x), ez = uSize.y * 0.5 - abs(p.y);',
		'  float n = fbm(vec2(p.x * 1.6, p.y * 1.6 - uTime * mix(0.5, 1.8, uHot)));',
		'  float d = min(ex, ez * 0.6) + (n - 0.5) * 0.5;',
		'  float rim = exp(-pow((d - 0.12) / 0.16, 2.0)), fill = (0.22 + smoothstep(0.4, 0.75, n)) * mix(0.30, 0.6, uHot);',
		'  float flow = pow(0.5 + 0.5 * sin(p.y * 2.6 + uTime * mix(3.0, 9.0, uHot)), 6.0) * smoothstep(0.0, 0.5, ex);',
		'  float a = (rim * 0.9 + fill + flow * mix(0.18, 0.5, uHot)) * smoothstep(-0.05, 0.1, min(ex, ez)) * uOn;',
		'  vec3 c = mix(vec3(0.86, 0.13, 0.07), vec3(1.0, 0.07, 0.05), uHot);',
		'  gl_FragColor = vec4(c * a * 0.8 + vec3(1.0, 0.6, 0.35) * pow(rim, 4.0) * uOn * 0.4, clamp(a * 0.75, 0.0, 0.85));',
		'}',
	].join('\n')
	// 裂痕：沿雜訊等值線裂開，底下透出熔岩光
	const CRACK = [
		'float vein(vec2 p, float w) { vec2 q = p + (vec2(vn(p * 2.3 + 3.0), vn(p * 2.3 + 11.0)) - 0.5) * 0.55; return abs(vn(q) - 0.5) / w; }',
		'void main() {',
		'  vec2 p = (vUv - 0.5) * uSize;',
		'  float mask = smoothstep(1.0, 0.35, length(p / (uSize * 0.5)));',
		'  float a = vein(p * vec2(1.0, 0.7) + 5.0, 0.075 * mask + 0.0001), b = vein(p * vec2(1.9, 1.4) + 21.0, 0.05 * mask + 0.0001);',
		'  float d = min(a, b), edge = smoothstep(0.12, 0.45, mask) * uOn, hole = smoothstep(1.0, 0.7, d) * edge, lava = smoothstep(0.55, 0.0, d) * edge, glow = smoothstep(3.2, 0.6, d) * mask * uOn;',
		'  float beat = 0.7 + 0.3 * sin(uTime * 2.2 + p.y);',
		'  vec3 c = vec3(1.0, 0.33, 0.05) * lava * beat + vec3(1.0, 0.8, 0.4) * pow(lava, 5.0) * 0.5 + vec3(0.7, 0.16, 0.03) * glow * 0.22;',
		'  gl_FragColor = vec4(c, max(hole * 0.95, glow * 0.35));',
		'}',
	].join('\n')
	const RUNE = [
		'float rg(float r, float R, float w) { float e = fwidth(r) + 0.001; return smoothstep(w + e, w - e, abs(r - R)); }',
		'void main() {',
		'  vec2 p = (vUv - 0.5) * 2.0; float r = length(p), a = atan(p.y, p.x), t = uTime * 0.25;',
		'  float k = max(rg(r, 0.92, 0.022), max(rg(r, 0.70, 0.014), rg(r, 0.30, 0.016)));',
		'  float u = (a + t) * 12.0 / 6.28318, cell = mod(floor(u), 12.0), f = fract(u) - 0.5, y = (r - 0.81) / 0.075;',
		'  float h1 = h21(vec2(cell, 2.0)), h2 = h21(vec2(cell, 7.0)), e = fwidth(f * 0.4) * 1.5 + 0.02;',
		'  if (abs(y) < 1.0) { float stem = smoothstep(0.07 + e, 0.07, abs(f - (h1 - 0.5) * 0.4)), arm = smoothstep(0.24, 0.10, abs(y - (h2 - 0.5) * 1.2)) * step(abs(f), 0.27); k = max(k, max(stem, arm) * 0.9); }',
		'  float q1 = a - t, s1 = cos(floor(0.5 + q1 / 2.0944) * 2.0944 - q1) * r, q2 = q1 + 1.0472, s2 = cos(floor(0.5 + q2 / 2.0944) * 2.0944 - q2) * r;',
		'  k = max(k, max(rg(s1, 0.345, 0.014), rg(s2, 0.345, 0.014)) * step(r, 0.71));',
		'  float disc = smoothstep(1.0, 0.86, r), glow = disc * (0.16 + 0.34 * exp(-r * r * 3.0));',
		'  float on = uOn * (0.85 + 0.15 * sin(uTime * 2.6));',
		'  gl_FragColor = vec4((vec3(0.16, 0.50, 1.0) * (k * 0.95 + glow * 0.75) + vec3(0.35, 0.45, 0.35) * k * 0.35) * on, (disc * 0.55 + k * 0.35) * on);',
		'}',
	].join('\n')
	// 換位落點：柔和的青色光圈
	const PLAN = [
		'void main() {',
		'  vec2 p = (vUv - 0.5) * 2.0; float r = length(p);',
		'  float k = fract(uTime * 0.9), ring = exp(-pow((r - lerp0(0.95, 0.45, k)) / 0.05, 2.0)) * (1.0 - k) + exp(-pow((r - 0.72) / 0.035, 2.0)) * 0.8;',
		'  gl_FragColor = vec4(vec3(0.3, 1.0, 0.72) * (ring + exp(-r * r * 6.0) * 0.25) * uOn * smoothstep(1.0, 0.9, r), 0.0);',
		'}',
	]
		.join('\n')
		.replace('lerp0', 'mix')
	for (const L of lanes) {
		L.threatM = decal(2.24, 8.4, THREAT, { uHot: { value: 0 } }, 5)
		L.threatM.position.set(L.x, TOP + 0.03, -0.4)
		L.crackM = decal(2.3, 5.2, CRACK, null, 4)
		L.crackM.position.set(L.x, TOP + 0.018, 0.3)
		L.runeM = decal(2.36, 2.36, RUNE, null, 6)
		L.runeM.position.set(L.x, TOP + 0.036, 1.3)
		L.planM = decal(1.7, 1.7, PLAN, null, 7)
		L.planM.position.set(L.x, TOP + 0.042, 1.6)
		for (const m of [L.threatM, L.crackM, L.runeM, L.planM]) stageRig.add(m)
	}

	// ── 石柱（每場只有一根）與碎塊 ──
	const pillar = new THREE.Group()
	pillar.visible = false
	stageRig.add(pillar)
	const CHUNKS = 12,
		chunks = []
	let pillarLane = 0,
		pillarState = 'none',
		tipT = 0
	const pillarMats = []
	/** proto：正規化後高 1 的石柱 */
	function setPillarModel(proto) {
		const p = proto.clone(true)
		p.scale.set(1.75, 2.9, 1.75)
		p.rotation.y = 0.6
		pillar.add(p)
		// 透明先開好，擋鏡頭時只改 opacity，不重編著色器
		p.traverse((o) => {
			if (o.isMesh) {
				o.material = o.material.clone()
				o.material.transparent = true
				pillarMats.push(o.material)
			}
		})
		fracture(p)
	}
	/** 依最近的種子點把三角形分成碎片；碎片原點放在自己的重心，才能各自翻滾 */
	function fracture(root) {
		const seeds = []
		for (let i = 0; i < CHUNKS; i++) {
			const a = i * 2.4,
				r = i % 3 === 0 ? 0.12 : 0.42
			seeds.push(
				new THREE.Vector3(Math.cos(a) * r, 0.25 + (i / (CHUNKS - 1)) * 2.3, Math.sin(a) * r),
			)
		}
		const buckets = seeds.map(() => ({ pos: [], nor: [], uv: [] }))
		const keep = pillar.position.clone()
		pillar.position.set(0, 0, 0)
		pillar.rotation.set(0, 0, 0)
		const parent = pillar.parent
		parent.remove(pillar)
		pillar.updateMatrixWorld(true)
		let mat = null
		const c = new THREE.Vector3(),
			v = new THREE.Vector3()
		root.traverse((o) => {
			if (!o.isMesh) return
			mat = mat || (Array.isArray(o.material) ? o.material[0] : o.material)
			const g = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(
				o.matrixWorld,
			)
			const P = g.attributes.position,
				N = g.attributes.normal,
				U = g.attributes.uv
			for (let t = 0; t + 2 < P.count; t += 3) {
				c.set(0, 0, 0)
				for (let k = 0; k < 3; k++) c.add(v.fromBufferAttribute(P, t + k))
				c.multiplyScalar(1 / 3)
				let best = 0,
					bd = Infinity
				seeds.forEach((s, i) => {
					const d = s.distanceToSquared(c)
					if (d < bd) {
						bd = d
						best = i
					}
				})
				const b = buckets[best]
				for (let k = t; k < t + 3; k++) {
					b.pos.push(P.getX(k), P.getY(k), P.getZ(k))
					b.nor.push(N.getX(k), N.getY(k), N.getZ(k))
					b.uv.push(U ? U.getX(k) : 0, U ? U.getY(k) : 0)
				}
			}
			g.dispose()
		})
		parent.add(pillar)
		pillar.position.copy(keep)
		if (!mat) return
		const shardMat = mat.clone()
		shardMat.side = THREE.DoubleSide
		for (const b of buckets) {
			if (!b.pos.length) continue
			const g = new THREE.BufferGeometry()
			g.setAttribute('position', new THREE.Float32BufferAttribute(b.pos, 3))
			g.setAttribute('normal', new THREE.Float32BufferAttribute(b.nor, 3))
			g.setAttribute('uv', new THREE.Float32BufferAttribute(b.uv, 2))
			g.computeBoundingBox()
			const at = g.boundingBox.getCenter(new THREE.Vector3()),
				half = g.boundingBox.getSize(new THREE.Vector3())
			g.translate(-at.x, -at.y, -at.z)
			const m = new THREE.Mesh(g, shardMat)
			m.castShadow = true
			m.receiveShadow = true
			m.visible = false
			stageRig.add(m)
			chunks.push({
				g: m,
				at,
				r: Math.min(half.x, half.y, half.z) * 0.5,
				v: new THREE.Vector3(),
				w: new THREE.Vector3(),
				rest: true,
				fling: false,
			})
		}
	}
	function placePillar(lane) {
		pillar.position.set(pillarX(lane), TOP - 0.06, 0.35)
		pillar.rotation.set(0, 0, 0)
	}
	/** fling：推倒時碎塊飛向霸王；否則散落在原地 */
	function shatter(fling) {
		if (pillarState !== 'intact') return
		pillarState = 'gone'
		pillar.visible = false
		const x = pillar.position.x
		chunks.forEach((c, i) => {
			const a = Math.atan2(c.at.z, c.at.x)
			c.g.visible = true
			c.rest = false
			c.k = 1
			c.g.scale.setScalar(1)
			c.fling = fling && i % 4 !== 0
			c.g.position.copy(c.at).add(pillar.position)
			c.g.rotation.set(0, 0, 0)
			if (c.fling)
				c.v.set((0 - x) * 2.2 + Math.cos(a) * 1.1, 2.8 + (i % 3) * 0.9, -9.5 - (i % 2) * 1.8)
			else c.v.set(Math.cos(a) * 2.4, 1.4 + (i % 4) * 0.7, 0.4 + Math.sin(a) * 2.0)
			c.w.set(Math.sin(a) * 5, Math.cos(a) * 3, Math.sin(a * 2) * 4.5)
		})
		hooks.sparks({
			x,
			y: 1.6,
			z: 0.4,
			count: 70,
			speed: 6,
			color: 0xd8b48a,
			life: 0.8,
			spread: 1.0,
			size: 0.034,
		})
		hooks.sound('crumble')
		if (fling) tipT = 430
	}
	function resetPillar(lane) {
		pillarLane = lane
		pillarState = 'intact'
		placePillar(lane)
		pillar.visible = true
		for (const c of chunks) {
			c.g.visible = false
			c.rest = true
		}
	}

	/** 對齊伺服器狀態。instant：剛載入或重開，不播演出 */
	function sync(S, instant) {
		if (!S || !S.terrain) return
		S.terrain.forEach((t, i) => {
			const L = lanes[i]
			if (t.id === 'pillar') {
				if (t.state === 'intact') {
					if (pillarState !== 'intact' || pillarLane !== i) resetPillar(i)
				} else if (pillarState === 'intact') {
					if (instant) {
						pillarState = 'gone'
						pillar.visible = false
					} else shatter(false)
				}
			}
			L.runeOn = t.id === 'rune' && t.state === 'intact' ? (t.hits ? 0.55 : 1) : 0
			L.crackOn = t.id === 'bridge' && t.state === 'intact' ? 1 : 0
			if (t.state === 'collapsed') {
				if (L.fallT < 0) {
					L.fallT = instant ? 99999 : 0
					if (!instant) hooks.sound('collapse')
				}
			} else if (L.fallT >= 0) {
				L.fallT = -1
				L.quake = 0
				for (const p of L.parts) {
					p.mesh.visible = true
					p.mesh.position.copy(p.home)
					p.mesh.rotation.set(0, 0, 0)
				}
			}
		})
	}

	/** f: { dv, candidates, strikeLane, planLane } */
	function update(f) {
		const dv = f.dv,
			dt = dv / 1000
		uTime.value += dt
		const k = 1 - Math.exp(-dv * 0.008)
		lanes.forEach((L, i) => {
			const down = L.fallT >= 0
			L.threat +=
				((!down && (f.strikeLane === null ? f.candidates.includes(i) : f.strikeLane === i)
					? 1
					: 0) -
					L.threat) *
				k
			L.target += ((f.strikeLane === i ? 1 : 0) - L.target) * k
			L.plan += ((f.planLane === i && !down ? 1 : 0) - L.plan) * k
			const beat = 0.72 + 0.28 * Math.sin(uTime.value * 3.4)
			show(L.threatM, L.threat * lerp(beat * 0.75, 1, L.target))
			L.threatM.material.uniforms.uHot.value = L.target
			show(L.planM, L.plan)
			const ru = L.runeM.material.uniforms.uOn,
				cr = L.crackM.material.uniforms.uOn
			show(L.runeM, ru.value + ((down ? 0 : L.runeOn) - ru.value) * k)
			show(L.crackM, down ? 0 : cr.value + (L.crackOn - cr.value) * k)
			// 坍塌：由受擊點往前後逐段墜落
			if (L.quake > 0 && !down) {
				for (const p of L.parts) {
					p.mesh.position.y = p.home.y - 0.05 * Math.abs(Math.sin(uTime.value * 31 + p.delay))
					p.mesh.rotation.z = Math.sin(uTime.value * 27 + p.delay) * 0.012
				}
			}
			if (down && L.fallT < 6000) {
				L.fallT += dv
				for (const p of L.parts) {
					const s = Math.max(0, L.fallT - p.delay) / 1000
					p.mesh.position.y = p.home.y - 5.4 * s * s
					p.mesh.rotation.set(p.spin * s * 1.3, 0, p.spin * s * 0.9)
					p.mesh.visible = s < 2.2
				}
			} else if (down) for (const p of L.parts) p.mesh.visible = false
		})
		if (tipT > 0) {
			tipT -= dv
			if (tipT <= 0) hooks.onRubble(false)
		}
		for (const c of chunks) {
			// 落地後慢慢碎小、陷進地面，不遮住預告光
			if (c.rest) {
				if (c.g.visible && c.k > 0.42) {
					c.k = Math.max(0.42, c.k - dt * 0.55)
					c.g.scale.setScalar(c.k)
					c.g.position.y = TOP + c.r * 0.55 * c.k
				}
				continue
			}
			c.v.y -= 11 * dt
			c.g.position.addScaledVector(c.v, dt)
			c.g.rotation.x += c.w.x * dt
			c.g.rotation.y += c.w.y * dt
			c.g.rotation.z += c.w.z * dt
			if (c.fling) {
				if (c.g.position.z < -4.4) {
					c.g.visible = false
					c.rest = true
				}
				continue
			}
			const floor = TOP + c.r * 0.8
			if (c.g.position.y < floor && c.v.y < 0) {
				if (Math.abs(c.g.position.x) > 3.9) {
					if (c.g.position.y < -8) {
						c.g.visible = false
						c.rest = true
					}
					continue
				}
				c.g.position.y = floor
				c.v.set(c.v.x * 0.45, -c.v.y * 0.28, c.v.z * 0.45)
				c.w.multiplyScalar(0.4)
				if (c.v.y < 0.5) c.rest = true
			}
		}
	}
	function show(m, on) {
		m.material.uniforms.uOn.value = on
		m.visible = on > 0.01
	}

	return {
		setPillarModel,
		sync,
		update,
		shards() {
			return chunks.map((c) => c.g)
		},
		/** 特寫時藏起擋在鏡頭與主角之間的落地碎塊；star 為 null 表示全部顯示 */
		clearView(cam, star) {
			for (const c of chunks) {
				const p = c.g.position
				c.g.layers.mask =
					star &&
					!c.fling &&
					(Math.hypot(cam.x - p.x, cam.z - p.z) < 1.5 || BossCine.segDist(cam, star, p) < 0.75)
						? 0
						: 1
			}
		},
		/** 出招命中石柱：碎塊飛向霸王 */
		topple() {
			shatter(true)
		},
		/** 霸王第一刀砸在石柱上 */
		breakPillar(lane) {
			if (pillarLane === lane) shatter(false)
		},
		/** 重砸命中裂橋：先震動，等伺服器結果才墜落 */
		quake(lane) {
			lanes[lane].quake = 1
		},
		/** 擋住鏡頭時淡出（1＝完整）。變淡時不寫深度，否則後面的光點與火花會被整片吃掉 */
		seePillar(v) {
			for (const m of pillarMats) {
				m.opacity = v
				m.depthWrite = v > 0.98
			}
		},
		pillarStanding() {
			return pillarState === 'intact' ? pillarLane : -1
		},
	}
}
