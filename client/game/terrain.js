// 戰場地面：石橋、兩側岩台、高台與梯子、斷牆、可推倒的石柱、範圍預告與走位標記。形狀一律讀規則資料
import { Relief } from './relief.js'
import { fxMesh, fxTime as uTime } from '../gfx/fx.js'
import { BossCine } from './core.js'
import { PROP_LOOKS } from './propLooks.js'

/** 規則的範圍 → 著色器參數（見 fx.glsl 的 inside） */
export function shapeVec(s, heroes) {
	if (!s) return [0, 0, 0, 0]
	if (s.type === 'ring') return [1, s.from, s.to, 0]
	if (s.type === 'beam') return [2, s.angle, s.half, 0]
	if (s.type === 'disc') return [3, s.x, s.z, s.r]
	const at = heroes[s.uid]
	return at ? [3, at.x, at.z, 0.95] : [0, 0, 0, 0]
}

BossCine.createTerrain = (THREE, env) => {
	'use strict'
	const { lerp } = BossCine
	const { stageRig, causeway, stone, hooks, def, load, ink, flames, props: tools } = env
	const TOP = 0.35,
		DECK_L = 14.2,
		DECK_Z = 1.8,
		SEGS = 6
	const FLOOR = def.floor
	const onFloor = (p) =>
		FLOOR.some((r) => p.x > r.x0 && p.x < r.x1 && p.z > r.z0 && p.z < r.z1) ||
		(Math.abs(p.x) < 3.7 && p.z > -4)
	/** 這裡的地面比橋面高多少 */
	function lift(x, z) {
		const q = def.zones.find((o) => x >= o.at.x0 && x <= o.at.x1 && z >= o.at.z0 && z <= o.at.z1)
		return (q && q.y) || 0
	}

	// ── 石橋與岩台：岩台用同一批石板鋪，底下是同一種岩壁 ──
	const segL = DECK_L / SEGS
	const block = (name) => {
		const m = causeway.getObjectByName(name)
		if (!m) return null
		m.material = stone
		m.castShadow = m.receiveShadow = true
		return m
	}
	const segZ = (s) => DECK_Z - DECK_L / 2 + segL * (s + 0.5)
	stageRig.add(block('approach'))
	const slabs = []
	// 通往岩台的那幾段不立矮牆
	const open = { 0: [1, 4, 5], 2: [1, 4, 5] }
	for (let lane = 0; lane < 3; lane++)
		for (let s = 0; s < SEGS; s++) {
			const m = block(`slab_${lane}_${s}`)
			m.position.set((lane - 1) * 2.4, -0.2, segZ(s))
			stageRig.add(m)
			slabs.push(m)
			const c = lane !== 1 && block(`curb_${lane}_${s}`)
			if (!c || open[lane].includes(s)) continue
			c.position.set(lane === 0 ? -3.75 : 3.75, 0.42, segZ(s))
			stageRig.add(c)
		}
	function pave(i, x, y, z, sx, sz, turn) {
		const m = slabs[i].clone()
		m.position.set(x, y - 0.2, z)
		m.scale.set(sx, 1, sz)
		m.rotation.y = turn ? Math.PI : 0
		stageRig.add(m)
	}
	// 高度圖：載入一塊蓋一塊
	const relief = new Relief(-7, 7, -5, 11)
	const zone = (id) => def.zones.find((q) => q.id === id)
	const HIGH = zone('high')
	pave(1, -4.78, zone('left').y, -1.8, 1.04, 1.24, true)
	pave(13, 4.78, zone('right').y, -1.8, 1.04, 1.24)
	for (const [i, z] of [
		[3, 6.0],
		[8, 8.15],
	])
		pave(i, -4.7, HIGH.y, z, 1.18, 0.95, i > 5)
	for (const [i, z] of [
		[10, 6.0],
		[16, 8.15],
	])
		pave(i, 4.8, 0, z, 1.04, 0.95, i > 12)

	relief.stamp(THREE, stageRig, stageRig)
	const wall = new THREE.Group()
	stageRig.add(wall)
	load('cliff.glb').then((res) => {
		if (!res) return
		ink(res.scene)
		/** 岩石外框高 1.913、置中；w 是橫向縮放 */
		const rock = (parent, x, top, z, h, w, ry, squash = 1) => {
			const c = res.scene.clone(),
				s = h / 1.913
			c.scale.set(s * w, s, s * w * squash)
			c.position.set(x, top - 0.952 * s, z)
			c.rotation.y = ry
			c.traverse((o) => (o.castShadow = o.receiveShadow = true))
			parent.add(c)
			relief.stamp(THREE, stageRig, c)
		}
		rock(stageRig, -4.9, 0.42, -1.8, 9, 0.62, 0.7)
		rock(stageRig, 4.9, 0.42, -1.8, 9, 0.62, 2.6)
		rock(stageRig, -4.95, 1.5, 7, 11, 0.62, 3.4)
		rock(stageRig, 5, 0.02, 7.1, 10, 0.66, 1.2)
		// 斷牆：立在站位前面，朝魔王那側
		rock(wall, 4.0, 2.35, 4.8, 6, 0.5, 1.1, 0.6)
		rock(wall, 5.35, 1.7, 4.7, 6, 0.52, 4.0, 0.6)
	})
	load('ladder.glb').then((res) => {
		if (!res) return
		const [g] = FLOOR.flatMap((r) => r.ladders || [])
		ink(res.scene, true)
		const l = res.scene
		l.position.set(g.x + 0.14, TOP - 0.03, g.z)
		l.rotation.y = Math.PI / 2
		l.traverse((o) => (o.castShadow = o.receiveShadow = true))
		stageRig.add(l)
	})

	// ── 範圍預告：一張貼著地面的網，形狀由著色器依規則畫 ──
	const geo = new THREE.BufferGeometry(),
		at = [],
		idx = []
	for (const r of FLOOR) {
		const wide = r.x1 - r.x0
		if (wide < 0.5) continue
		const pad = r.z1 - r.z0 > 8 ? 0.34 : 0,
			y = TOP + 0.035 + lift((r.x0 + r.x1) / 2, (r.z0 + r.z1) / 2),
			n = at.length / 3
		at.push(r.x0 - pad, y, r.z0 - pad, r.x1 + pad, y, r.z0 - pad)
		at.push(r.x1 + pad, y, r.z1, r.x0 - pad, y, r.z1)
		idx.push(n, n + 2, n + 1, n, n + 3, n + 2)
	}
	geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
	geo.setIndex(idx)
	const ground = fxMesh(geo, 'zones', 5)
	const { at: foeAt } = def.foes[0]
	ground.fx.uBoss.value.set(foeAt.x, 0, foeAt.z)
	stageRig.add(ground)
	// 其他敵人的預告：同一張網，只畫圓形範圍
	const others = fxMesh(geo, 'zones', 5)
	const OTHERS = ['uA0', 'uA1', 'uB0', 'uB1']
	stageRig.add(others)
	let shownOthers = 0
	/** 地上範圍的呼吸：越快出手越急越亮。各組敵人各有一個，才看得出是誰要來了 */
	class Pulse {
		at = 0
		step(dt, rush = 0) {
			this.at += dt * (3.2 + 9 * rush)
			return (0.86 + (0.14 + 0.16 * rush) * Math.sin(this.at)) * (1 + 0.3 * rush)
		}
	}
	const lead = new Pulse(),
		rest0 = new Pulse()
	const shown = { a: 0, b: 0, hot: 0 }

	// ── 走位標記：落點一個大圈，路線是一串小圈 ──
	function decal(w, order) {
		const m = fxMesh(new THREE.PlaneGeometry(w, w), 'plan', order)
		m.fx.uSize.value.set(w, w, 0)
		m.rotation.x = -Math.PI / 2
		stageRig.add(m)
		return m
	}
	const goal = decal(1.5, 7),
		here = decal(1.25, 7),
		beacon = decal(2.3, 6), // 教學示範的落點
		dots = Array.from({ length: 18 }, () => decal(0.36, 7))
	function lay(m, x, z, on) {
		m.position.set(x, TOP + 0.05 + lift(x, z), z)
		show(m, on)
	}
	/** plan：{ from, path } 或 null */
	function mark(plan) {
		let n = 0
		if (plan) {
			let a = plan.from,
				left = 0.75
			for (const b of plan.path) {
				const len = Math.hypot(b.x - a.x, b.z - a.z)
				while (left < len && n < dots.length) {
					lay(dots[n++], lerp(a.x, b.x, left / len), lerp(a.z, b.z, left / len), 0.9)
					left += 0.6
				}
				left -= len
				a = b
			}
			lay(goal, a.x, a.z, 1)
		} else show(goal, 0)
		for (; n < dots.length; n++) show(dots[n], 0)
	}

	// ── 立著的東西：每個各有自己的模型與碎塊，大小照種類 ──
	const FALL = 380 // 從山崖上掉下來的時間
	const FALL_GAP = 130 // 一次掉好幾樣時錯開
	const CHUNKS = 12,
		pillars = []
	let tipT = 0,
		tipFoe = null
	function addProp(kind, proto) {
		const look = PROP_LOOKS[kind]
		const g = new THREE.Group()
		g.visible = false
		stageRig.add(g)
		const P0 = { group: g, chunks: [], mats: [], x: 0, z: 0, state: 'none', seen: 1, look, fall: 0 }
		P0.burn = P0.heat = P0.puff = 0
		pillars.push(P0)
		const p = proto.clone(true)
		p.scale.set(...look.size)
		p.rotation.y = look.turn(pillars.length)
		g.add(p)
		// 透明先開好，擋鏡頭時只改 opacity，不重編著色器
		p.traverse((o) => {
			if (o.isMesh) {
				o.material = o.material.clone()
				o.material.transparent = true
				P0.mats.push(o.material)
			}
		})
		P0.tall = new THREE.Box3().setFromObject(proto).max.y || 1
		fracture(P0, p)
		return P0
	}
	/** 全部模型到齊才照規則的順序建：畫面的第 i 個就是 room.props[i] */
	const ready = Promise.all(
		def.props.map(({ kind }) => {
			const look = PROP_LOOKS[kind]
			return load(look.file).then((res) => res && look.dress(res.scene, tools))
		}),
	).then((models) => {
		def.props.forEach(({ kind, count }, n) => {
			for (let i = 0; i < count; i++) addProp(kind, models[n] || new THREE.Group())
		})
		blaze = flames(
			pillars.flatMap((P0) =>
				P0.look.fires.map(() => ({ x: 0, y: -50, z: 0, w: 0, h: 0, gain: 0.8 })),
			),
		)
		stageRig.add(blaze)
	})
	/** 立著的東西身上的火 */
	let blaze = null
	function burnProps(dv, close) {
		if (!blaze) return
		const at = blaze.geometry.getAttribute('aAt'),
			size = blaze.geometry.getAttribute('aSize')
		let n = 0
		for (const P0 of pillars) {
			const on = P0.burn > 0 && P0.state === 'intact' && !P0.fall
			P0.heat += ((on ? 1 : 0) - P0.heat) * (1 - Math.exp(-dv * (on ? 0.003 : 0.01)))
			// 越燒越黑
			if (P0.look.fires.length)
				for (const m of P0.mats) m.color.setScalar(1 - 0.72 * P0.heat * (P0.burn > 1 ? 0.6 : 1))
			for (const f of P0.look.fires) {
				const lit = P0.state === 'intact' ? P0.heat : 0
				at.setXYZ(n, P0.x + f.x, lit > 0.02 ? P0.group.position.y + f.y : -50, P0.z + f.z)
				size.setXYZW(n, f.w * lit, f.h * lit * (close ? 0.6 : 1), n * 3.71, 0.8)
				n++
			}
			if (!on || !P0.look.smoke) continue
			P0.puff -= dv
			if (P0.puff > 0) continue
			P0.puff = P0.look.smoke
			const [, tall] = P0.look.size
			hooks.smoke({
				x: P0.x,
				y: P0.tall * 0.9 * tall,
				z: P0.z,
				size: 1.1,
				color: 0x3a2c28,
				vy: 1.6,
				life: 1100,
			})
			hooks.sparks({
				x: P0.x,
				y: P0.tall * tall,
				z: P0.z,
				count: 5,
				speed: 0.8,
				dy: 2.6,
				color: 0xffa040,
				life: 0.7,
				spread: 0.4,
				size: 0.02,
			})
		}
		at.needsUpdate = size.needsUpdate = true
	}
	/** 依最近的種子點把三角形分成碎片；碎片原點放在自己的重心，才能各自翻滾 */
	function fracture(P0, root) {
		const pillar = P0.group,
			chunks = P0.chunks
		const seeds = []
		for (let i = 0; i < CHUNKS; i++) {
			const a = i * 2.4,
				r = i % 3 === 0 ? 0.12 : P0.look.spread
			seeds.push(
				new THREE.Vector3(
					Math.cos(a) * r,
					(0.09 + (i / (CHUNKS - 1)) * 0.79) * P0.tall * P0.look.size[1],
					Math.sin(a) * r,
				),
			)
		}
		const buckets = seeds.map(() => ({ pos: [], nor: [], uv: [], col: [] }))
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
				U = g.attributes.uv,
				C = g.attributes.color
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
					if (C) b.col.push(C.getX(k), C.getY(k), C.getZ(k))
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
			if (b.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(b.col, 3))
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
	/** to：推倒時碎塊飛向誰 { id, x, z }；沒給就散落在原地 */
	function shatter(P0, to) {
		if (P0.state !== 'intact') return
		P0.state = 'gone'
		P0.group.visible = false
		const { x, z } = P0
		P0.chunks.forEach((c, i) => {
			const a = Math.atan2(c.at.z, c.at.x)
			c.g.visible = true
			c.rest = false
			c.k = 1
			c.g.scale.setScalar(1)
			c.fling = !!to && i % 4 !== 0
			c.g.position.copy(c.at).add(P0.group.position)
			c.g.rotation.set(0, 0, 0)
			// 飛行時間固定，遠近都砸得到
			const t = 0.52
			if (c.fling)
				c.v.set(
					(to.x - x) / t + Math.cos(a) * 1.1,
					3.4 + (i % 3) * 0.9,
					(to.z - z) / t - (i % 2) * 1.4,
				)
			else c.v.set(Math.cos(a) * 2.4, 1.4 + (i % 4) * 0.7, 0.4 + Math.sin(a) * 2.0)
			c.w.set(Math.sin(a) * 5, Math.cos(a) * 3, Math.sin(a * 2) * 4.5)
		})
		hooks.sparks({
			x,
			y: 1.6,
			z,
			count: 70,
			speed: 6,
			color: P0.look.dust,
			life: 0.8,
			spread: 1.0,
			size: 0.034,
		})
		hooks.sound(P0.look.sound)
		if (to) {
			tipT = 500
			tipFoe = to.id
		}
	}

	/** 對齊伺服器狀態。instant：剛載入或重開，不播演出 */
	function sync(S, instant) {
		if (!S || !S.props) return
		let falling = 0
		S.props.forEach((c, i) => {
			const P0 = pillars[i]
			if (!P0) return
			P0.burn = c.standing ? c.burn || 0 : 0
			if (instant) P0.heat = P0.burn ? 1 : 0
			if (c.standing) {
				if (P0.hold > 0 && !instant && P0.x === c.x && P0.z === c.z) return
				if (P0.state === 'intact' && P0.x === c.x && P0.z === c.z) return
				P0.x = c.x
				P0.z = c.z
				P0.state = 'intact'
				P0.fall = instant || !P0.look.drops ? 0 : FALL + FALL_GAP * falling++
				P0.group.position.set(c.x, TOP - 0.06 + (P0.fall ? 9 : 0), c.z)
				P0.group.visible = true
				for (const k of P0.chunks) {
					k.g.visible = false
					k.rest = true
				}
			} else if (P0.state === 'intact') {
				if (instant) {
					P0.state = 'gone'
					P0.group.visible = false
				} else shatter(P0, null)
			}
		})
		if (!S.props.length)
			for (const P0 of pillars) {
				P0.state = 'none'
				P0.group.visible = false
			}
		const up = !S.cover || S.cover.wall !== 0
		if (wall.visible && !up && !instant) {
			for (const x of [3.9, 4.7, 5.5]) {
				hooks.sparks({
					x,
					y: 1.2,
					z: 4.8,
					count: 50,
					speed: 5,
					color: 0xd8b48a,
					life: 0.9,
					spread: 1,
					size: 0.034,
				})
				hooks.smoke({ x, y: 0.9, z: 4.9, size: 2.4, color: 0x6a5a58, vy: 0.8, life: 1500 })
			}
			hooks.sound('collapse')
			hooks.onRubble(true, null)
		}
		wall.visible = up
	}

	/** f: { close（特寫中）, dv, a, b（兩組範圍）, burn（主角的引信燒掉幾成）, othersBurn（others 每個範圍各自燒掉幾成）, odds（a 的機率）, hot, menace／restless（主角／其他敵人多快要出手 0～1）, heroes（uid → 位置）, plan, me } */
	function update(f) {
		const dv = f.dv,
			dt = dv / 1000,
			k = 1 - Math.exp(-dv * 0.01)
		const u = ground.fx
		const put = (list, x, y) => {
			x.value.fromArray(shapeVec(list[0], f.heroes))
			y.value.fromArray(shapeVec(list[1], f.heroes))
		}
		if (f.a) put(f.a, u.uA0, u.uA1)
		if (f.b) put(f.b, u.uB0, u.uB1)
		// 越快出手，地上的範圍閃得越急越亮
		const beat = lead.step(dt, f.menace),
			beatOther = rest0.step(dt, f.restless)
		const strong = (p) => lerp(0.42, 1, Math.min(1, Math.max(0, (p - 0.3) / 0.4)))
		shown.a += ((f.a ? (f.hot ? 1.2 : strong(f.odds) * beat) : 0) - shown.a) * k
		shown.b += ((f.b ? strong(1 - f.odds) * beat : 0) - shown.b) * k
		shown.hot += ((f.hot ? 1 : 0) - shown.hot) * k
		u.uOnA.value = shown.a
		u.uOnB.value = shown.b
		u.uHot.value = shown.hot
		ground.visible = shown.a > 0.01 || shown.b > 0.01
		const rest = f.others || []
		// 火線從源頭往外燒，燒到邊就是出手的時候
		const burn = f.hot ? 0 : f.burn || 0
		u.uBurn.value.set(burn, burn, burn, burn)
		if (rest.length) {
			OTHERS.forEach((n, i) => others.fx[n].value.fromArray(shapeVec(rest[i], f.heroes)))
			others.fx.uBurn.value.fromArray(OTHERS.map((_, i) => f.othersBurn[i] || 0))
		}
		shownOthers += ((rest.length ? 0.85 * beatOther : 0) - shownOthers) * k
		others.fx.uOnA.value = others.fx.uOnB.value = shownOthers
		others.visible = shownOthers > 0.01
		mark(f.plan)
		if (f.goal) lay(beacon, f.goal.x, f.goal.z, 1.7 + 0.8 * Math.sin(uTime.value * 4.5))
		else show(beacon, 0)
		if (f.me) lay(here, f.me.x, f.me.z, 0.55)
		else show(here, 0)
		if (tipT > 0) {
			tipT -= dv
			if (tipT <= 0) hooks.onRubble(false, tipFoe)
		}
		for (const P0 of pillars) {
			if (!P0.fall || P0.state !== 'intact') continue
			P0.fall = Math.max(0, P0.fall - dv)
			const q = Math.min(1, P0.fall / FALL)
			P0.group.position.y = TOP - 0.06 + 9 * (1 - (1 - q) ** 2)
			if (P0.fall) continue
			hooks.sparks({
				x: P0.x,
				y: 0.5,
				z: P0.z,
				count: 46,
				speed: 4,
				dy: 2,
				color: P0.look.dust,
				life: 0.6,
				spread: 0.9,
				size: 0.03,
			})
			hooks.sound(P0.look.sound)
		}
		for (const P0 of pillars) P0.hold = Math.max(0, (P0.hold || 0) - dv)
		burnProps(dv, f.close)
		for (const { chunks } of pillars)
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
					if (!onFloor(c.g.position)) {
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
		ready,
		sync,
		update,
		lift,
		shards: () => (pillars[0] ? pillars[0].chunks.map((c) => c.g) : []),
		/** 特寫時藏起擋在鏡頭與主角之間的落地碎塊；star 為 null 表示全部顯示 */
		clearView(cam, star) {
			for (const m of wall.children) {
				const on =
					star &&
					(Math.hypot(cam.x - m.position.x, cam.z - m.position.z) < 2.2 ||
						BossCine.segDist(cam, star, m.position) < 1.3)
						? 0
						: 1
				m.traverse((o) => (o.layers.mask = on))
			}
			for (const { chunks } of pillars)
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
		/** 推倒第 i 根：碎塊飛向 to */
		topple(i, to) {
			if (!pillars[i]) return
			shatter(pillars[i], to)
			// 伺服器還沒回覆前，舊的現況不能把它又立回來
			pillars[i].hold = 1500
		},
		/** 魔王第一刀砸在第 i 根上 */
		breakPillar(i) {
			if (pillars[i]) shatter(pillars[i], null)
		},
		/** 擋住鏡頭時淡出（1＝完整）。變淡時不寫深度，否則後面的光點與火花會被整片吃掉 */
		seePillar(i, v) {
			for (const m of pillars[i] ? pillars[i].mats : []) {
				m.opacity = v
				m.depthWrite = v > 0.98
			}
		},
		standing: () => pillars.filter((p) => p.state === 'intact'),
		pillars,
		relief,
		wall,
	}
}
