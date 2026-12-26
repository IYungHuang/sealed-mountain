// 特效池、殘影、鏡位混合、暗角與黑邊疊層
import { dress, fxMesh, fxTime as uTime, sparkMesh as makeSparks } from '../gfx/fx.js'
import { Afterimage } from './afterimage.js'
import { BossCine } from './core.js'
import { CameraLayer } from './camera/layer.js'
import { STRAIGHT } from './duel.js'
import { space } from './camera/space.js'
import { guardPicker, smashPicker } from './camera/shot.js'
import { Route } from './route.js'
import { DELIVERIES, holdAt } from './delivery.js'
import { Belt, FLY_SCALE, VESSELS } from './vessels.js'
import { ITEM_ACTS, ItemKit, ItemStage } from './itemActs/index.js'

BossCine.createStage = (THREE, env) => {
	'use strict'
	const { T, clamp, lerp, smooth } = BossCine
	// foes：場上的敵人（FoeActor），第一個是主角
	const { scene, camera, stageRig, heroes, foes } = env
	const foeOf = (id) => foes.find((a) => a.id === id) || foes[0]
	const GUARD_PICK = guardPicker()
	const SMASH_PICK = smashPicker()
	/** 正在畫的這一招用哪套對戰座標；不是在演招式時就是場景本身 */
	let view = STRAIGHT,
		mark = foes[0]
	/** 這一招打的是誰、從哪個方向；出招當下決定，演完都不變 */
	function frameOf(p) {
		if (!p.frame) {
			p.frame = p.foe ? foeOf(p.foe).frameFor(heroes[p.hero].home) : STRAIGHT
			if (p.frame.duel && p.post) p.post = { ...p.post, ...p.frame.into(p.post) }
			p.lens = p.frame.lens
		}
		return p.frame
	}
	const homeOf = (p) => frameOf(p).into(heroes[p.hero].home)
	/** 對戰座標裡對手的胸口 */
	const CHEST_AT = { y: 3.6, z: -4.2 }
	/** 這一招瞄著哪裡：對手的胸口（世界座標） */
	const aimOf = (p) => {
		const at = frameOf(p).spot({ x: 0, y: CHEST_AT.y, z: CHEST_AT.z })
		return stageRig.localToWorld(new THREE.Vector3(at.x, at.y, at.z))
	}
	/** 一個敵人現在的胸口（世界座標） */
	const chestOf = (id) => stageRig.localToWorld(chestIn(id))
	/** 同一個位置，舞台座標 */
	const chestIn = (id) => {
		const { look, at } = foeOf(id)
		return look.walks
			? new THREE.Vector3(at.x, look.chest + env.under(at.x, at.z), at.z)
			: new THREE.Vector3(0, CHEST_AT.y, CHEST_AT.z)
	}
	/** 從箭尖穿過胸口，再往後延伸到 z */
	const through = (from, to, z) => {
		const k = (z - from.z) / (CHEST_AT.z - from.z)
		return to.set(from.x * (1 - k), lerp(from.y, CHEST_AT.y, k), z)
	}
	/** 以這一招的座標與對象做一件事 */
	function within(p, fn) {
		const was = [view, mark]
		view = frameOf(p)
		mark = foeOf(p.foe)
		fn()
		;[view, mark] = was
	}
	const kindAt = (i) => (heroes[i] ? heroes[i].kind : i)
	const lift = env.lift
	/** 貼著地面或人身上的特效跟著那塊地升高；從武器射出的（夠高）已經是實際位置 */
	const upon = (o) => (o.y < 2 ? o.y + lift(o.x, o.z) : o.y)
	const fxRoot = new THREE.Group()
	stageRig.add(fxRoot)
	// 四人的代表色：餘燼紅、奧術青、葉綠、聖金；STAR_AT 是霸王身上的三個命中點
	const KIND_COL = [0xc9dcf0, 0xaaa6f7, 0xbcd98f, 0xffcf70],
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
		const m = fxMesh(arcGeo, 'slash', 24)
		fxRoot.add(m)
		return m
	})
	function slash(o0) {
		const o = view.fx(o0)
		const m = take(slashes),
			u = m.fx
		m.userData.age = o.age === undefined ? 70 : o.age
		m.userData.life = o.life || 420
		m.userData.sweep = o.sweep || 150
		m.userData.grow = o.grow || 0.12
		m.userData.size = o.size
		m.position.set(o.x, upon(o), o.z)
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
		const u = m.fx,
			k = d.age / d.life
		u.uHead.value = clamp(d.age / d.sweep, 0, 1) * 1.12
		u.uTail.value = lerp(-0.4, 1.25, smooth(0.28, 1, k))
		u.uFade.value = 1 - smooth(0.72, 1, k)
		const s = d.size * (1 + d.grow * k)
		m.scale.set(s * d.flip, s, s)
	}

	// ── 霸王斬波（位置由 lead 推算，不走壽命）──
	const waves = pool(3, () => {
		const m = fxMesh(arcGeo, 'slash', 23)
		const u = m.fx
		setCol(u.uCol, 0xc40f1c)
		setCol(u.uHot, 0xff7a48)
		u.uBody.value = 0.95
		u.uHead.value = 1.3
		u.uTail.value = -0.5
		fxRoot.add(m)
		return m
	})
	// ── 衝擊環 ──
	const ringGeo = new THREE.PlaneGeometry(2, 2)
	const rings = pool(14, () => {
		const m = fxMesh(ringGeo, 'shock', 22)
		fxRoot.add(m)
		return m
	})
	function ring(o0) {
		if (quiet && o0.z > -2) return
		const o = view.fx(o0)
		const m = take(rings),
			u = m.fx
		m.userData.age = o.age || 40
		m.userData.life = o.life || 520
		m.position.set(o.x, upon(o), o.z)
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
		m.fx.uK.value = 1 - Math.pow(1 - d.age / d.life, 2.2)
	}

	// ── 十字星芒（面向鏡頭）──
	const stars = pool(8, () => {
		const m = fxMesh(ringGeo, 'star', 40)
		fxRoot.add(m)
		return m
	})
	function star(o0) {
		if (quiet && o0.z > -2) return
		const o = view.fx(o0)
		const m = take(stars),
			u = m.fx
		m.userData.age = 25
		m.userData.life = o.life || 340
		m.position.set(o.x, upon(o), o.z)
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
		m.fx.uK.value = d.age / d.life
	}

	// ── 法術光束／光矢 ──
	const beams = pool(8, () => {
		const m = fxMesh(ringGeo, 'beam', 25)
		fxRoot.add(m)
		return m
	})
	function beam(a, b, color, thin) {
		if (quiet) return
		const m = take(beams),
			u = m.fx
		m.userData.age = 55
		m.userData.life = thin ? 380 : 560
		u.uA.value.copy(view.spot(a))
		u.uB.value.copy(view.spot(b))
		u.uW.value = thin ? 0.24 : 0.62
		u.uThin.value = thin ? 1 : 0
		setCol(u.uCol, color)
		m.visible = true
		updateStar(m, 0)
	}

	// ── 法師的三顆光點：蓄力時繞著杖頭逐顆亮起，放開後依序飛向霸王 ──
	const motes = pool(3, () => {
		const m = fxMesh(ringGeo, 'mote', 32)
		m.userData.lit = 0
		m.fx.uSeed.value = Math.random() * 9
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
			const u = m.fx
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
				to = frameOf(p).spot({ x: STAR_AT[i][0], y: STAR_AT[i][1], z: STAR_AT[i][2] })
			m.position.set(
				lerp(f.x, to.x, e) + [-0.7, 0.2, 0.8][i] * bow,
				lerp(f.y, to.y, e) + [0.5, 0.9, 0.2][i] * bow,
				lerp(f.z, to.z, e),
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
	const sparkMesh = makeSparks(sGeo, 30)
	sparkMesh.visible = true
	fxRoot.add(sparkMesh)
	let sNext = 0
	const tmpC = new THREE.Color()
	function sparks(o0) {
		const o = view.fx(o0)
		const y0 = upon(o),
			n = o.count || 40,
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
				y0 + (Math.random() - 0.5) * (o.spread || 0.2),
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

	// ── 殘影（afterimage.js） ──
	const ghosts = []
	/** 換角色時先拿掉舊模型的殘影 */
	function dropHero(i) {
		itemStage?.stopSeat(i)
		heroes[i].skinned = null
		heroReact[i] = null
		for (let n = ghosts.length - 1; n >= 0; n--)
			if (ghosts[n].userData.hero === i) {
				const g = ghosts[n]
				scene.remove(g)
				g.dispose()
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
			const g = new Afterimage(v.body, i)
			scene.add(g)
			ghosts.push(g)
		}
	}
	function ghost(i, color, life, alpha) {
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
		best.userData.age = 0
		best.userData.life = life || 300
		best.userData.a = alpha || 0.9
		best.freeze((uCol) => setCol(uCol, color))
	}
	const lastGhost = heroes.map(() => -999)
	function trail(i, color, gap, life, alpha) {
		const now = uTime.value * 1000
		if (now - lastGhost[i] < gap) return
		lastGhost[i] = now
		ghost(i, color, life, alpha)
	}

	// ── 全螢幕疊層：暗角、黑邊、閃光、俯衝速度線 ──
	const ovU = env.overlay

	/** 首次觸發不卡：舞台與介面上的東西（連同隱藏的）先畫過一次 */
	function warm(roots, render) {
		const was = []
		for (const root of [...roots, ...ghosts])
			root.traverse((o) => {
				was.push([o, o.visible])
				o.visible = true
			})
		render()
		for (const [o, v] of was) o.visible = v
	}

	let flash = 0,
		shake = 0,
		thud = 0,
		punch = 0,
		defW = 0,
		vig = 0,
		blow = { side: 0, stop: 0 },
		shakeT = 0,
		busy = false
	// ── 蓄力光：掛在指尖、弓弦或錘頭，按住越久越亮，分段蓄力一段跳一級 ──
	const glows = pool(4, () => {
		const m = fxMesh(ringGeo, 'mote', 32)
		m.fx.uSeed.value = Math.random() * 9
		m.userData.lit = 0
		fxRoot.add(m)
		return m
	})
	function stepGlow(m, p, dv) {
		const kind = BossCine.kindOf(p),
			pat = BossCine.patternOf(kind, p.card),
			u = m.fx,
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
				const rock = fxMesh(rockGeo, 'rock', 21)
				const tail = fxMesh(ringGeo, 'comet', 20)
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
				tu = t.fx,
				fr = frameOf(p),
				size = to[3] * (fr.duel ? 0.62 : 1),
				end = fr.spot({ x: to[0], y: to[1], z: to[2] }),
				top = fr.out({ x: fx, y: fy, z: fz })
			m.position.set(lerp(top.x, end.x, e), lerp(top.y, end.y, e), lerp(top.z, end.z, e))
			m.scale.setScalar(size)
			m.rotation.set(uTime.value * 7 + i, uTime.value * 4, i)
			tu.uA.value.set(m.position.x, m.position.y, m.position.z)
			const back = Math.max(0, e - 0.42)
			tu.uB.value.set(lerp(top.x, end.x, back), lerp(top.y, end.y, back), lerp(top.z, end.z, back))
			tu.uW.value = size * 1.5
			setCol(m.fx.uCol, i === 1 ? 0xa77dff : KIND_COL[1])
			setCol(tu.uCol, i === 1 ? 0xa77dff : KIND_COL[1])
			m.visible = t.visible = true
		})
	}

	// ── 天槌：直接取聖騎士模型手上那把錘，放大成光錘 ──
	const hammer = fxMesh(ringGeo, 'hammer', 21)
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
	const UP = new THREE.Vector3(0, 1, 0),
		yawQ = new THREE.Quaternion()
	const HAMMER_FLY = 420,
		HAMMER_STAY = 460,
		HAMMER_END = -0.7
	function hammerPivot(home) {
		return { x: home.x * 0.2, y: 3.9, z: -0.1 }
	}
	function hammerHit(home) {
		const o = hammerPivot(home),
			f = hammer.userData.face
		if (!f || view.duel) return { x: o.x, y: CHEST.y, z: CHEST.z }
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
		const fr = frameOf(p),
			o = hammerPivot(homeOf(p)),
			at = fr.out(o)
		// 對手不高：支點放低、多掄一點，錘頭才落在他身上
		hammer.position.set(at.x, fr.duel ? 1.3 : o.y, at.z)
		hammer.rotation.set(
			lerp(0.9, fr.duel ? HAMMER_END - 0.55 : HAMMER_END, e) + rise,
			hammer.userData.spin,
			0,
		)
		if (fr.duel) hammer.quaternion.premultiply(yawQ.setFromAxisAngle(UP, fr.yaw))
		hammer.scale.setScalar(3.9 / hammer.userData.tall)
		hammer.fx.uK.value = gone
		setCol(hammer.fx.uCol, KIND_COL[3])
		hammer.visible = true
	}

	// ── 煙：會長大、會飄的雲團，壓在英雄腳邊與身後 ──
	const smokes = pool(18, () => {
		const m = fxMesh(ringGeo, 'smoke', 19)
		fxRoot.add(m)
		return m
	})
	function smoke(o0) {
		if (quiet) return
		const o = view.fx(o0)
		const m = take(smokes),
			d = m.userData,
			u = m.fx
		d.age = 0
		d.life = (o.life || 1100) * (0.8 + Math.random() * 0.4)
		d.size = o.size * (0.8 + Math.random() * 0.4)
		d.vx = o.vx || 0
		d.vy = o.vy === undefined ? 0.35 : o.vy
		d.vz = o.vz || 0
		m.position.set(o.x, upon(o), o.z)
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
		m.fx.uK.value = k
		m.fx.uSize.value = d.size * (0.45 + 0.75 * (1 - Math.pow(1 - k, 3)))
	}

	// ── 冰霜：結晶紋從落點長出去，停一下再化掉 ──
	const frosts = pool(3, () => {
		const m = fxMesh(ringGeo, 'frost', 17)
		fxRoot.add(m)
		return m
	})
	function frost(o0) {
		if (quiet) return
		const o = view.fx(o0)
		const m = take(frosts)
		m.userData.age = 0
		m.userData.life = o.life || 1300
		m.position.set(o.x, upon(o), o.z)
		m.rotation.set(-Math.PI / 2, 0, 0)
		m.scale.setScalar(o.size)
		setCol(m.fx.uCol, 0x9fe4ff)
		m.fx.uSeed.value = Math.random() * 20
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
			u = m.fx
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

	// ── 施放元素：瓶罐或法術離手、飛過去、落地；反應一個接一個炸 ──
	const CHAIN_MS = 150,
		GRAB_MS = 70 // 從腰上移到手上，越遠越久
	const { vessels } = env
	const orbs = pool(4, () => {
		const m = fxMesh(ringGeo, 'mote', 32)
		fxRoot.add(m)
		return m
	})
	const pours = []
	/**
	 * o：{ seat（-1 是不用拋）, via, x, z, foe（打在誰身上）, color, element, reactions, onRelease }
	 * land(第幾步)：0 落地，之後每個反應一次
	 */
	function pour(o, land) {
		const v = heroes[o.seat],
			way = v && DELIVERIES[o.via],
			// 沒有專用動作的人（模型沒載到、舊快取）用投擲的時間
			move = way && (BossCine.moveOf(v.kind, way.move) || BossCine.moveOf(v.kind, 'throw'))
		pours.push({
			o,
			land,
			way,
			move,
			t: 0,
			step: 0,
			/** 落地的時刻；離手那一刻才知道飛多久 */
			lands: way ? Infinity : o.delay || 0,
			from: null,
			flask: way && way.vessel && v.belt ? v.belt.take(o.element) : null,
			at: new THREE.Vector3(),
			was: new THREE.Vector3(),
			tilt: null,
		})
		if (move) heroReact[o.seat] = { kind: 'Toss', t: 0, dir: 1, from: null, to: o, move }
	}
	/** 目標在哪（舞台座標）；會走的敵人每幀更新 */
	function goalOf(o) {
		return o.foe
			? chestIn(o.foe)
			: new THREE.Vector3(o.x, (o.body ? 1.1 : 0.45) + lift(o.x, o.z), o.z)
	}
	/** 敵人頭頂高度（迷菇粉炸在頭頂）：有 Head 骨頭就用骨頭，否則依模型身高估算 */
	function headAt(id) {
		const a = foeOf(id)
		const sk = a?.skinned?.skeleton
		const head = sk && sk.bones.find((b) => b.name === 'Head')
		if (head) {
			head.updateWorldMatrix(true, false)
			const pt = new THREE.Vector3().setFromMatrixPosition(head.matrixWorld)
			stageRig.worldToLocal(pt)
			return { x: pt.x, y: pt.y - (pt.y < 2 ? lift(pt.x, pt.z) : 0), z: pt.z + 0.2 }
		}
		const c = chestIn(id)
		const top = a.look.walks ? a.look.height * 0.86 + env.under(a.at.x, a.at.z) : c.y + 1.8
		return { x: c.x, y: Math.max(c.y + 0.7, top), z: c.z + 0.25 }
	}
	const itemStage = new ItemStage({
		kit: env.itemKit || new ItemKit(null),
		heroes,
		stageRig,
		bodyAt,
		headAt,
		ring,
		sparks,
		smoke,
		glowFoe: (id, amount, color) => foeOf(id).glow(amount, color),
	})
	/** 打在身上：濺在胸口。y 低於 2 的特效會自己加上地面高度 */
	function bodyAt(id) {
		const c = chestIn(id)
		return { x: c.x, y: c.y - (c.y < 2 ? lift(c.x, c.z) : 0), z: c.z + 0.3 }
	}
	function splashOn(id, element, color) {
		const at = bodyAt(id)
		ring({ ...at, size: 1.3, color, life: 420 })
		star({ ...at, size: 1.9, color, life: 240 })
		sparks({
			...at,
			count: 44,
			speed: element === 'ice' ? 4 : 3.4,
			dy: element === 'fire' ? 2.6 : 0.6,
			color,
			life: 0.7,
			size: 0.034,
			spread: 0.7,
		})
		foeOf(id).glow(0.45, color)
	}
	function splash({ x, z, element, color, body }) {
		const at = { x, y: body ? 1.1 : 0.42, z }
		ring({ ...at, size: body ? 1 : 1.7, color, ground: !body, life: 480 })
		sparks({
			...at,
			count: element === 'fire' ? 46 : 30,
			speed: element === 'ice' ? 3.4 : 2.8,
			dy: 2.6,
			color,
			life: 0.6,
			size: element === 'ice' ? 0.03 : 0.024,
			spread: 1.1,
		})
		if (element === 'ice' && !body) frost({ ...at, y: 0.4, size: 1.7, life: 900 })
	}
	/** 會炸的反應各自的顏色與力道，見 react */
	const BLASTS = {
		blast: {
			flash: 7.5,
			glow: 0xffa040,
			core: 0xfff0c8,
			wave: 0xff8a34,
			rim: 0xffc070,
			spark: 0xffa94a,
			fire: [0xffb347, 0xff7a1c],
			smoke: 0x4a3028,
			shake: 1.2,
		},
		// 毒氣：先亮一下黃綠，火從底下翻上來
		burst: {
			flash: 6.2,
			glow: 0xd8d850,
			core: 0xfcffd0,
			wave: 0xc9cc3c,
			rim: 0xffc25a,
			spark: 0xe6d24a,
			fire: [0xd9c93a, 0xff8a2c],
			smoke: 0x4c5230,
			shake: 1,
		},
	}
	function explode(look, { x, z, r }, up) {
		const at = { x, y: 0.5 + up, z },
			ground = !up
		star({ x, y: 1.3 + up, z, size: look.flash, color: look.glow, life: 460 })
		star({ x, y: 1.1 + up, z, size: 4, color: look.core, life: 240, rot: 0.8 })
		ring({ ...at, size: r + 2.6, color: look.wave, ground, life: 640 })
		ring({ x, y: 1 + up, z, size: r + 1.2, color: look.rim, life: 380 })
		sparks({
			...at,
			count: 110,
			speed: 9,
			dy: 5.5,
			color: look.spark,
			life: 0.95,
			size: 0.045,
			spread: 1.4,
		})
		// 先是一團火，往上翻成黑煙
		for (let i = 0; i < 8; i++) {
			const a = i * 2.4 + x,
				hot = i < 5,
				d = hot ? 0.75 : 0.4
			smoke({
				x: x + Math.cos(a) * d,
				y: up + (hot ? 0.7 + (i % 3) * 0.35 : 1.5),
				z: z + Math.sin(a) * d,
				size: hot ? 2.1 : 2.5,
				color: hot ? look.fire[i % 2] : look.smoke,
				vx: Math.cos(a) * 1.8,
				vy: hot ? 1.8 : 2.8,
				vz: Math.sin(a) * 1.8,
				life: hot ? 620 : 1500,
			})
		}
		shake = Math.max(shake, look.shake)
	}
	/** up：比地面高多少；炸在身上就在胸口 */
	function react({ type, x, z, r }, up = 0) {
		const at = { x, y: 0.5 + up, z },
			ground = !up
		if (BLASTS[type]) explode(BLASTS[type], { x, z, r }, up)
		else if (type === 'bloom') {
			// 喝到水：碎土被頂開，嫩芽往上竄
			sparks({
				...at,
				count: 46,
				speed: 2.4,
				dy: 4.2,
				color: 0xa9c766,
				life: 1,
				size: 0.038,
				spread: r,
			})
			sparks({
				...at,
				count: 26,
				speed: 3,
				dy: 2.4,
				color: 0x7a6448,
				life: 0.7,
				size: 0.045,
				spread: r * 0.7,
			})
			for (let i = 0; i < 5; i++) {
				const a = i * 1.26 + z
				smoke({
					x: x + Math.cos(a) * r * 0.6,
					y: 0.35 + up,
					z: z + Math.sin(a) * r * 0.6,
					size: 1.1,
					color: 0x6a5c44,
					vy: 0.7,
					life: 900,
				})
			}
		} else if (type === 'flare' || type === 'wildfire') {
			// 油倒進火裡：火舌往上竄，沒有衝擊波
			star({ x, y: 1.2 + up, z, size: 3.4, color: 0xffa040, life: 320 })
			sparks({
				...at,
				count: 70,
				speed: 3,
				dy: 7,
				color: 0xffa94a,
				life: 1.1,
				size: 0.04,
				spread: r,
			})
			for (let i = 0; i < 5; i++) {
				const a = i * 1.26 + x
				smoke({
					x: x + Math.cos(a) * r * 0.5,
					y: 0.8 + up,
					z: z + Math.sin(a) * r * 0.5,
					size: 1.7,
					color: i % 2 ? 0xff7a1c : 0xffb347,
					vy: 3.4,
					life: 560,
				})
			}
		} else if (type === 'squall') {
			// 冰屑被整片掀起來，打著轉往外撒
			frost({ ...at, y: 0.42 + up, size: r + 0.5, life: 700 })
			for (let i = 0; i < 10; i++) {
				const a = i * 0.63 + x,
					d = r * (0.35 + (i % 3) * 0.25)
				smoke({
					x: x + Math.cos(a) * d,
					y: 0.5 + up + (i % 4) * 0.45,
					z: z + Math.sin(a) * d,
					size: 1.7,
					color: i % 3 ? 0xcfeaf5 : 0x9fc8dc,
					vx: -Math.sin(a) * 2.4,
					vy: 0.7,
					vz: Math.cos(a) * 2.4,
					life: 950,
				})
			}
			for (const lift of [0.4, 1.1, 1.8])
				sparks({
					...at,
					y: lift + up,
					count: 34,
					speed: 4.6,
					dy: 1.1,
					color: 0xe2f7ff,
					life: 0.9,
					size: 0.032,
					spread: r,
				})
		} else if (type === 'freeze') {
			// 結霜的圓片是貼地的；凍在身上就由寒氣和冰屑包住
			if (ground) frost({ ...at, y: 0.42, size: r + 0.6, life: 1300 })
			else {
				ring({ ...at, size: r + 0.8, color: 0xc8f4ff, life: 520 })
				star({ ...at, size: 3.6, color: 0xd8f8ff, life: 300 })
				for (let i = 0; i < 7; i++)
					smoke({
						x: x + Math.cos(i * 0.9) * r * 0.7,
						y: at.y + Math.sin(i * 0.9) * r * 0.7,
						z,
						size: 1.5,
						color: 0xbfe8f6,
						vy: -0.4,
						life: 1100,
					})
			}
			sparks({ ...at, count: 40, speed: 3, dy: 1.6, color: 0xc8f4ff, life: 0.7, spread: 1.6 })
		} else
			for (let i = 0; i < 4; i++) {
				const a = i * 1.7
				smoke({
					x: x + Math.cos(a) * 0.6,
					y: 0.6 + up,
					z: z + Math.sin(a) * 0.6,
					size: 1.4,
					color: 0xaebccb,
					vy: 1.3,
					life: 1200,
				})
			}
	}
	const SPIN = new THREE.Quaternion(),
		AXIS = new THREE.Vector3()
	/** 骨架這一幀算完之後才呼叫，手上的東西才貼得住 */
	function stepPours(dv) {
		for (const m of orbs) m.visible = false
		for (let n = pours.length - 1; n >= 0; n--) {
			const p = pours[n],
				{ o, way, flask } = p
			p.t += dv
			if (way && p.step === 0) stepFlight(p, orbs[n % orbs.length], dv)
			while (p.step <= o.reactions.length && p.t >= p.lands + p.step * CHAIN_MS) {
				const e = o.reactions[p.step - 1],
					body = o.foe && bodyAt(o.foe)
				if (!e) {
					if (flask) {
						flask.state = 'gone'
						const back = p.at.clone().sub(p.from).normalize().multiplyScalar(-6)
						vessels.smash(o.element, body || { x: o.x, y: 0.5, z: o.z }, back)
					}
					// 風只是把本來就在的東西捲過來，沒有新的潑濺
					if (o.via !== 'gust') body ? splashOn(o.foe, o.element, o.color) : splash(o)
				} else if (body) react({ ...e, x: body.x, z: body.z }, Math.max(0.1, body.y - 0.9))
				else react(e, o.body ? 0.5 : 0)
				p.land(p.step++)
			}
			if (p.step > o.reactions.length) pours.splice(n, 1)
		}
	}
	/** 從拿到手上到落地之前 */
	function stepFlight(p, orb, dv) {
		const { o, way, move, flask } = p,
			release = move.release * 1000,
			grab = move.grab * 1000
		p.was.copy(p.at)
		if (p.t < release || !p.from) {
			if (!muzzle(o.seat, v3c, holdAt(move, p.t / 1000))) {
				const { home } = heroes[o.seat]
				v3c.set(home.x, 2.1 + home.y, home.z)
			}
			p.at.copy(v3c)
			if (flask && p.t >= grab) {
				if (flask.state === 'pick') {
					flask.state = 'hand'
					p.picked = flask.mesh.position.clone()
					p.reach = GRAB_MS + 200 * p.picked.distanceTo(v3c)
				}
				const k = smooth(0, p.reach || GRAB_MS, p.t - grab)
				flask.hang(p.picked ? v3c.clone().lerp(p.picked, 1 - k) : v3c, dv / 1000)
			}
			if (p.t >= release) {
				p.from = p.at.clone()
				p.lands = p.t + way.flight(p.from.distanceTo(goalOf(o)))
				if (flask) {
					flask.state = 'air'
					p.tilt = flask.mesh.quaternion.clone()
				}
				if (o.onRelease) o.onRelease()
			}
		} else {
			const to = goalOf(o),
				k = clamp(1 - (p.lands - p.t) / way.flight(p.from.distanceTo(to)), 0, 1)
			way.place(p.at, p.from, to, k)
			if (flask) {
				// 往前翻滾
				AXIS.set(to.z - p.from.z, 0, p.from.x - to.x).normalize()
				flask.mesh.position.copy(p.at)
				flask.mesh.scale.setScalar(lerp(1, FLY_SCALE, smooth(0, 0.35, k)))
				flask.mesh.quaternion
					.copy(p.tilt)
					.premultiply(SPIN.setFromAxisAngle(AXIS, (p.t - release) * 0.011))
				if (dv > 0) {
					const { x, y, z } = p.at
					VESSELS[o.element].trail({ x, y: y < 2 ? y - lift(x, z) : y, z }, { sparks, smoke })
				}
			}
		}
		if (flask) return
		// 法術：先在掌心聚起來，離手後拖著尾巴
		const { at } = p
		orb.position.copy(at)
		orb.fx.uLit.value = clamp((p.t - release * 0.35) / (release * 0.5), 0, 1)
		orb.fx.uSize.value = p.from ? 0.62 : 0.5
		setCol(orb.fx.uCol, o.color)
		orb.visible = true
		if (dv > 0 && p.t > release * 0.35)
			sparks({
				x: at.x,
				y: Math.max(2, at.y),
				z: at.z,
				count: p.from ? 4 : 1,
				speed: 0.6,
				color: o.color,
				life: p.from ? 0.45 : 0.3,
				size: 0.022,
				spread: p.from ? 0.12 : 0.3,
			})
	}

	const brandT = {}
	/** 箭尖在哪（舞台座標，低於 2 的部分不含地面高度）；沒有弓就回傳 null */
	/** 兵器帶著元素時冒在哪：搭著箭就是箭尖，其餘在刃上 */
	const edgeAt = (i) => {
		const at = arrowTip(i)
		if (at) return at
		const tip = new THREE.Vector3(),
			blade = heroes[i]?.dresser?.weapon()
		// 手上的兵器自己知道尖端在哪
		if (blade) return toStage(blade.tipWorld(tip))
		return muzzle(i, tip) ? tip : null
	}
	function arrowTip(i) {
		if (shotOf(i)) return null
		const v = heroes[i],
			sk = v && v.skinned && v.skinned.skeleton,
			bone = (n) => sk && sk.bones.find((b) => b.name === n),
			hand = bone('HandL'),
			tail = bone('Arrow')
		if (!hand || !tail) return null
		const tip = new THREE.Vector3().setFromMatrixPosition(hand.matrixWorld),
			dir = tip.clone().sub(v3c.setFromMatrixPosition(tail.matrixWorld))
		if (dir.length() > 0.1) tip.addScaledVector(dir.normalize(), 0.42)
		stageRig.worldToLocal(tip)
		return { x: tip.x, y: tip.y - (tip.y < 2 ? lift(tip.x, tip.z) : 0), z: tip.z }
	}
	/** 世界座標換到舞台；正在演招式時再換回這一招的座標 */
	function toStage(p) {
		stageRig.worldToLocal(p)
		return view.duel ? p.copy(view.into(p)) : p
	}
	/** 光束起點：直接取杖頭、弓握把的骨頭位置（舞台座標） */
	/** 換了拿法的武器：火光什麼顏色、離手那一下多了什麼。沒列的照英雄原本的 */
	const SHOTS = {
		gun: {
			col: 0xffc48a,
			loose(at) {
				star({ x: at.x, y: at.y, z: at.z, size: 1.15, color: 0xffe2b0, life: 110, rot: 0.785 })
				star({ x: at.x, y: at.y, z: at.z, size: 0.6, color: 0xffffff, life: 70 })
				sparks({
					x: at.x,
					y: at.y,
					z: at.z,
					count: 22,
					speed: 7,
					color: 0xffa860,
					life: 0.22,
					size: 0.018,
					dz: -7,
				})
				for (const n of [0, 1, 2])
					smoke({
						x: at.x,
						y: at.y + n * 0.04,
						z: at.z - n * 0.16,
						size: 0.34 + n * 0.12,
						vx: (n - 1) * 0.25,
						vy: 0.4,
						vz: -0.5 - n * 0.3,
						color: 0x8d8880,
						life: 800,
					})
			},
		},
	}
	const shotOf = (i) => SHOTS[heroes[i]?.dresser?.handling()] || null
	const colOf = (i, kind) => shotOf(i)?.col ?? KIND_COL[kind]
	/** 弓手的起點：箭從弓上出去，槍從槍口出去，順便冒火光。拿不到位置就用 or */
	function looseFrom(i, to, or) {
		if (!muzzle(i, to)) to.set(or.x, or.y, or.z)
		shotOf(i)?.loose(to)
	}
	function muzzle(i, to, at) {
		if (!at && shotOf(i)) {
			toStage(heroes[i].dresser.weapon().tipWorld(to))
			return true
		}
		const tip = at || BossCine.moveOf(kindAt(i), 'tip'),
			sk = tip && heroes[i].skinned && heroes[i].skinned.skeleton
		const bone = sk && sk.bones.find((b) => b.name === tip[0])
		if (!bone) return false
		bone.updateWorldMatrix(true, false)
		to.set(0, tip[1], 0).applyMatrix4(bone.matrixWorld)
		toStage(to)
		return true
	}
	// 命中當下骨架還停在前一幀；遠程要等動作貼到接觸格，下一幀才開火
	const late = []
	/** 普攻每一下：形狀、顏色依角色，完美只加強度，不換色 */
	function basicFx(p, i) {
		const kind = BossCine.kindOf(p),
			home = homeOf(p),
			g = BossCine.gradeAt(p, i),
			perfect = g === 'perfect',
			miss = g === 'miss'
		const col = colOf(p.hero, kind),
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
			looseFrom(p.hero, v3a, { x: home.x, y: 1.8, z: home.z - 0.7 })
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
		rock(miss ? 0.1 : (last ? 0.5 : 0.28) * pow)
		if (seen(p)) {
			if (kind === 3) thud = Math.max(thud, miss ? 0.4 : i ? 1.6 : 0.9)
			else shake = Math.max(shake, (kind === 0 ? 0.45 : 0.22) * pow)
		}
	}
	/** 騎士四招：鋼白刀光加餘燼，弧面順著劍走過的平面（直劈立著、橫掃躺平）。完美只加強度 */
	function knightFx(p, i) {
		const home = homeOf(p),
			hp = BossCine.heroPose(p, home).pos,
			g = BossCine.gradeAt(p, i),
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
			rock(0.62 * pow)
			if (seen(p)) {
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
			rock(0.22 * pow)
			if (seen(p)) shake = Math.max(shake, 0.4 * pow)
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
			rock(0.7 * pow)
			if (seen(p)) thud = Math.max(thud, 2.4 * pow)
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
			rock(0.1)
			if (seen(p)) thud = Math.max(thud, 1.3 * pow)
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
			rock(0.28 * pow)
			if (seen(p)) shake = Math.max(shake, 0.8 * pow)
		}
	}
	/** 三人共用的讀數：評價、強弱、站位 */
	function actInfo(p, i) {
		const g = BossCine.gradeAt(p, i),
			home = homeOf(p),
			kind = BossCine.kindOf(p)
		return {
			home,
			hp: BossCine.heroPose(p, home).pos,
			perfect: g === 'perfect',
			miss: g === 'miss',
			pow: g === 'miss' ? 0.6 : g === 'perfect' ? 1.25 : 1,
			col: colOf(p.hero, kind),
			x: home.x * 0.45,
			last: i === BossCine.beatsOf(p).length - 1,
		}
	}
	/** 推挨打的那一個一把。a：原地後仰的幅度；方向與頂住多久由當下這一拍決定 */
	function rock(a) {
		mark.rock(a, blow.side, blow.stop)
	}
	/** 這一招佔著我的畫面才晃鏡頭；自己在走位或選招時，隊友的命中不可以動到畫面 */
	function seen(p) {
		return p.cam && (p.own || !busy)
	}
	function kick(p, r, s, t) {
		rock(r)
		if (seen(p)) {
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
			if (seen(p) && perfect) flash = 0.08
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
		looseFrom(p.hero, v3a, { x: home.x, y: 1.8, z: home.z - 0.7 })
		if (p.card === 'power') {
			// 一箭貫穿：箭身亮白、風壓環沿路張開、霸王身後噴出去
			through(v3a, v3b, -9)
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
					x: lerp(v3a.x, v3b.x, k),
					y: lerp(v3a.y, v3b.y, k),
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
			if (seen(p) && perfect) flash = 0.07
		} else if (p.card === 'smash') {
			const at = [
				[-0.45, 3.9, -3.9],
				[0.45, 3.7, -3.9],
				[0, 3.4, -3.7],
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
			if (seen(p) && perfect) flash = 0.08
		} else if (p.card === 'smash') {
			const at = hammerHit(homeOf(p))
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
			if (seen(p) && perfect) flash = 0.1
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
		within(p, () => {
			aimBlow(p, i)
			if (fx) fx(p, i)
			else basicFx(p, i)
			quiet = false
			landBlow(p, i)
		})
	}
	/** 連擊左右交替推，最後一下正面推開 */
	function aimBlow(p, i) {
		const last = i === BossCine.beatsOf(p).length - 1,
			out = homeOf(p).x > 0 ? -1 : 1
		blow.stop = BossCine.holdOf(p, i)
		blow.side = (last ? 0.3 : i % 2 ? -0.75 : 0.75) * out
	}
	function landBlow(p, i) {
		const heft = BossCine.heftOf(p, i)
		// 推的是石柱，不是霸王
		if (heft && p.style !== 'shove') {
			mark.glow(0.55 + heft * 0.4, KIND_COL[BossCine.kindOf(p)])
			if (seen(p) && heft > 0.4) punch = Math.max(punch, heft * 0.6)
		}
		blow.stop = blow.side = 0
	}
	/** 打到之後才按準：補上那一下的力道 */
	function onLate(p) {
		blow.stop = 0
		within(p, () => {
			rock(0.25)
			mark.glow(0.9)
		})
		if (seen(p)) punch = Math.max(punch, 0.4)
	}
	/** 每一拍判定的回饋，落在霸王身上，不蓋住英雄 */
	function onTick(grade) {
		if (grade !== 'perfect') return
		const h = env.mySeat(),
			p = env.own(),
			kind = kindAt(h)
		if (!p) return
		within(p, () =>
			star({
				x: homeOf(p).x * 0.45,
				y: 3.0,
				z: -3.6,
				size: 1.0,
				color: KIND_COL[kind],
				life: 220,
				rot: 0.785,
			}),
		)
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
		else plainHit(p)
		if (seen(p)) {
			shake = Math.max(shake, p.grade === 'perfect' ? 1 : p.grade === 'miss' ? 0.2 : 0.5)
			if (p.grade === 'perfect') flash = 0.14
		}
	}
	function plainHit(p) {
		within(p, () => {
			aimBlow(p, 0)
			impactFx(p)
			landBlow(p, 0)
		})
	}
	function impactFx(p) {
		const home = homeOf(p),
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
		if (p.style !== 'shove') rock(miss ? 0.12 : perfect ? 0.6 : 0.32)
	}
	/** 防守時對上誰：{ key 第幾次出手, frame } */
	let guard = null
	let parryNo = 0,
		tilt = 0,
		near = 0,
		nearAt = -1
	/** 格擋：接觸點的火花、環與鏡頭反應依角色；last：這一輪最後一刀，鏡頭繞近銜接反擊 */
	function onParry(last) {
		view = guard ? guard.frame : STRAIGHT
		parryFx(last)
		view = STRAIGHT
	}
	function parryFx(last) {
		parryNo += 1
		const seat = env.mySeat(),
			h = heroes[seat] || heroes[0],
			kind = kindAt(seat),
			side = parryNo % 2 ? 1 : -1,
			big = last ? 1.35 : 1,
			at0 = view.into(h.home)
		const at = BossCine.moveOf(kind, 'parryAt')[parryNo % 2],
			x = at0.x * 0.94 + at[0],
			y = at[1],
			z = at0.z - 0.95,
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
				x: at0.x,
				y: 0.43,
				z: at0.z - 0.3,
				size: 2.6 * big,
				color: col,
				life: 560,
				ground: true,
			})
			star({ x, y: y - 0.3, z: z - 0.1, size: 1.1 * big, life: 240, color: 0xffe7a8 })
			sparks({
				x: at0.x,
				y: 0.6,
				z: at0.z - 0.5,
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
	/** id：砸到誰 */
	function onRubble(big, id) {
		const foe = foeOf(id)
		within({ foe: foe.id, hero: 0, frame: foe.frameFor({ x: foe.at.x, z: foe.at.z + 4 }) }, () =>
			rubble(big),
		)
	}
	function rubble(big) {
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
		rock(0.8)
		shake = Math.max(shake, 1.3)
	}
	/** 進入下一階段：胸口炸開兩圈衝擊，整座橋揚起餘燼 */
	function onStage(n) {
		const col = n > 1 ? 0xff3a1a : 0xff8a3a
		for (const [size, life] of [
			[5, 700],
			[8, 1100],
		])
			ring({ x: 0, y: CHEST.y, z: CHEST.z, size, color: col, life })
		star({ x: 0, y: CHEST.y + 1.4, z: CHEST.z + 0.4, size: 4.2, color: col, life: 620 })
		for (const z of [-1, 2.5, 6])
			sparks({ x: 0, y: 0.5, z, count: 60, speed: 2.4, dy: 5, color: col, life: 1.3, spread: 3 })
		rock(0.7)
		shake = Math.max(shake, 2)
	}
	/** 重擊蓄力：金光往杖上收攏，和一般的紅光分得開；只能格擋 */
	function onHeavy(id) {
		const o = foeOf(id).omenAt()
		star({ ...o, color: 0xffd060, life: 520, rot: 0.8 })
		ring({ ...o, z: o.z - 0.1, size: o.size * 0.89, color: 0xffd060, life: 520 })
	}
	/** 出刀閃光：看到才是真刀 */
	function onGleam(i, id) {
		star({
			...foeOf(id).gleamAt(i),
			color: 0xff6a4a,
			life: 260,
			rot: 0.4,
		})
	}
	/** 輪到他揮我：身上亮一下，接著就切到格擋鏡頭 */
	function onLead(id) {
		star({ ...foeOf(id).gleamAt(0), color: 0xffd9a0, life: 300, rot: 0.2 })
	}
	/** 餘波：從赫蘭腳下推出一圈，掃過整座橋；站在範圍外的人看得出為什麼也會挨打 */
	function onSweep(boss) {
		for (const [size, life] of [
			[13, 620],
			[18, 820],
		])
			ring({ x: boss.x, y: 0.46, z: boss.z, size, color: 0xff7a3a, ground: true, life })
		for (const z of [2, 5, 8])
			sparks({
				x: 0,
				y: 0.45,
				z,
				count: 26,
				speed: 2,
				dy: 1.6,
				color: 0xff7a3a,
				life: 0.5,
				spread: 2.8,
			})
		thud = Math.max(thud, 1.8)
	}
	/** 一段攻擊落地：沿著實際範圍炸開，沒站在裡面的人也看得出打到哪 */
	function onLand(shapes, boss, spots) {
		const hot = 0xff4a22
		const burst = (x, z, size, n) => {
			ring({ x, y: 0.44, z, size, color: hot, ground: true, life: 620 })
			sparks({
				x,
				y: 0.6,
				z,
				count: n,
				speed: 5,
				dy: 3.5,
				color: hot,
				life: 0.7,
				spread: size * 0.8,
			})
		}
		for (const s of shapes) {
			if (s.type === 'disc') burst(s.x, s.z, s.r * 1.15, 70)
			else if (s.type === 'slab') {
				// 長的那一邊排開幾處，整塊地才都有揚塵
				const wide = s.hx > s.hz,
					n = Math.max(1, Math.round(Math.max(s.hx, s.hz) / 1.8)),
					small = Math.min(s.hx, s.hz)
				for (let i = 0; i < n; i++) {
					const k = n > 1 ? ((i / (n - 1)) * 2 - 1) * (Math.max(s.hx, s.hz) - small * 0.6) : 0
					burst(s.x + (wide ? k : 0), s.z + (wide ? 0 : k), small * 1.1, Math.round(90 / n))
				}
			} else if (s.type === 'beam')
				for (const d of [4.4, 7.6, 10.8])
					burst(boss.x + Math.sin(s.angle) * d, boss.z + Math.cos(s.angle) * d, s.half * 1.4, 34)
			else if (s.type === 'ring' && s.to < 20)
				for (const a of [-0.36, 0, 0.36]) {
					const d = Math.max(3.9, (s.from + s.to) / 2)
					burst(boss.x + Math.sin(a) * d, boss.z + Math.cos(a) * d, 2, 26)
				}
			else if (s.type === 'mark' && spots[s.uid]) burst(spots[s.uid].x, spots[s.uid].z, 1.6, 60)
		}
		// 震多重由出手的那個決定，見 impact.js
		thud = Math.max(thud, 0.4)
	}
	// ── 石雨：每一段各落一批，散在範圍裡；拖拽：鎖鏈從赫蘭手上甩向被點名的人 ──
	const RAIN_FLY = 520,
		RAIN_EACH = 4
	const rain = pool(RAIN_EACH, () => {
		const m = fxMesh(rockGeo, 'rock', 21)
		setCol(m.fx.uCol, 0xff5a26)
		m.fx.uSeed.value = Math.random() * 9
		fxRoot.add(m)
		return m
	})
	function stepRain(D) {
		const i = D && D.id === 'rain' ? D.hits.findIndex((h) => h > D.el) : -1,
			left = i < 0 ? 0 : D.hits[i] - D.el,
			on = i >= 0 && left < RAIN_FLY
		rain.forEach((m, n) => {
			m.visible = on
			if (!on) return
			const far = n === RAIN_EACH - 1, // 最後一顆砸在橋的後段
				a = (n * 2.1 + i * 1.3) % 6.283,
				c = D.shapes.find((s) => s.type === 'disc') || { x: 0, z: 1.6, r: 2 },
				r = c.r * (n ? 0.55 : 0.1),
				x = far ? (i - 1) * 1.8 : c.x + Math.cos(a) * r,
				z = far ? 6.6 : c.z + Math.sin(a) * r,
				k = 1 - left / RAIN_FLY
			m.position.set(x - 2.5 * (1 - k), 0.5 + 13 * (1 - k * k), z - 3 * (1 - k))
			m.scale.setScalar(0.34 + 0.16 * ((n * 7 + i) % 3))
			m.rotation.set(uTime.value * 6 + n, uTime.value * 4, n)
		})
	}
	const chain = env.chain
	const LINK = new THREE.Vector3(1, 0, 0)
	function stepDrag(D) {
		if (!chain.mesh) return
		chain.mesh.visible = false
		if (!D || D.id !== 'drag') return
		const left = D.hits[0] - D.el
		if (left > 420 || left < -420) return
		const from = v3c.set(-1.2, 4.4, -4.3),
			reach = left > 0 ? 1 - left / 420 : 1 - smooth(120, 420, -left),
			to = { x: D.to.x, y: D.to.y + 1.5, z: D.to.z },
			n = chain.mesh.count,
			len = Math.hypot(to.x - from.x, to.y - from.y, to.z - from.z) * reach,
			use = Math.min(n, Math.ceil(len / (chain.link * chain.size))),
			dir = v3a.set(to.x - from.x, to.y - from.y, to.z - from.z).normalize(),
			q = new THREE.Quaternion().setFromUnitVectors(LINK, dir),
			m = new THREE.Matrix4(),
			at = new THREE.Vector3(),
			one = new THREE.Vector3().setScalar(chain.size),
			none = new THREE.Vector3()
		for (let i = 0; i < n; i++) {
			const d = i * chain.link * chain.size,
				sag =
					Math.sin((d / Math.max(0.1, len)) * Math.PI) *
					(left > 0 ? Math.sin(uTime.value * 26 + i * 0.7) * 0.22 : 0.05)
			at.copy(dir).multiplyScalar(d).add(from)
			at.y += sag
			m.compose(at, q, i < use ? one : none)
			chain.mesh.setMatrixAt(i, m)
		}
		chain.mesh.instanceMatrix.needsUpdate = true
		chain.mesh.visible = true
	}
	function onHit() {
		const h = heroes[env.mySeat()] || heroes[0]
		ring({ x: h.home.x, y: 0.42, z: h.home.z - 0.4, size: 2.6, color: 0xff2a1c, ground: true })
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
		shake = 1.5
		punch = 0.5
		tilt = h.home.x > 0 ? -0.07 : 0.07
		reactAll('Hit', h.home.x > 0 ? 1 : -1)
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
		const c = env.counter()
		if (c) within(counterPerf(c), () => blowBack(i))
		else blowBack(i)
	}
	/** 反擊也是一招：主角對上出手的那個敵人 */
	function counterPerf(c) {
		if (!c.perf) c.perf = { foe: c.foe, hero: leadSeat(), room: [] }
		return c.perf
	}
	/** 反擊時身後還能退多遠。整段用同一個數字，石柱中途碎掉也不會跳位 */
	function roomOf(c, i) {
		const p = counterPerf(c)
		if (p.room[i] === undefined) {
			const v = heroes[i],
				frame = frameOf(p),
				at = frame.into(v.home),
				to = frame.out({ x: at.x, y: 0, z: at.z + 1 })
			p.room[i] = env.room(v.home, { x: to.x - v.home.x, z: to.z - v.home.z })
		}
		return p.room[i]
	}
	function blowBack(i) {
		const seat = leadSeat(),
			kind = kindAt(seat),
			col = KIND_COL[kind],
			perf = counterPerf(env.counter() || {}),
			c = BossCine.counterSpot(0, kind, homeOf({ ...perf, hero: seat })),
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
				// 雙手推出：霸王腳下綻開法陣，碎光往上抽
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
				// 杖尖轟出：粗光束貫到胸口
				if (!muzzle(seat, v3a, ['HandR', 0.5])) v3a.set(c.x, 1.8, c.z - 0.6)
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
				// 落地滿弓：一箭貫穿，兩道風壓跟在旁邊
				looseFrom(seat, v3a, { x: c.x, y: 0.35 + c.y + 1.7, z: c.z - 0.6 })
				for (const o of [
					[0, 0],
					[-0.16, 0.12],
					[0.16, -0.1],
				]) {
					through(v3a, v3b, -7.5)
					v3b.x += o[0] * 3
					v3b.y += o[1] * 3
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
		if (i) rock(0.55)
		flash = i ? 0.05 : 0.1
	}
	let allies = [] // 隊友同時反擊：特寫裡看不到人，用各自顏色的命中光表示
	function onCounterHit() {
		counterFx(0)
		allies = []
		// 對手只有一個人大：主角自己還他一刀就夠了
		const c = env.counter()
		if (c && frameOf(counterPerf(c)).duel) return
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

	// ── 走位：沿著伺服器給的路線跑，步伐由走過的距離推動；高台從梯子上下 ──
	const RUN_LEN = [3.474, 3.558, 3.586, 3.624], // 一個循環跑多遠（tools/rigging/run_clip.py 量得）
		RUN_CLIP = 0.633,
		RUN_SPEED = 5.5,
		CLIMB_MS = 2100,
		WALK_MAX = 3400
	function walk(i, path) {
		const v = heroes[i]
		if (!(v.walk instanceof Route)) v.walk = null
		v.walk ??= new Route({
			speed: RUN_SPEED,
			lift,
			ladders: env.ladders,
			inclines: env.inclines,
			climbMs: CLIMB_MS,
			longest: WALK_MAX,
		})
		if (v.walk.add(v.home, path).done) v.walk = null
	}
	/** 被推走：沒走完的路作廢，從現在的樣子接下去 */
	function buffet(i, way) {
		heroes[i].walk = way
	}
	/** 推進一步，回傳這一刻的動作 */
	function stepWalk(v, dv) {
		const { walk } = v,
			now = walk.step(dv, v.home)
		v.climb = now?.ladder ? now : null
		if (!now) {
			v.walk = null
			return null
		}
		// 被風帶著走：動作由那一段自己說，見 buffet.js
		if (now.clip) return now
		// 爬梯的手腳由姿勢層接到梯子上，見 pose/climb.ts
		if (now.ladder) return { clip: null, clipT: 0, yaw: now.yaw, turn: 0.02 }
		return {
			clip: 'Run',
			clipT: ((now.gone / RUN_LEN[v.kind]) % 1) * RUN_CLIP,
			yaw: now.yaw,
			turn: 0.014,
		}
	}
	/** 面向赫蘭 */
	const facing0 = (p) => Math.atan2(-p.x, -5.6 - p.z)
	/** 沒在出招時看著誰：有人類大小的敵人盯著自己或自己盯著牠，就轉過去 */
	const facing = (v, foe) =>
		foe && foeOf(foe).look.walks
			? Math.atan2(foeOf(foe).at.x - v.home.x, foeOf(foe).at.z - v.home.z)
			: facing0(v.home)
	function turnTo(v, yaw, k) {
		const d = yaw - v.yaw
		v.yaw += Math.atan2(Math.sin(d), Math.cos(d)) * k
	}
	/** 陣位跟著站位走。出招中的人由演出帶位；被拉走的人滑過去 */
	let camX = 0
	function stepHomes(dv, perfs, counter) {
		// 反擊中站位坍塌：鏡頭與出手都用舊陣位，收招要退回時才換到新陣位（這一刻位置還沒開始動，不會跳）
		const hold = counter && counter.t < T.COUNTER_IMPACT + BossCine.COUNTER_HOLD
		for (let i = 0; i < heroes.length; i++) {
			const v = heroes[i]
			if (!v.goal || hold || v.walk || (env.waiting && env.waiting(i))) continue
			const k =
				counter || perfs.some((p) => p.hero === i && !p.abort) ? 1 : 1 - Math.exp(-dv * 0.007)
			v.home.x += (v.goal.x - v.home.x) * k
			v.home.z += (v.goal.z - v.home.z) * k
			v.home.y += (v.goal.y - v.home.y) * k
		}
		const me = heroes[env.mySeat()] || heroes[0]
		camX += (me.home.x - camX) * (1 - Math.exp(-dv * 0.004))
		out.camX = camX
	}
	/** 防守：份量與面向在 update() 決定 */
	class GuardCam extends CameraLayer {
		constructor() {
			super('guard')
		}
		step(f) {
			this.w = f.reduced ? 0 : defW
			out.guard = this.leads
		}
		shot(f) {
			const me = heroes[env.mySeat()] || heroes[0],
				fr = guard ? guard.frame : STRAIGHT
			if (space().aimGiant) {
				const g = GUARD_PICK.pick({
					use: 'guard',
					kind: me.kind,
					home: me.home,
					frame: fr.duel ? fr : null,
					aspect: f.aspect,
					near: near * fr.push,
					hero: { x: me.home.x, y: (me.home.y || 0) + 1.55, z: me.home.z },
					foe: BossCine.HEAD,
				})
				return this.place(g.pos, g.look, g.fov, f.lift + me.home.y, g.roll)
			}
			const g = fr.camera(
				BossCine.guardCam(fr.into(me.home), f.aspect, me.kind, near * fr.push, fr.lens),
			)
			return this.place(g.pos, g.look, g.fov, f.lift + me.home.y)
		}
		get leads() {
			return this.w > 0.3
		}
	}
	/** 出招與反擊的分鏡 */
	class ShotCam extends CameraLayer {
		constructor() {
			super('shot')
		}
		step(f) {
			this.w = f.reduced ? 0 : cam.w
		}
		shot(f) {
			return this.place(cam.pos, cam.look, cam.fov, f.lift, cam.roll)
		}
		get leads() {
			return !!out.shot
		}
	}
	const cam = { w: 0, pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 62, roll: 0 }
	const out = {
		sway: 1,
		camX: 0,
		/** 演出用的兩層鏡頭，疊在最上面 */
		layers: [new GuardCam(), new ShotCam()],
		camera(view) {
			return applyCamera(view)
		},
	}
	/**
	 * 每幀更新。f: { dir, dDir, dVis, realDt（毫秒）, director, def（防守場次或 null）, defElapsed, defending, reduced, narrow, won }
	 */
	function update(f) {
		uTime.value += f.dVis / 1000
		// 頓幀時畫面停住，震動不停
		shakeT += f.realDt
		busy = !!f.menuOpen
		while (late.length) {
			const p = late.shift()
			if (p.card === 'steady' || ownFx(p)) onBeat(p, 0)
			else plainHit(p)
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
			} else g.alpha = g.userData.a * (1 - k) * (1 - k)
		}

		// 英雄
		const perfs = D.perfs()
		for (const p of perfs) confirmFx(p)
		if (!counter) lead = -1
		else if (lead < 0) lead = findLead()
		const me0 = heroes[env.mySeat()] || heroes[0]
		stepHomes(dv, perfs, counter)
		// 挨打往後退：背向出手的那一個
		const struckFrom = guard ? guard.frame.yaw : 0
		stepAllies(dv)
		for (let i = 0; i < heroes.length; i++) {
			const v = heroes[i]
			if (!v.group.visible) continue
			let pose = null,
				frame = STRAIGHT,
				act = null
			if (counter && v.downed) pose = null
			else if (counter) {
				act = counterPerf(counter)
				frame = frameOf(act)
				if (!frame.duel || i === lead)
					pose = BossCine.counterHero(
						counter.t,
						frame.into(v.home),
						slotFor(i),
						v.kind,
						roomOf(counter, i),
					)
			} else
				for (const p of perfs)
					if (p.hero === i) {
						act = p
						frame = frameOf(p)
						pose = BossCine.heroPose(p, homeOf(p))
					}
			// 沒在出招時，搭著箭的手對著盯上的那一個
			v.aim = act ? aimOf(act) : chestOf(f.gaze)
			if (pose && frame.duel) pose.pos = { ...frame.out(pose.pos), y: frame.leap(pose.pos.y) }
			let x = v.home.x,
				y = 0,
				z = v.home.z,
				lean = 0,
				roll = 0,
				clip = null,
				clipT = 0,
				snap = false,
				up = v.home.y
			const step = v.walk && !pose ? stepWalk(v, dv) : null
			if (step) {
				x = v.home.x
				z = v.home.z
				up = v.home.y
				turnTo(v, step.yaw, 1 - Math.exp(-dv * step.turn))
			} else {
				// 演出中只微微側身，逐招調過的機位才對得上
				const f0 = pose ? facing0(pose.pos) : facing(v, f.gaze),
					off = Math.atan2(Math.sin(f0 - Math.PI), Math.cos(f0 - Math.PI))
				turnTo(
					v,
					Math.PI + (frame.duel ? frame.yaw : pose && !pose.grounded ? clamp(off, -0.3, 0.3) : off),
					1 - Math.exp(-dv * (pose ? 0.03 : 0.01)),
				)
			}
			const r = heroReact[i]
			v.ghosted = 1
			v.off = null
			if (step) {
				clip = step.clip
				clipT = step.clipT
				heroReact[i] = null
			} else if (pose) {
				// 跳下台面往前衝時，高度隨離開的距離收掉
				if (!pose.grounded)
					up *= 1 - smooth(0.6, 2.2, Math.hypot(pose.pos.x - v.home.x, pose.pos.z - v.home.z))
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
				const dur =
					r.kind === 'Dodge'
						? BossCine.DODGE_MS
						: r.kind === 'Item'
							? r.dur || r.run?.act.duration || 820
							: { Parry: 420, Toss: r.move && r.move.end * 1000 }[r.kind] || 640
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
					const back = [0.24, 0.1, 0.18, 0.34][v.kind] * s
					x += Math.sin(struckFrom) * back
					z += Math.cos(struckFrom) * back
					const pc = BossCine.moveOf(v.kind, 'parry')
					if (pc) {
						clip = pc[parryNo % 2]
						clipT = Math.min(0.5, BossCine.moveOf(v.kind, 'parryContact') + r.t / 1000)
					} else {
						clip = 'Parry'
						clipT = clamp(0.167 + r.t / 1400, 0, 0.55)
					}
					snap = r.t < 30
				} else if (r.kind === 'Toss') {
					// 前半身體轉向落點，動作裡自己會收回來
					clip = r.move.clip
					clipT = Math.max(0.02, r.t / 1000)
					turnTo(v, Math.atan2(r.to.x - v.home.x, r.to.z - v.home.z), 1 - Math.exp(-dv * 0.02))
				} else if (r.kind === 'Item' && r.run) {
					const k = clamp(r.t / dur, 0, 1)
					const bc = r.run.act.baseClip(v.kind, r.run)
					clip = bc.clip
					clipT = bc.clipT(k)
					const off = r.run.act.stepOffset(r.run, k, heroes)
					x += off.x
					z += off.z
					if (r.run.foeId) {
						const at = bodyAt(r.run.foeId)
						turnTo(v, Math.atan2(at.x - v.home.x, at.z - v.home.z), 1 - Math.exp(-dv * 0.02))
					} else if (r.run.toSeat !== i && heroes[r.run.toSeat]) {
						const mate = heroes[r.run.toSeat].home
						turnTo(v, Math.atan2(mate.x - v.home.x, mate.z - v.home.z), 1 - Math.exp(-dv * 0.02))
					}
				} else {
					// 一瞬間被打退、停在最疼的那一格，再慢慢站回來
					const s = smooth(0, 45, r.t) * (1 - smooth(210, dur, r.t))
					x += 0.18 * s * r.dir + Math.sin(struckFrom) * 0.6 * s
					z += Math.cos(struckFrom) * 0.6 * s
					lean = -0.3 * s
					roll = -0.12 * s * r.dir
					clip = 'Hit'
					clipT = clamp(0.1 + Math.min(r.t, 60 + Math.max(0, r.t - 150)) / 1000, 0, 0.6)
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
				0.35 + up + y + (pose || step ? 0 : Math.sin(uTime.value * 2.8 + v.phase) * 0.012),
				z,
			)
			v.up = up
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
			const stance = !clip && !snap && f.stance ? BossCine.stanceOf(v.kind, f.stance(i)) : null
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

		// 敵人
		const D0 = f.def,
			look = foeOf(D0 && D0.foe).look
		const side = me0.home.x > 1 ? -0.5 : 0.5 // 斬波面向防守鏡頭；右路的鏡頭在另一側
		for (let i = 0; i < waves.length; i++) {
			const m = waves[i]
			const w =
				D0 && i < D0.hits.length ? BossCine.waveAt(D0.hits[i] - f.defElapsed, D0.results[i]) : null
			m.visible = !!w
			if (!w) continue
			const st = look.wavesOf(D0.id)[i]
			if (!st) {
				m.visible = false
				continue
			}
			const u = m.fx
			m.position.set(
				lerp(0, D0.to.x * 0.94, w.k),
				lerp(st.ground ? 0.9 : look.fist[0], (st.ground ? 0.35 : 1.35) + D0.to.y, Math.min(1, w.k)),
				lerp(look.fist[1], D0.to.z - 0.55, w.k),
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
		stepRain(D0 && { ...D0, el: f.defElapsed })
		stepDrag(D0 && { ...D0, el: f.defElapsed })
		out.rear = 0
		for (const a of foes) {
			let since = -1,
				reel = 0
			if (counter) {
				if (foeOf(counter.foe) === a) {
					reel = BossCine.counterReel(counter.t)
					if (counter.hit) since = (counter.t - T.COUNTER_IMPACT) * 0.55
				}
			} else
				for (const p of perfs)
					if (p.impactT !== null && !p.abort && p.grade !== 'miss' && foeOf(p.foe) === a) {
						const past = BossCine.heldAt(p, p.t - p.impactT),
							hits = BossCine.beatsOf(p).filter((b) => b <= past)
						since = Math.max(since, past - hits[hits.length - 1])
					}
			a.step({
				...f.foes[a.id],
				dv,
				time: uTime.value,
				shakeT,
				red,
				// 分身跟著本尊做一樣的動作
				strike: D0 && (foeOf(D0.foe) === a || a.echo === D0.foe) ? D0 : null,
				el: f.defElapsed,
				since,
				reel,
			})
			if (Math.abs(a.rear) > Math.abs(out.rear)) out.rear = a.rear
		}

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
		} else if (!across) defW = f.defending && !counter ? 1 : defW * (1 - kd)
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
			const p = counterPerf(counter)
			c = frameOf(p).camera(
				BossCine.counterCam(
					counter.t,
					homeOf(p),
					f.narrow,
					0,
					me.kind,
					camera.aspect,
					frameOf(p).lens,
					roomOf(counter, lead),
				),
			)
		} else
			for (const p of perfs)
				if (p.cam && !(f.menuOpen && !p.own)) {
					// 自己正在選招時，隊友出招不搶鏡頭
					// 出招當下就決定從哪側拍，石柱中途碎掉也不換邊
					if (p.camPillar === undefined) p.camPillar = f.postNear(heroes[p.hero].home)
					star = p.hero
					const fr = frameOf(p),
						home = homeOf(p),
						at = BossCine.heroPose(p, home).pos
					if (fr.duel) {
						at.y = fr.leap(at.y)
						at.x *= fr.side
					}
					c = fr.camera(
						BossCine.attackCam(p, home, at, f.narrow, fr.duel ? null : p.camPillar, camera.aspect),
					)
					if (space().aimGiant && p.card === 'smash') {
						const hero = heroes[p.hero].home
						const picked = SMASH_PICK.pick({
							use: 'smash',
							kind: p.kind,
							home: hero,
							frame: fr.duel ? fr : null,
							aspect: camera.aspect,
							t: p.t,
							impactT: p.impactT,
							hero: { x: hero.x, y: (hero.y || 0) + 1.55, z: hero.z },
							foe: BossCine.HEAD,
							contact: fr.spot({ x: 0, y: 1.55, z: -2.75 }),
						})
						c = Object.assign({}, c, picked, { w: c.w, id: c.id, shot: picked.id || c.shot })
					}
				}
		const cf = counter && frameOf(counterPerf(counter))
		out.foe = counter ? foeOf(counter.foe).id : null
		if (!counter) for (const p of perfs) if (p.cam) out.foe = foeOf(p.foe).id
		if (!out.foe && f.attacker) out.foe = f.attacker.id
		out.path = null
		if (counter && BossCine.COUNTERS[me.kind].stage.rushes)
			out.path = [me.home, cf.out(BossCine.counterSpot(0, me.kind, cf.into(me.home)))]
		// 防守：面對正在出手的那一個。牠躍過來之前就定好方向，整段不換
		const from = f.defending && f.attacker ? foeOf(f.attacker.id) : null
		if (!f.defending && defW < 0.02) guard = null
		else if (from && (!guard || guard.key !== f.attacker.seq)) {
			const frame = f.attacker.helped
					? from.helpedFrame(me0.home)
					: from.frameFor(me0.home, f.attacker.land),
				at = (n) =>
					BossCine.guardCam(frame.into(me0.home), camera.aspect, me0.kind, n, frame.lens).pos
			guard = {
				key: f.attacker.seq,
				frame: frame.duel ? frame.from([at(0), at(frame.push)]) : frame,
			}
		}
		cam.w = c ? c.w : 0
		out.shot = c && c.w ? c.id : ''
		out.star = star
		out.party = !!(c && c.party)
		if (c) {
			const up = heroes[star] ? heroes[star].up || 0 : 0
			cam.pos.set(c.pos.x, c.pos.y + up, c.pos.z)
			cam.look.set(c.look.x, c.look.y + up, c.look.z)
			cam.fov = c.fov
			cam.roll = c.roll
		}
		out.sway = 1 - Math.max(cam.w, defW * 0.55)
		ovU.uBar.value = counter ? BossCine.counterBars(counter.t) : 0
		ovU.uSpeed.value = c && c.speed && !red ? c.speed : 0
		// 有人要出手了：四周跟著心跳暗下來
		ovU.uVig.value = Math.max(vig, f.edge || 0)
		flash *= Math.exp(-dv * 0.011)
		ovU.uFlash.value = red ? flash * 0.3 : flash
		tilt *= Math.exp(-dv * 0.0085)
		thud *= Math.exp(-f.realDt * 0.009)
		shake *= Math.exp(-f.realDt * 0.0075)
		punch *= Math.exp(-dv * 0.0085)
	}
	function stepDelayed(m, dt, fn) {
		// age < 0 且 visible：延後出場的第二刀
		if (m.userData.age < 0 && m.visible) {
			m.userData.age = Math.min(0.001, m.userData.age + dt)
			m.fx.uFade.value = 0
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
	/** 各層疊好的機位，再加上震動與推拉 */
	function applyCamera(view) {
		const red = env.reduced(),
			rigY = stageRig.position.y
		basePos.copy(view.pos)
		baseLook.copy(view.look)
		let { fov, roll } = view
		if (!red) {
			roll += tilt
			const t = shakeT,
				s = shake * 0.075
			basePos.y += Math.sin(t * 0.055) * thud * 0.07 // 聖騎士：只有上下震
			basePos.x += Math.sin(t * 0.071) * s
			basePos.y += Math.sin(t * 0.093 + 1.3) * s
			roll += Math.sin(t * 0.059 + 0.6) * s * 0.14
			v3b.copy(baseLook).sub(basePos).normalize()
			basePos.addScaledVector(v3b, punch * 0.75)
			fov -= punch * 3
			if (env.rattle) roll += env.rattle.apply(basePos, v3b)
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
			rain,
			ghosts,
			glows,
			meteors,
			smokes,
			frosts,
			orbs,
			[hammer],
		)) {
			m.visible = false
			m.userData.age = -1
		}
		for (const p of pours) Belt.drop(p.flask)
		pours.length = 0
		vessels.clear()
		itemStage.clear()
		for (let i = 0; i < heroReact.length; i++) heroReact[i] = null
		for (let i = 0; i < SN; i++) sMeta.setX(i, -100)
		sMeta.needsUpdate = true
		flash = 0
		shake = 0
		thud = 0
		punch = 0
		for (const a of foes) a.calm()
		guard = null
		tilt = 0
		near = 0
		nearAt = -1
		allies = []
		cam.w = 0
	}
	return Object.assign(out, {
		sunk: () => foes[0].sink >= 0.9,
		lead: leadSeat,
		update,
		cancel,
		warm,
		/** 第 i 個位子這一刻在演哪一招、演到哪；沒有在演是 null */
		beatOf(i, perfs) {
			const c = env.counter()
			if (c) return counterPerf(c).hero === i ? { t: c.t, impactT: T.COUNTER_IMPACT } : null
			return perfs.find((p) => p.hero === i && !p.abort) || null
		},
		addHero,
		dropHero,
		onImpact,
		onBeat,
		onTick,
		onParry,
		onDodge,
		onHit,
		onLate,
		onCounterHit,
		onCounterBeat: counterFx,
		onRubble,
		onGleam,
		onLead,
		onHeavy,
		onStage,
		onSweep,
		onLand,
		react(i, kind) {
			if (heroes[i]) heroReact[i] = { kind, t: 0, dir: 1, from: null }
		},
		/** 替隊友擋下一段：金光從擋刀的人掃到隊友身前，立起一面光盾 */
		ward(from, to) {
			const g = heroes[from],
				m = heroes[to]
			if (!g || !m) return
			this.react(from, 'Parry')
			const a = g.group.position,
				b = m.group.position
			for (let k = 0; k < 6; k++)
				sparks({
					x: a.x + ((b.x - a.x) * k) / 5,
					y: a.y + 1.2 + ((b.y - a.y) * k) / 5,
					z: a.z + ((b.z - a.z) * k) / 5 - 0.4,
					count: 14,
					speed: 1.4,
					dy: 1.2,
					color: 0xffd468,
					life: 0.7,
					spread: 0.5,
				})
			ring({ x: b.x, y: b.y + 1.2, z: b.z - 0.7, size: 1.7, color: 0xffd468, life: 700 })
			ring({ x: a.x, y: a.y + 0.44, z: a.z, size: 1.8, color: 0xffd468, life: 700, ground: true })
		},
		walk,
		buffet,
		homeAt: (i) => heroes[i].home,
		walking: (i) => !!(heroes[i] && heroes[i].walk),
		/** 不等了：直接站到目的地 */
		settle() {
			itemStage.clear()
			for (const v of heroes) {
				v.walk = v.climb = null
				if (v.goal) Object.assign(v.home, v.goal)
			}
		},
		sparks,
		smoke,
		/** 一閃的星芒；star 是特寫主角的座位 */
		glint: star,
		pour,
		/** 還在丟或施法，身體還沒收回來 */
		tossing(i) {
			const r = heroReact[i]
			if (!r) return false
			if (r.kind === 'Item' && r.run?.act.blocksTurn) return r.t < r.dur * 0.85
			return r.kind === 'Toss' && r.t < r.move.end * 800
		},
		/** 丟出去的還沒落地 */
		aloft: (i) => pours.some((p) => p.way && p.o.seat === i && p.step === 0),
		/** 骨架算完之後：腰上的瓶子、手上與飛行中的元素、道具、碎片 */
		carry(dv) {
			for (const v of heroes) {
				if (v.belt) v.belt.step(dv / 1000, v.group.visible, stageRig)
				v.dresser?.sway(dv / 1000)
			}
			stepPours(dv)
			itemStage.step(dv, heroReact)
			vessels.step(dv / 1000)
		},
		/** 箭尖剛點著 */
		ember(i, color) {
			const at = edgeAt(i)
			if (at) sparks({ ...at, count: 26, speed: 1.4, dy: 2, color, size: 0.03, spread: 0.2 })
		},
		/** 朝那裡使一把勁：扳機關、拋鉤索 */
		heave(seat, to) {
			const v = heroes[seat],
				move = v && BossCine.moveOf(v.kind, 'throw')
			heroReact[seat] = move
				? { kind: 'Toss', t: 0, dir: 1, from: null, to, move }
				: { kind: 'Parry', t: 0, dir: 1, from: null }
		},
		/** 統一入口：依道具 ID 交給 ItemStage 演出 */
		useItem(seat, { item, target = seat, foe = null }) {
			const act = ITEM_ACTS[item]
			if (!act) return null
			return itemStage.start(act, { seat, toSeat: target, foeId: foe, heroReact })
		},
		itemStage,
		/** 用藥：seat 的人做動作，好處在 to 身上。look 見 itemActs/ */
		dose(seat, to, look) {
			if (look && look.id && ITEM_ACTS[look.id])
				return itemStage.start(look, { seat, toSeat: to, foeId: null, heroReact })
			heroReact[seat] = { kind: 'Parry', t: 0, dir: 1, from: null }
			const v = heroes[to]
			if (!v || !v.group.visible) return
			const { x, z } = v.group.position
			ring({ x, y: 0.44, z, size: 1.5, color: look.color, life: 700, ground: true })
			sparks({
				x,
				y: 0.9,
				z,
				count: 26,
				speed: 0.6,
				dy: look.rise,
				color: look.color,
				life: 1,
				size: 0.026,
				spread: 0.5,
			})
		},
		/** 朝敵人搧一陣風：一道道氣流貼著地面捲過去，牠身上的塵土揚起來 */
		gust(seat, id, look) {
			if (look && look.id && ITEM_ACTS[look.id])
				return itemStage.start(look, { seat, toSeat: seat, foeId: id, heroReact })
			const v = heroes[seat],
				to = bodyAt(id)
			if (!v) return
			heroReact[seat] = {
				kind: 'Toss',
				t: 0,
				dir: 1,
				from: null,
				to,
				move: BossCine.moveOf(v.kind, 'throw'),
			}
			const o = v.group.position,
				far = Math.hypot(to.x - o.x, to.z - o.z) || 1,
				s = (to.x - o.x) / far,
				c = (to.z - o.z) / far
			for (let i = 0; i < 14; i++) {
				const k = 0.25 + (i / 14) * far * 0.8,
					off = Math.sin(i * 2.4) * 0.75,
					fast = 5 + (i % 3)
				smoke({
					x: o.x + s * k + c * off,
					y: 0.5 + (i % 4) * 0.4,
					z: o.z + c * k - s * off,
					size: 1.15,
					color: look.color,
					vx: s * fast,
					vy: 0.25,
					vz: c * fast,
					life: 620,
				})
			}
			sparks({
				...to,
				count: 40,
				speed: 2.6,
				dy: look.rise,
				color: look.color,
				life: 0.7,
				size: 0.024,
				spread: 0.8,
			})
			foeOf(id).glow(0.2, look.color)
		},
		/** 把一把粉撒在敵人身上：從手上潑出去，罩住他，慢慢落下來 */
		dust(seat, id, look) {
			if (look && look.id && ITEM_ACTS[look.id])
				return itemStage.start(look, { seat, toSeat: seat, foeId: id, heroReact })
			heroReact[seat] = { kind: 'Parry', t: 0, dir: 1, from: null }
			const v = heroes[seat],
				at = bodyAt(id)
			if (v && v.group.visible) {
				const { x, z } = v.group.position
				sparks({
					x,
					y: 1.2,
					z,
					count: 18,
					speed: 1.2,
					dy: 0.6,
					color: look.color,
					life: 0.5,
					size: 0.024,
					spread: 0.2,
				})
			}
			// 罩在他靠撒粉的人這一側，才不會被身體擋住
			const o = v ? v.group.position : at,
				d = Math.hypot(o.x - at.x, o.z - at.z) || 1,
				near = { x: at.x + ((o.x - at.x) / d) * 0.7, z: at.z + ((o.z - at.z) / d) * 0.7 }
			for (const [side, up] of [
				[0, 0.5],
				[-0.5, 0],
				[0.5, 0.1],
				[0, -0.5],
			])
				smoke({
					x: near.x + side,
					y: at.y + up,
					z: near.z,
					size: 2.4,
					color: look.color,
					vy: -0.3,
					life: 1500,
				})
			sparks({
				...at,
				...near,
				count: 54,
				speed: 1.4,
				dy: look.rise,
				color: look.color,
				life: 1.3,
				size: 0.026,
				spread: 0.9,
			})
		},
		/** 兵器砍在舉著的盾上：火花往砍的人那邊噴，盾整個震一下 */
		clang(id, from) {
			const a = foeOf(id),
				k = 0.75 / (Math.hypot(from.x - a.at.x, from.z - a.at.z) || 1),
				at = {
					x: a.at.x + (from.x - a.at.x) * k,
					y: a.look.chest,
					z: a.at.z + (from.z - a.at.z) * k,
				}
			star({ ...at, size: 1.1, color: 0xfff2d0, life: 170 })
			sparks({
				...at,
				count: 46,
				speed: 4.4,
				dy: 0.6,
				color: 0xffd9a0,
				life: 0.5,
				size: 0.022,
				spread: 0.3,
			})
			a.rock(0.12, 0, 70)
		},
		/** 兵器上帶著元素：火一直竄，冰往下落寒氣，毒滴著酸霧；正在抹時只冒在手走過的那一段 */
		brand(i, dv, element = 'fire') {
			brandT[i] = (brandT[i] || 0) - dv
			if (brandT[i] > 0) return
			brandT[i] = 40
			const wipe = itemStage.wipeState(i)
			let at
			if (wipe && wipe.progress < 1) {
				if (wipe.progress < 0.06) return
				const p = wipe.base.clone().lerp(wipe.tip, Math.random() * wipe.progress)
				toStage(p)
				at = { x: p.x, y: p.y, z: p.z }
			} else {
				at = edgeAt(i)
			}
			if (!at) return
			if (element === 'poison') {
				brandT[i] = 75
				sparks({
					...at,
					count: 2,
					speed: 0.25,
					dy: -0.35,
					color: 0xb9c83e,
					life: 0.55,
					size: 0.016,
					spread: 0.14,
				})
				smoke({ ...at, size: 0.18, color: 0x6f8222, vy: 0.25, life: 260 })
				return
			}
			if (element !== 'fire') {
				brandT[i] = 90
				sparks({
					...at,
					count: 2,
					speed: 0.2,
					dy: -0.5,
					color: 0xc4f0ff,
					life: 0.6,
					size: 0.014,
					spread: 0.16,
				})
				return
			}
			smoke({ ...at, size: 0.2, color: 0xff8a2c, vy: 0.75, life: 260 })
			sparks({
				...at,
				count: 2,
				speed: 0.35,
				dy: 0.9,
				color: 0xffb050,
				life: 0.4,
				size: 0.012,
				spread: 0.05,
			})
		},
		/** 爆燃：打得他往後一仰 */
		jolt(id) {
			const a = foeOf(id)
			a.rock(0.7, Math.random() < 0.5 ? -1 : 1, 90)
			a.glow(1)
		},
		/** goals: [{ x, z, y, downed }]，instant 用於開局 */
		setHomes(goals, instant) {
			goals.forEach((g, i) => {
				const v = heroes[i]
				if (!v || !g) return
				v.goal = { x: g.x, z: g.z, y: g.y || 0 }
				v.downed = !!g.downed
				if (instant) {
					v.walk = v.climb = null
					Object.assign(v.home, v.goal)
					v.yaw = facing0(v.home)
					v.fall = 0
				}
			})
		},
	})
}
