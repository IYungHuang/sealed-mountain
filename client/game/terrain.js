// 橋面三道、石柱、裂橋與符文
import { fxMesh, fxTime as uTime } from '../gfx/fx.js'
import { BossCine } from './core.js'

BossCine.createTerrain = (THREE, env) => {
	'use strict'
	const { clamp, lerp, smooth, LANE_X, pillarX } = BossCine
	const { stageRig, causeway, stone, hooks } = env
	const TOP = 0.35,
		DECK_L = 14.2,
		DECK_Z = 1.8,
		SEGS = 6

	// ── 石橋：建模時就切成 3 路 × 6 段，才能局部坍塌（tools/world/build_causeway.py）──
	const segL = DECK_L / SEGS
	const block = (name) => {
		const m = causeway.getObjectByName(name)
		if (!m) return null
		m.material = stone
		m.castShadow = m.receiveShadow = true
		return m
	}
	stageRig.add(block('approach'))
	const lanes = LANE_X.map((x, lane) => {
		const group = new THREE.Group()
		stageRig.add(group)
		const parts = []
		for (let s = 0; s < SEGS; s++) {
			const m = block(`slab_${lane}_${s}`)
			m.position.set(x, -0.2, DECK_Z - DECK_L / 2 + segL * (s + 0.5))
			group.add(m)
			parts.push({
				mesh: m,
				home: m.position.clone(),
				delay: Math.abs(s - 2.4) * 110,
				spin: ((s * 37 + lane * 11) % 10) / 10 - 0.5,
			})
			const c = lane !== 1 && block(`curb_${lane}_${s}`)
			if (c) {
				c.position.set(lane === 0 ? -3.75 : 3.75, 0.42, m.position.z)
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
	function decal(w, l, kind, order) {
		const m = fxMesh(new THREE.PlaneGeometry(w, l), kind, order)
		m.fx.uSize.value.set(w, l, 0)
		m.rotation.x = -Math.PI / 2
		return m
	}
	// 依序：砸擊預告、裂橋熔光、符文、換位落點
	for (const L of lanes) {
		L.threatM = decal(2.24, 8.4, 'threat', 5)
		L.threatM.position.set(L.x, TOP + 0.03, -0.4)
		L.crackM = decal(2.3, 5.2, 'crack', 4)
		L.crackM.position.set(L.x, TOP + 0.018, 0.3)
		L.runeM = decal(2.36, 2.36, 'rune', 6)
		L.runeM.position.set(L.x, TOP + 0.036, 1.3)
		L.planM = decal(1.7, 1.7, 'plan', 7)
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
			L.threatM.fx.uHot.value = L.target
			show(L.planM, L.plan)
			const ru = L.runeM.fx.uOn,
				cr = L.crackM.fx.uOn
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
		m.fx.uOn.value = on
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
