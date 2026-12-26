// 戰場地面：石橋、兩側岩台、高台與梯子、斷牆、可推倒的石柱、範圍預告與走位標記。形狀一律讀規則資料
import { Relief } from './relief.js'
import { fxMesh, fxTime as uTime } from '../gfx/fx.js'
import { chunkHidden, wallHidden } from './camera/clearance.js'
import { space } from './camera/space.js'
import { BossCine } from './core.js'
import { PROP_LOOKS } from './propLooks.js'
import { buildSet, rebuildSet, SetKit } from '../set/index.js'
import { groundAt, zoneAt } from '../../src/rules/heights.js'
import { encloses, heartOf, tiles } from '../../src/rules/outline.js'

/** 規則的範圍 → 著色器參數（見 fx.glsl 的 inside） */
const SLAB = 10
/** 同時最多幾個敵人的預告，主角不算；規則那邊的上限見 test/throng.spec.ts */
export const MOST_RIVALS = 6
export function shapeVec(s, heroes) {
	if (!s) return [0, 0, 0, 0]
	if (s.type === 'ring') return [1, s.from, s.to, 0]
	if (s.type === 'beam') return [2, s.angle, s.half, s.far || 0]
	if (s.type === 'disc') return [3, s.x, s.z, s.r]
	// 第一個數放不下種類以外的東西：長方形的半寬加在種類上
	if (s.type === 'slab') return [SLAB + s.hx, s.x, s.z, s.hz]
	const at = heroes[s.uid]
	return at ? [3, at.x, at.z, 0.95] : [0, 0, 0, 0]
}

BossCine.createTerrain = (THREE, env) => {
	'use strict'
	const { lerp } = BossCine
	const { stageRig, causeway, stone, hooks, load, ink, flames, props: tools } = env
	let def = env.def
	const TOP = 0.35
	let FLOOR = def.floor
	const onFloor = (p) => FLOOR.some((r) => encloses(r, p)) || (Math.abs(p.x) < 3.7 && p.z > -4)
	/** 這裡的地面比橋面高多少 */
	function lift(x, z) {
		const q = zoneAt(def, { x, z })
		return (q && q.y) || 0
	}
	/** 不算疊在上面的那幾層：敵人走在這個高度 */
	const under = (x, z) => groundAt(def, { x, z })

	// ── 石橋與岩台：鋪法在布景資料，這裡只交出工具 ──
	const relief = space().relief || new Relief(-7, 7, -5, 11)
	const kit = new SetKit({
		THREE,
		stageRig,
		causeway,
		stone,
		earth: env.earth,
		plank: env.plank,
		masonry: env.masonry,
		fx: hooks,
		/** 橫過頭上的東西，俯視時淡出：[{ object, mats }] */
		above: [],
		/** 立在場中、擋到自己時要淡出的東西：[{ object, mats }] */
		near: [],
		cloth: env.cloth,
		dyed: env.dyed,
		hung: env.hung,
		paper: env.paper,
		feather: env.feather,
		glower: env.glower,
		def,
		load,
		ink,
		relief,
	})
	buildSet(kit, env.set)
	const wall = kit.wall

	// ── 範圍預告：一張貼著地面的網，形狀由著色器依規則畫 ──
	/** 只鋪在站得到的地面上；地塌了要重鋪，不然範圍會浮在半空 */
	function sheet() {
		const geo = new THREE.BufferGeometry(),
			at = [],
			idx = []
		for (const r of FLOOR) {
			const wide = r.x1 - r.x0
			if (wide < 0.5) continue
			const pad = r.z1 - r.z0 > 8 ? 0.34 : 0,
				mid = heartOf(r),
				y = TOP + 0.035 + (r.y ?? under(mid.x, mid.z)),
				n = at.length / 3
			if (r.edge) {
				const { ring, idx: own } = tiles(r)
				for (const p of ring) at.push(p.x, y, p.z)
				for (let i = 0; i < own.length; i += 3) idx.push(n + own[i], n + own[i + 2], n + own[i + 1])
				continue
			}
			at.push(r.x0 - pad, y, r.z0 - pad, r.x1 + pad, y, r.z0 - pad)
			at.push(r.x1 + pad, y, r.z1, r.x0 - pad, y, r.z1)
			idx.push(n, n + 2, n + 1, n, n + 3, n + 2)
		}
		geo.setAttribute('position', new THREE.Float32BufferAttribute(at, 3))
		geo.setIndex(idx)
		return geo
	}
	const geo = sheet()
	const ground = fxMesh(geo, 'zones', 5)
	const { at: foeAt } = def.foes[0]
	ground.fx.uBoss.value.set(foeAt.x, 0, foeAt.z)
	stageRig.add(ground)
	/** 其他敵人的預告：一個敵人一張網，兩種可能都畫，圓環與直線從他自己站的地方量 */
	const rivals = Array.from(
		{ length: Math.min(MOST_RIVALS, def.foes.filter((q) => !q.echo).length - 1) },
		() => {
			const mesh = fxMesh(geo, 'zones', 5)
			mesh.visible = false
			stageRig.add(mesh)
			return { id: null, mesh, on: 0, odds: 0.5 }
		},
	)
	/** 排在後面的行程：已經公布、還沒輪到，畫得很淡 */
	const later = fxMesh(geo, 'zones', 4)
	later.visible = false
	stageRig.add(later)
	let shownLater = 0
	/** 好幾組疊在一起時各畫淡一點，地面與影子才看得見 */
	const SHARE = 0.6
	let crowd = 1
	// 分身的預告：和本尊同一種畫法、同一個亮度，看不出差別。被照穿的由 update 的呼叫端拿掉
	const ghosts = def.foes
		.filter((q) => q.echo)
		.map(({ id }) => {
			const mesh = fxMesh(geo, 'zones', 5)
			mesh.visible = false
			stageRig.add(mesh)
			return { id, mesh, on: 0 }
		})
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
	function decal(w, order, kind = 'plan') {
		const m = fxMesh(new THREE.PlaneGeometry(w, w), kind, order)
		m.fx.uSize.value.set(w, w, 0)
		m.rotation.x = -Math.PI / 2
		stageRig.add(m)
		return m
	}
	const goal = decal(1.5, 7),
		here = decal(1.25, 7),
		beacon = decal(2.3, 6), // 教學示範的落點
		dots = Array.from({ length: 18 }, () => decal(0.36, 7)),
		// 風會把人帶到哪：一串往下風處流動的點，掉得下去就變紅
		drift = Array.from({ length: 7 }, () => decal(0.42, 7, 'waft')),
		stop = decal(1.1, 7, 'waft')
	const CALM = new THREE.Color(0xa9d3e6),
		PERIL = new THREE.Color(0xff4a2a)
	/** gust：{ from, to, fell, held, strong（自己搧的，畫得明顯些） } 或 null */
	function blow(gust) {
		const far = gust ? Math.hypot(gust.to.x - gust.from.x, gust.to.z - gust.from.z) : 0,
			on = far > 0.15,
			tint = gust?.fell ? PERIL : CALM,
			bold = gust?.strong ? 2.4 : 1
		drift.forEach((m, i) => {
			const k = ((i + ((uTime.value * 1.4) % 1)) / drift.length) % 1
			if (!on || far < k * 0.4) return show(m, 0)
			m.fx.uCol.value.copy(tint)
			m.scale.setScalar(bold)
			lay(
				m,
				lerp(gust.from.x, gust.to.x, k),
				lerp(gust.from.z, gust.to.z, k),
				Math.sin(k * Math.PI) * 1.2 * bold,
			)
		})
		stop.fx.uCol.value.copy(tint)
		if (on) lay(stop, gust.to.x, gust.to.z, gust.fell ? 1.1 + 0.4 * Math.sin(uTime.value * 8) : 0.7)
		else show(stop, 0)
	}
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
	/** 場地可以換掉某一種的長相，規則不變 */
	const looks = { ...PROP_LOOKS, ...env.looks }
	/** 長到一半的樣子 */
	function raise(P0) {
		const { look } = P0
		look.grow(P0.group, 1 - P0.grow / look.grows, TOP - 0.06, P0.tall * look.size[1])
	}
	function addProp(kind, proto, ruin) {
		const look = looks[kind]
		const g = new THREE.Group()
		g.visible = false
		stageRig.add(g)
		const P0 = {
			group: g,
			chunks: [],
			mats: [],
			x: 0,
			z: 0,
			state: 'none',
			seen: 1,
			look,
			fall: 0,
			grow: 0,
		}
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
		P0.wheels = []
		p.traverse((o) => o.name.startsWith('wheel') && P0.wheels.push(o))
		P0.tall = new THREE.Box3().setFromObject(proto).max.y || 1
		if (!look.wheel) fracture(P0, p)
		if (ruin) {
			P0.ruin = ruin.clone(true)
			P0.ruin.rotation.y = p.rotation.y
			P0.ruin.visible = false
			stageRig.add(P0.ruin)
		}
		return P0
	}
	/** 全部模型到齊才照規則的順序建：畫面的第 i 個就是 room.props[i] */
	const ready = Promise.all(
		def.props.map(({ kind }) => {
			const look = looks[kind]
			return load(look.file).then(
				(res) => res && { whole: look.dress(res.scene, tools), ruin: look.ruin(res.scene, tools) },
			)
		}),
	).then((models) => {
		def.props.forEach(({ kind, count, spots, opening = count }, n) => {
			const sure = !looks[kind].drops && opening === count && spots.length === count
			for (let i = 0; i < count; i++) {
				addProp(kind, models[n]?.whole || new THREE.Group(), models[n]?.ruin)
				if (sure) pillars.at(-1).spot = spots[i]
			}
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
				const { x, y, z } = P0.group.position
				at.setXYZ(n, x + f.x, lit > 0.02 ? y + f.y : -50, z + f.z)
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
		if (P0.ruin) {
			P0.ruin.position.set(x, TOP - 0.06, z)
			P0.ruin.visible = onFloor({ x, z })
		}
		if (to) {
			tipT = 500
			tipFoe = to.id
		}
	}

	// ── 有輪子的：沿著軌道滾到新的地方 ──
	/** 每毫秒幾公尺 */
	const ROLL = 0.0125
	/** 停在 at 的車頭朝哪：順著它底下那條軌道 */
	function heading(at) {
		const rail = (def.rails || []).find(
			({ from, to }) =>
				Math.abs((at.x - from.x) * (to.z - from.z) - (at.z - from.z) * (to.x - from.x)) <
				0.3 * Math.hypot(to.x - from.x, to.z - from.z),
		)
		return rail ? Math.atan2(rail.to.x - rail.from.x, rail.to.z - rail.from.z) : 0
	}
	/** 第 i 個滾到 to，要花 ms 毫秒；hits：撞停在誰身上；spill：一路把貨甩到兩旁 */
	function roll(i, to, ms, hits, spill) {
		const P0 = pillars[i]
		if (!P0?.look.wheel || P0.state !== 'intact') return
		if (P0.x === to.x && P0.z === to.z) return
		const from = { x: P0.group.position.x, z: P0.group.position.z },
			far = Math.hypot(to.x - from.x, to.z - from.z)
		P0.x = to.x
		P0.z = to.z
		P0.run = { from, to, far, ms: ms || far / ROLL, t: 0, hits, spill }
		// 伺服器還沒回覆前，舊的現況不能把它拉回去
		P0.hold = P0.run.ms + 1500
		hooks.sound('trundle')
	}
	function stepRoll(P0, dv) {
		const { run, group, look } = P0
		if (!run) return
		run.t += dv
		const k = Math.min(1, run.t / run.ms),
			// 一推就衝出去，路上不減速
			q = k < 0.2 ? (k * k) / 0.4 / 0.9 : (k - 0.1) / 0.9,
			gone = run.far * q,
			way =
				Math.sign(
					(run.to.x - run.from.x) * Math.sin(heading(run.to)) +
						(run.to.z - run.from.z) * Math.cos(heading(run.to)),
				) || 1
		group.position.x = lerp(run.from.x, run.to.x, q)
		group.position.z = lerp(run.from.z, run.to.z, q)
		// 接縫一節一節，車身跟著跳
		group.position.y = TOP - 0.06 + Math.abs(Math.sin(gone * 2.6)) * 0.022
		for (const w of P0.wheels) w.rotation.x = (P0.spun || 0) + (way * gone) / look.wheel
		run.puff = (run.puff || 0) - dv
		if (run.puff <= 0) {
			run.puff = 45
			const h = heading(run.to)
			for (const s of [-0.42, 0.42])
				hooks.sparks({
					x: group.position.x + Math.cos(h) * s,
					y: TOP + 0.12,
					z: group.position.z - Math.sin(h) * s,
					count: 5,
					speed: 2.4,
					dy: 1.2,
					color: 0xffb060,
					life: 0.35,
					spread: 0.2,
					size: 0.014,
				})
		}
		if (run.spill && run.puff === 45) {
			// 車上的煤一路往兩旁甩出去
			const h = heading(run.to)
			for (const s of [-1, 1])
				hooks.smoke({
					x: group.position.x + Math.cos(h) * s * 0.9,
					y: TOP + 0.5,
					z: group.position.z - Math.sin(h) * s * 0.9,
					vx: Math.cos(h) * s * 3.4,
					vz: -Math.sin(h) * s * 3.4,
					vy: 0.3,
					size: 0.9,
					color: 0x2c2421,
					life: 900,
				})
		}
		if (k < 1) return
		P0.spun = P0.wheels[0]?.rotation.x || 0
		P0.run = null
		P0.jolt = 1
		hooks.onCrash(run.to, run.hits)
	}
	/** 急停：車尾翹一下再落回去 */
	function settleCart(P0, dv) {
		if (!P0.jolt) return
		P0.jolt = Math.max(0, P0.jolt - dv / 420)
		P0.group.rotation.x = Math.sin(P0.jolt * Math.PI) * 0.09 * P0.jolt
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
				if (P0.hold > 0 && !instant && P0.look.wheel) return
				if (P0.hold > 0 && !instant && P0.x === c.x && P0.z === c.z) return
				if (P0.state === 'intact' && P0.x === c.x && P0.z === c.z) return
				if (P0.state === 'intact' && P0.look.wheel && !instant) return roll(i, c)
				P0.run = null
				if (P0.look.wheel) P0.group.rotation.y = heading(c)
				P0.x = c.x
				P0.z = c.z
				P0.state = 'intact'
				P0.fall = instant || !P0.look.drops ? 0 : FALL + FALL_GAP * falling++
				P0.grow = instant ? 0 : P0.look.grows
				P0.group.scale.setScalar(1)
				P0.group.position.set(c.x, TOP - 0.06 + (P0.fall ? 9 : 0), c.z)
				if (P0.grow) raise(P0)
				if (P0.ruin) P0.ruin.visible = false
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
				if (P0.ruin) P0.ruin.visible = false
				// 開打前就知道會立在哪的（柱子），先立給人看：沒有柱子的拱廊會懸在半空
				if (!P0.spot) continue
				P0.group.scale.setScalar(1)
				P0.group.position.set(P0.spot.x, TOP - 0.06, P0.spot.z)
				P0.group.visible = true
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

	/** 其他敵人各自的範圍；同一個人一直用同一張網，換人才重新淡入 */
	function stepRivals(f, beat, strong, put, k) {
		const list = f.rivals || [],
			// 人一多，每一組都畫淡一點，不然整片地都是紅的
			calm = 0.85 / Math.max(1, list.length * 0.55)
		for (const x of list) {
			if (rivals.some((r) => r.id === x.id)) continue
			const free = rivals.find((r) => !list.some((q) => q.id === r.id))
			if (free) Object.assign(free, { id: x.id, on: 0 })
		}
		for (const r of rivals) {
			const x = list.find((q) => q.id === r.id),
				w = r.mesh.fx
			r.on += ((x ? 1 : 0) - r.on) * k
			r.mesh.visible = r.on > 0.01
			if (x) {
				w.uBoss.value.set(x.x, 0, x.z)
				put(x.a, w.uA0, w.uA1)
				put(x.b, w.uB0, w.uB1)
				w.uBurn.value.setScalar(x.burn || 0)
				r.odds = x.odds
			}
			w.uOnA.value = r.on * calm * beat * strong(r.odds)
			w.uOnB.value = r.on * calm * beat * strong(1 - r.odds)
		}
	}
	/** f: { move（主角亮出來的招）, close（特寫中）, dv, a, b（兩組範圍）, burn（主角的引信燒掉幾成）, at（主角站在哪）, rivals（其他敵人的預告 { id, x, z, a, b, burn, odds }）, odds（a 的機率）, hot, menace／restless（主角／其他敵人多快要出手 0～1）, heroes（uid → 位置）, plan, me } */
	function update(f) {
		const dv = f.dv,
			dt = dv / 1000,
			k = 1 - Math.exp(-dv * 0.01)
		for (const piece of kit.pieces) piece.step(dv, f)
		const u = ground.fx
		const put = (list, x, y) => {
			x.value.fromArray(shapeVec(list[0], f.heroes))
			y.value.fromArray(shapeVec(list[1], f.heroes))
		}
		if (f.at) u.uBoss.value.set(f.at.x, 0, f.at.z)
		if (f.a) put(f.a, u.uA0, u.uA1)
		if (f.b) put(f.b, u.uB0, u.uB1)
		// 越快出手，地上的範圍閃得越急越亮
		const beat = lead.step(dt, f.menace),
			beatOther = rest0.step(dt, f.restless)
		const strong = (p) => lerp(0.42, 1, Math.min(1, Math.max(0, (p - 0.3) / 0.4)))
		shown.a += ((f.a ? (f.hot ? 1.2 : strong(f.odds) * beat) : 0) - shown.a) * k
		shown.b += ((f.b ? strong(1 - f.odds) * beat : 0) - shown.b) * k
		shown.hot += ((f.hot ? 1 : 0) - shown.hot) * k
		crowd += ((f.ghosts?.length ? SHARE : 1) - crowd) * k
		u.uOnA.value = shown.a * crowd
		u.uOnB.value = shown.b * crowd
		u.uHot.value = shown.hot
		ground.visible = shown.a > 0.01 || shown.b > 0.01
		for (const g of ghosts) {
			const x = f.ghosts?.find((q) => q.id === g.id),
				w = g.mesh.fx
			g.on += ((x ? 1 : 0) - g.on) * k
			g.mesh.visible = g.on > 0.01
			if (x) {
				w.uBoss.value.set(x.x, 0, x.z)
				put(x.a, w.uA0, w.uA1)
				if (x.b) put(x.b, w.uB0, w.uB1)
			}
			w.uOnA.value = shown.a * g.on * crowd
			w.uOnB.value = shown.b * g.on * crowd
			w.uHot.value = shown.hot
			w.uBurn.value.setScalar(f.hot ? 0 : f.burn || 0)
		}
		stepRivals(f, beatOther, strong, put, k)
		// 火線從源頭往外燒，燒到邊就是出手的時候
		const burn = f.hot ? 0 : f.burn || 0
		u.uBurn.value.set(burn, burn, burn, burn)
		if (f.later) {
			later.fx.uBoss.value.copy(u.uBoss.value)
			put(f.later, later.fx.uA0, later.fx.uA1)
		}
		shownLater += ((f.later ? 0.2 : 0) - shownLater) * k
		later.fx.uOnA.value = shownLater
		later.visible = shownLater > 0.01
		mark(f.plan)
		blow(f.gust)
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
		for (const P0 of pillars) {
			if (!P0.grow) continue
			P0.grow = Math.max(0, P0.grow - dv)
			raise(P0)
		}
		for (const P0 of pillars) {
			stepRoll(P0, dv)
			settleCart(P0, dv)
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
		/** 頭上還繃著的弦 [{ id, from, to }]（舞台座標） */
		wires: () => kit.pieces.flatMap((piece) => piece.wires?.() ?? []),
		/** 在旁邊看的龐然大物各用哪個聲音，見 set/lurker.js */
		lurkers: () => kit.pieces.flatMap((piece) => piece.voice || []),
		/** 告訴場上每一件零件發生了什麼，見 Piece.on */
		tell: (event) => kit.tell(event),
		update,
		lift,
		under,
		shards: () => (pillars[0] ? pillars[0].chunks.map((c) => c.g) : []),
		/** 特寫時藏起擋在鏡頭與主角之間的落地碎塊；star 為 null 表示全部顯示 */
		clearView(cam, star) {
			for (const m of wall.children) {
				const on = wallHidden(cam, star, m.position) ? 0 : 1
				m.traverse((o) => (o.layers.mask = on))
			}
			for (const { chunks } of pillars)
				for (const c of chunks) {
					c.g.layers.mask = chunkHidden(cam, star, c.g.position, c.fling) ? 0 : 1
				}
		},
		/** 推出去的車，見 roll。回傳幾毫秒之後到 */
		roll(i, to, { ms, hits, spill } = {}) {
			roll(i, to, ms, hits, spill)
			return pillars[i]?.run?.ms || 0
		},
		/** 車從現在的地方跑到 to 要多久（毫秒） */
		trip(i, to) {
			const at = pillars[i]?.group.position
			return at ? Math.hypot(to.x - at.x, to.z - at.z) / ROLL : 0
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
			if (!pillars[i]) return
			// 這一下還沒結算，伺服器那邊它還立著：別讓下一次同步又把它立回來
			pillars[i].hold = 4000
			shatter(pillars[i], null)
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
		above: kit.above,
		near: kit.near,
		wall,
		/** 換 Layout 之後重鋪灰盒，高度與能走的範圍跟著規則走 */
		reshape(next) {
			def = next
			FLOOR = def.floor
			kit.def = def
			const old = ground.geometry
			// 腳下的地被砌掉了，躺在那裡的殘骸也跟著不見
			for (const { ruin } of pillars) if (ruin?.visible) ruin.visible = onFloor(ruin.position)
			ground.geometry = later.geometry = sheet()
			for (const r of [...rivals, ...ghosts]) r.mesh.geometry = ground.geometry
			old.dispose()
			rebuildSet(kit, env.set)
			space().zones = def.zones
			space().version += 1
		},
	}
}
