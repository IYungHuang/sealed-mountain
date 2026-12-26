// 場上的敵人：各自的模型、受力、命中光、倒下與轉身。舞台只認得 FoeActor，不管牠是山一樣大還是跟人一樣高。
import { Leaning } from './leaning.js'
import { Color, Vector3 } from 'three/webgpu'
import { createCloth } from './cloth.js'
import { BossCine } from './core.js'
import { CoatLayer } from './coats.js'
import { Feeling } from './temper.js'
import { Duel, GiantFrame, STRAIGHT, SkyDuel, SwarmDuel } from './duel.js'
import { space } from './camera/space.js'
import { Perch } from './perch.js'
import { Route } from './route.js'
import { Buttress } from './buttress.js'
import { GazeLayer } from './pose/gaze.js'
import { PoseStack } from './pose/layer.js'
import { PressLayer } from './pose/press.js'
import { FALLEN, SheddingLayer } from './pose/shedding.js'

const { clamp, lerp, smooth } = BossCine
const TINT = new Color()
const AT = new Vector3()

export class FoeActor {
	/** env：{ THREE, id, look, at, parent, hit, ember, lift, sight, onStir（換到更急的一段時）, onImpact（{ at, power, kind }：打到地上或踩下一步） } */
	constructor(env) {
		this.env = env
		this.id = env.id
		/** 誰的分身；沒有就是本尊 */
		this.echo = env.echo
		/** 看得見多少 0～1：分身散掉、換位置時化進黑暗裡 */
		this.veil = 1
		this.look = env.look
		this.hit = env.hit
		/** 腳下的位置；會移動的敵人每幀更新 */
		this.at = { x: env.at.x, z: env.at.z }
		this.anim = null
		this.group = new env.THREE.Group()
		this.slot = new env.THREE.Group()
		this.group.add(this.slot)
		env.parent.add(this.group)
		// 受力：先頂住一瞬，再被推開、晃回來。z 往後、x 往側
		this.body = { z: 0, x: 0, vz: 0, vx: 0, pz: 0, px: 0, wait: 0, amp: 0 }
		this.lit = 0
		this.litCol = 0xffffff
		this.sink = 0
		this.facing = 0
		this.rear = 0
		/** 忍到第幾段了 */
		this.feeling = new Feeling(this.look.temper)
		/** 盯著誰（舞台座標）；null 是四處張望 */
		this.watch = null
		this.free = 1
		this.pose = null
		/** 正被瞄著：對方手上元素的顏色，null 是沒有 */
		this.aimed = null
		this.coats = new CoatLayer(env.fx)
		/** 正在演的一段過場動作 { clip, length, t（秒）, hold }；due：演完要走到哪 */
		this.scene = this.due = this.mark = null
		/** 有沒有上過場：一開始就不在的，不必先亮著再淡掉 */
		this.met = false
		/** 蓄力時兵器舉到哪（動作時間）與後收多少，揮擊從這裡接 */
		this.raised = this.raisedRear = 0
		/** 站姿播到哪（秒），見 BossLook.stances */
		this.breath = 0
		const { buttress } = env.look
		/** 牠頂著的東西 */
		this.buttress =
			buttress &&
			new Buttress(
				{
					THREE: env.THREE,
					parent: env.parent,
					onLoose: (at) => this.crumble(at, 5),
					onRelease: (at) => this.crumble(at, 2),
					onCrumb: (at, { count, size }) => {
						this.shake(at, 0.5)
						for (let i = 0; i < count; i++) env.rubble?.drop(at, size(), 0.6, buttress.spill)
					},
					onCatch: (at) => {
						this.crumble(at, 4)
						this.rock(0.12, 0, 40)
					},
				},
				buttress,
			)
		/** 手上的東西舉得多高 0～1，見 lantern.js */
		this.lifting = 0
		this.leaning = env.look.leans && new Leaning(env.look.leans)
		/** 哪一招隔著距離打過去、中間看得見什麼，見 reach.js */
		this.reaches = Object.fromEntries(
			Object.entries(env.look.reaches).map(([move, make]) => [move, make(this)]),
		)
		this.reach = null
		/** 正在出的這一招 { D, el, struck（打到第幾段了） }；兵器重的，規則結束後還要把動作收完 */
		this.swing = null
		/** 舉著兵器繃得多緊 0～1 */
		this.strain = 0
		/** 擋住鏡頭時淡出 */
		this.mats = []
		this.seen = 1
	}
	/** 模型載入後掛上來 */
	dress(model, anim) {
		this.slot.add(model)
		this.anim = anim
		this.model = model
		for (const r of Object.values(this.reaches)) r.dress(model)
		this.trappings = this.look.trappings.map((make) => make(this))
		for (const t of this.trappings) t.dress(model)
		const { THREE } = this.env
		this.shell = SheddingLayer.create(THREE, model, this.look.sheds, {
			onLoose: (at) => {
				if (this.look.rocky) this.crumble(this.env.parent.worldToLocal(AT.copy(at)))
			},
			onLand: () => this.env.fx.sound?.('clatter'),
		})
		this.pose = new PoseStack([
			GazeLayer.create(
				THREE,
				model,
				{
					target: () => this.watch && this.env.parent.localToWorld(AT.copy(this.watch)),
					weight: () => this.free,
				},
				this.look.gaze,
			),
			this.buttress &&
				PressLayer.create(THREE, model, this.look.buttress.limb, {
					target: () => this.buttress.wrist(),
					weight: () => this.buttress.held * (1 - this.sink),
				}),
			this.look.lifts &&
				PressLayer.create(THREE, model, this.look.lifts.limb, {
					target: () => this.group.localToWorld(AT.fromArray(this.look.lifts.at)),
					// 動手時放下來，不擋著揮擊
					weight: () => this.lifting * this.free,
				}),
			this.look.leans &&
				PressLayer.create(THREE, model, this.look.leans.limb, {
					target: () => this.env.parent.localToWorld(this.leaning.wrist(AT)),
					weight: () => this.leaning.k,
				}),
			this.shell,
			this.look.drapes ? createCloth(THREE, model) : null,
		])
	}
	/** 撐在牆上的手敲一下 */
	rap() {
		this.leaning?.rap()
	}
	/** 身上一塊石頭鬆脫：灰塵與碎屑。rocks：另外掉幾塊看得見的石頭 */
	crumble(at, rocks = 1) {
		this.shake(at, 1)
		for (let i = 0; i < rocks; i++) this.env.rubble?.drop(at, 0.1 + Math.random() * 0.22, 1.4)
	}
	/** 一陣灰：k 是大小 */
	shake({ x, y, z }, k) {
		const { sparks, smoke } = this.env.fx
		sparks({
			x,
			y,
			z,
			count: Math.round(9 * k),
			speed: 2.4,
			dy: -1,
			color: 0xb9ae98,
			life: 0.9,
			size: 0.09,
			spread: 0.7,
		})
		smoke({ x, y, z, size: 1.7 * k, color: 0x77706a, vy: -0.5, life: 1100 })
	}
	/** 一招用的座標：跟這個敵人對打時，畫面怎麼轉 */
	frameFor(home, at) {
		if (!space().aimGiant) return STRAIGHT
		return new GiantFrame(home, at || this.at, this.look.chest, this.env.sight)
	}
	/** 代打的招：主角是被圍住的人，敵人留在後面看。鏡頭只跟人身前那一團轉 */
	helpedFrame(home) {
		const x = this.at.x - home.x,
			z = this.at.z - home.z,
			k = Math.min(1, 3 / (Math.hypot(x, z) || 1))
		return new SwarmDuel(home, { x: home.x + x * k, z: home.z + z * k }, 2.1, this.env.sight)
	}
	/** 看全場的鏡頭要當牠有多高（公尺）：規則說的高度，加上比一般大出來的部分 */
	get towers() {
		return (this.high || 0) + (this.look.size - 1) * 7
	}
	/** 推一把。a：後仰的幅度；side：往側；stop：先頂住多久 */
	rock(a, side, stop) {
		const b = this.body
		b.pz = Math.min(1.3, b.pz + a)
		b.px += a * side
		b.wait = Math.max(b.wait, stop)
		b.amp = stop / 150
	}
	glow(v, col) {
		this.lit = Math.max(this.lit, v)
		if (col !== undefined) this.litCol = col
	}
	stepBody(dv) {
		const b = this.body
		if (b.wait > 0) {
			b.wait -= dv
			return
		}
		// 15.5：讓第一次後仰的最遠處剛好等於給的幅度；回來時會略微往前過頭，才有體重
		b.vz += b.pz * 15.5
		b.vx += b.px * 15.5
		b.pz = b.px = 0
		for (let left = Math.min(dv, 100) / 1000; left > 0; left -= 0.008) {
			const h = Math.min(0.008, left)
			b.vz += (-81 * b.z - 8.1 * b.vz) * h
			b.vx += (-81 * b.x - 8.1 * b.vx) * h
			b.z += b.vz * h
			b.x += b.vx * h
		}
	}
	/** 演一段過場動作（造型的 transitions）。造型沒有這一段回傳 false，照平常的方式起身或倒下 */
	perform(name, { hold = false, to = null } = {}) {
		const show = name && this.look.transitions[name]
		this.scene = show ? { clip: show.clip, length: show.length, t: 0, hold } : null
		this.due = to
		return !!show
	}
	/** 過場裡站到指定的位置、朝指定的方向，演完那一段才回到規則說的地方。mark：{ x, z, facing } */
	stand(mark) {
		if (this.scene) this.mark = mark
	}
	/** 過場走多久了；演的時候不算倒下，姿勢都由它決定 */
	stepScene(f) {
		const s = this.scene
		if (!s) return
		s.t += f.dv / 1000
		if (f.strike || (s.t >= s.length && !s.hold)) this.scene = this.mark = null
		else {
			f.down = false
			if (this.mark) Object.assign(f, { spot: this.mark, facing: this.mark.facing })
		}
	}
	calm() {
		const b = this.body
		b.z = b.x = b.vz = b.vx = b.pz = b.px = b.wait = 0
		this.lit = 0
	}
	/**
	 * f：{ dv, time, shakeT, red, strike（正在出手才有）, el, since（最近一次挨打過了幾毫秒，-1 沒有）,
	 *      reel（反擊後仰 0～1）, down, facing, spot,
	 *      stage（忍到第幾段，見 temper.js）, phase（打到第幾階段，規則說的）, watch（盯著誰，舞台座標）, move（預告的招式） }
	 */
	step(f) {
		this.fade(f)
		this.stepScene(f)
		this.follow(f)
		this.leaning?.step(f.dv, !f.down && !f.strike && (f.phase || 0) < this.look.leans.until)
		const D = f.strike,
			reach = (D && this.reaches[D.id]) || null
		if (reach !== this.reach) {
			this.reach?.end()
			reach?.begin()
			this.reach = reach
		}
		// 東西離手後還要走一段，身體的動作整個提早；它打中什麼，停的也不是身體
		const early = reach ? reach.early(D) : 0,
			bp = D
				? BossCine.bossPose(
						f.el + early,
						D.hits,
						early ? [] : D.results,
						D.at,
						D.feintAt,
						this.look.heft,
					)
				: null
		f.early = early
		this.land(D, bp)
		let clip = null,
			t = 0,
			snap = false
		this.rear = 0
		if (bp) {
			this.rear = bp.rear
			clip = bp.clip + this.look.arm(D.id, bp.hit, f.phase || 0)
			t = bp.clipT
			snap = Math.abs(bp.lead) < 20
			// 已經舉著的兵器直接揮下去，不先放下再舉
			if (bp.hit === 0 && bp.lead > BossCine.T.STRIKE_CONTACT && t < this.raised) {
				t = this.raised
				this.rear = Math.min(this.rear, this.raisedRear)
			}
		}
		// 等不及：慢慢把兵器舉起來、身體後收，輪廓越來越燙
		const feel = this.feeling
		// 出手的當下眼睛還燒著，揮完才冷下來
		if (feel.step(f.dv, D ? feel.stage : f.down ? 0 : f.stage || 0, f.time)) {
			this.rock(feel.mood.jolt, 0, 60)
			this.env.onStir?.(this.id, feel.stage)
		}
		const { ember } = this.env
		ember.color.value.copy(feel.color)
		ember.power.value = feel.lit
		ember.reach.value = feel.reach
		if (this.anim) this.anim.mixer.timeScale = D ? 1 : feel.stir
		// 出手時頭慢慢還給動作檔
		this.free = D || f.down ? 0 : 1
		this.watch = feel.mood.stare ? f.watch || null : null
		const shed = D || f.down ? null : feel.sheds(f.dv),
			from = shed && this.model && this.model.getObjectByName(shed.bone)
		if (from) shed.emit(this.env.parent.worldToLocal(from.getWorldPosition(AT)), this.env.fx)
		const poised = D && !bp && f.el < D.hits[0] && this.raised > 0
		if (poised) {
			clip = 'Windup' + this.look.arm(D.id, 0, f.phase || 0)
			t = this.raised
			this.rear = this.raisedRear
		} else if (!D && !this.walking && feel.raise > 0.01) {
			clip = 'Windup' + this.look.arm(f.move, 0, f.phase || 0)
			t = 0.033 + feel.raise + Math.sin(f.time * 9) * 0.03 * feel.raise * feel.stir
			this.rear = feel.lean
			this.raised = t
			this.raisedRear = this.rear
		} else if (!D || (bp && bp.hit > 0)) this.raised = this.raisedRear = 0
		this.shell?.enter(f.down && this.sink > 0.45 ? FALLEN : f.phase || 0)
		this.stepBody(f.dv)
		this.lit *= Math.exp(-f.dv * 0.014)
		this.hit.value
			.setHex(this.litCol)
			.multiplyScalar(this.lit < 0.01 ? 0 : f.red ? this.lit * 0.3 : this.lit)
		// 身體的輪廓也被自己的光照到
		if (feel.stage) {
			const v = Math.min(feel.lit, 2) * feel.mood.halo
			this.hit.value.r += feel.color.r * v
			this.hit.value.g += feel.color.g * v
			this.hit.value.b += feel.color.b * v
		}
		if (this.aimed !== null && !D) {
			TINT.set(this.aimed)
			const v = 0.2 + 0.08 * Math.sin(f.time * 6)
			this.hit.value.r += TINT.r * v
			this.hit.value.g += TINT.g * v
			this.hit.value.b += TINT.b * v
		}
		if (this.sink < 0.15) {
			const worn = f.coats || []
			this.coats.light(this.hit.value, worn, f.time)
			this.coats.step(f.dv, worn, this.coatAt())
		}
		if (!clip && f.since >= 0 && f.since < 480) {
			clip = this.clipFor('hit')
			t = clamp(0.12 + f.since / 1000, 0, 0.6)
			snap = f.since < 30
		}
		this.sink = clamp(this.sink + (f.down ? f.dv / 1500 : -f.dv / this.look.rise), 0, 1)
		if (f.down || (this.sink > 0 && this.look.walks)) {
			clip = this.clipFor('fall')
			t = this.sink * 1.5
			snap = false
		}
		const pace = clip ? null : this.gait()
		if (pace) {
			clip = pace.clip
			t = pace.t
		}
		const stance = clip ? null : this.stanceOf(f)
		if (stance) {
			this.breath = (this.breath + (f.dv / 1000) * feel.stir) % stance.length
			clip = stance.clip
			t = this.breath
		}
		if (this.scene) {
			clip = this.scene.clip
			t = Math.min(this.scene.t, this.scene.length)
			snap = false
		}
		if (this.anim) this.anim.drive(clip, t, snap)
		// 揮下去的時候手才離開
		this.buttress?.step({
			dv: f.dv,
			hold: !(bp && bp.clip === 'Strike'),
			wear: f.wear || 0,
			sink: this.sink,
		})
		this.place(f)
		reach?.step(D, f.el, f.dv)
		for (const t of this.trappings ?? [])
			t.step({
				dv: f.dv,
				phase: f.phase || 0,
				down: f.down && this.sink > 0.45,
				strike: D,
				el: f.el,
			})
	}
	/** 換了位置的不用走的，熄一下再從別處亮起來；散掉的分身就此不見。走過去會讓人一路盯著本尊 */
	fade(f) {
		const gone = f.absent || (this.echo && f.down),
			{ spot } = f
		if (f.absent && !this.met) this.veil = 0
		this.met = true
		if (gone && this.veil === 1 && !f.absent) this.crumble({ ...this.at, y: 1.6 }, 0)
		if (this.echo) f.down = false
		const moved =
			this.look.blinks &&
			!f.strike &&
			spot &&
			Math.hypot(spot.x - this.at.x, spot.z - this.at.z) > 0.8
		this.veil = clamp(this.veil + (gone || moved ? -f.dv / 340 : f.dv / 480), 0, 1)
		if (!moved) return
		if (this.veil > 0) f.spot = { ...this.at }
		else {
			Object.assign(this.at, spot)
			if (this.home) Object.assign(this.home, spot)
			this.facing = f.facing
		}
	}
	place(_f) {}
	/** 沒事的時候擺什麼姿勢 { clip, length } */
	stanceOf(f) {
		return this.look.stanceAt(f.phase || 0)
	}
	/** 挨打與倒下用哪一段動作 */
	clipFor(what) {
		return what === 'hit' ? 'Hit' : 'Fall'
	}
	/** 走路、起飛、落地這類整段的動作 { clip, t }；沒有是 null */
	gait() {
		return null
	}
	/** 正在走去別的地方 */
	get walking() {
		return false
	}
	/** 規則說這一招結束了，重的兵器還沒收完：接著演。被反擊、倒下或輪到牠做別的就作罷 */
	follow(f) {
		const { heft } = this.look,
			s = this.swing
		if (f.strike) {
			if (!s || s.D.id !== f.strike.id || f.el < s.el) this.swing = { struck: -1 }
			Object.assign(this.swing, { D: f.strike, el: f.el })
		} else if (s) {
			const end = s.D.hits[s.D.hits.length - 1] + (heft ? heft.tail : 0)
			s.el += f.dv
			if (!heft || s.el >= end || f.down || f.reel || f.since >= 0) this.swing = null
			else Object.assign(f, { strike: s.D, el: s.el })
		}
	}
	/** 兵器碰到東西的那一刻，每一段只算一次 */
	land(D, bp) {
		const { look, swing } = this
		this.strain =
			bp && bp.clip === 'Windup' && look.heft
				? smooth(look.heft.windup, BossCine.T.STRIKE_CONTACT, bp.lead) * Math.min(1, look.weight)
				: 0
		if (!swing || !bp || bp.clip !== 'Strike' || bp.lead > 0 || swing.struck >= bp.hit) return
		swing.struck = bp.hit
		const power = look.forceOf(D.id, !!D.heavy?.[bp.hit])
		if (power > 0) this.env.onImpact?.({ at: this.blowAt(D), power, kind: 'blow' })
	}
	/** 兵器落在哪 */
	blowAt(D) {
		return D.aim || { x: 0, z: -2 }
	}
	/** 站在 home 的人，兵器迎上去的位置 */
	ahead(home) {
		return { x: home.x * 0.94, z: home.z - 0.95 }
	}
	/** 血條釘在哪 */
	tagAt() {
		return { x: 0, y: this.look.tagY, z: BossCine.HEAD.z }
	}
	/** 身上沾的東西冒在哪 */
	coatAt() {
		return { x: 0, y: 3, z: -3.9, w: 2.6, h: 3 }
	}
	/** 揮擊前閃光的位置 */
	gleamAt(i) {
		return { x: i % 2 ? 1.5 : -1.5, y: 5.0, z: -3.6, size: 2.1 }
	}
	omenAt() {
		return { x: 0, y: 4.6, z: -3.4, size: 3.6 }
	}
}

/** 嵌在場景盡頭的巨型魔王：不會離開原地，整套分鏡以牠為準 */
export class Colossus extends FoeActor {
	constructor(env) {
		super(env)
		this.group.position.set(...this.look.at)
		this.group.rotation.x = this.look.pitch
	}
	place(f) {
		const { look, body, rear } = this,
			sk = look.sinkAt(this.sink),
			cr = f.reel
		// 轉身：有重量，慢慢轉到位
		this.facing += (f.facing - this.facing) * (1 - Math.exp(-f.dv * 0.0022))
		// 頂住的那一瞬間在原地發顫
		const jit = body.wait > 0 && !f.red ? Math.sin(f.shakeT * 0.16) * 0.09 * body.amp : 0
		this.group.position.set(
			jit + body.x * 0.55 + look.at[0],
			look.at[1] +
				Math.sin(f.time * 1.55) * look.sway * this.feeling.stir * (1 - sk) -
				this.feeling.crouch -
				sk * 11,
			look.at[2] + rear * 0.9 - body.z * 0.9 - cr * 0.95 - sk * 1.5,
		)
		this.group.rotation.set(
			look.pitch + rear * 0.14 - body.z * 0.16 - cr * 0.2 - sk * 0.35,
			this.facing + body.x * 0.09,
			cr * 0.05 - body.x * 0.07,
		)
	}
}

/** 站在地上、跟人差不多大的敵人：會躍過來砸、會真的轉身 */
export class Walker extends FoeActor {
	constructor(env) {
		super(env)
		this.home = { ...this.at }
		this.up = 0
		/** 剛躍到哪裡；伺服器說牠到了之前先站著 */
		this.landed = null
		const { walk } = this.look
		/** 走過來的路線；seen：看過第幾次走動了，剛進場不補演 */
		this.route = walk && new Route({ speed: walk.speed, lift: env.under, longest: 1900 })
		this.seen0 = null
		this.next = null
		this.going = null
		this.stepped = 0
		this.perch = new Perch()
		this.group.position.set(this.at.x, 0.35, this.at.z)
	}
	get walking() {
		return !!this.going || this.perch.falling
	}
	gait() {
		const { walk } = this.look,
			{ going } = this
		if (this.perch.falling) return this.perch.way.pose()
		if (!going) return null
		const turn = going.gone / walk.stride,
			k = going.back ? 1 - (turn % 1) : turn % 1
		return { clip: walk.clip, t: k * walk.length }
	}
	/** 伺服器說牠走了一趟：這一招收完才動身 */
	travel(f) {
		const { route, perch } = this
		perch.follow(f.y || 0, this.at, f.spot, this.env.under(f.spot.x, f.spot.z), f.dazed)
		if (perch.falling) return this.descend(f)
		if (!route) return
		// 站穩了才走到規則說的地方
		if (this.due && !this.scene && !f.down && this.sink === 0) {
			if (Math.hypot(this.due.x - this.at.x, this.due.z - this.at.z) > 0.3) this.next = [this.due]
			this.due = null
		}
		if (this.seen0 !== null && f.steps !== this.seen0 && f.path?.length && !f.down)
			this.next = f.path
		this.seen0 = f.steps ?? 0
		if (f.down) {
			this.next = this.going = null
			route.segs.length = 0
			return
		}
		if (this.next && !f.strike) {
			// 剛衝刺或躍砸完：從落地的地方走，不是從起跳的地方
			this.home.x = this.at.x
			this.home.z = this.at.z
			const [to] = this.next,
				end = this.next[this.next.length - 1],
				away = Math.atan2(to.x - this.home.x, to.z - this.home.z) - this.facing
			// 退一小步的時候面朝著人倒著走
			this.back =
				Math.cos(away) < -0.2 && Math.hypot(end.x - this.home.x, end.z - this.home.z) < 2.6
			route.add(this.home, this.next)
			this.next = this.landed = null
			this.stepped = 0
		}
		// 又要出手了：剩下的路趕一趕，別滑過去
		const now = route.done ? null : route.step(f.dv * (f.strike ? 5 : 1), this.home)
		this.going = now && { ...now, back: this.back }
		if (!now) return
		const { stride, beats } = this.look.walk,
			n = Math.floor((now.gone / stride) * beats.length)
		if (n === this.stepped) return
		this.stepped = n
		this.env.onImpact?.({ at: this.at, power: this.look.weight * 0.22, kind: 'step' })
	}
	follow(f) {
		super.follow(f)
		this.travel(f)
	}
	/** 從高處下來的那一段：位置由它說了算，落地那一下震一震 */
	descend(f) {
		const now = this.perch.step(f.dv)
		this.at.x = this.home.x = now.x
		this.at.z = this.home.z = now.z
		this.seen0 = f.steps ?? 0
		if (!now.landed) return
		this.env.fx.smoke({
			x: now.x,
			y: 0.5,
			z: now.z,
			size: 1.1,
			color: 0x77706a,
			vy: 0.4,
			life: 800,
		})
		this.env.onImpact?.({ at: this.at, power: this.look.weight * now.landed, kind: 'blow' })
	}
	blowAt(D) {
		if (D.land) return D.land
		const far = this.look.gap * 0.8
		return {
			x: this.at.x + Math.sin(this.facing) * far,
			z: this.at.z + Math.cos(this.facing) * far,
		}
	}
	/** at：牠會躍到哪裡；沒說就是現在站的地方 */
	frameFor(home, at) {
		// 躍砸看落點；直衝要看得到他從哪裡衝過來
		return new Duel(
			home,
			at?.airborne === false ? this.home : at || this.at,
			this.look.chest,
			this.env.sight,
		)
	}
	ahead(home) {
		const x = this.at.x - home.x,
			z = this.at.z - home.z,
			k = 1.1 / (Math.hypot(x, z) || 1)
		return { x: home.x + x * k, z: home.z + z * k }
	}
	/** 倒在哪裡、朝哪邊 */
	mourned() {
		return { x: this.at.x, z: this.at.z, facing: this.facing, tall: this.look.height }
	}
	/** 躍起：離命中還有多久 → 走了多少 0～1 */
	leapAt(lead) {
		return smooth(520, 40, lead)
	}
	/** 直衝：命中那一刻剛好撞上人，再順著衝到底 */
	dashAt(lead, { land, aim }) {
		const x = land.x - this.home.x,
			z = land.z - this.home.z,
			all = Math.hypot(x, z) || 1,
			to = aim ? ((aim.x - this.home.x) * x + (aim.z - this.home.z) * z) / all : all,
			meet = clamp((to - this.look.gap * 0.6) / all, 0, 1)
		return lead > 0
			? meet * clamp((520 - lead) / 520, 0, 1) ** 1.7
			: lerp(meet, 1, 1 - (1 - clamp(-lead / 300, 0, 1)) ** 2)
	}
	/** 站著揮的招：打中前踏上去，最後一段打完再退回來 */
	stepIn(f, D) {
		const { look } = this
		let far = 0
		if (look.lunge && D && !D.land && D.aim) {
			const el = f.el + (f.early || 0),
				first = D.hits[0] - el,
				after = el - D.hits[D.hits.length - 1]
			far =
				clamp(Math.hypot(D.aim.x - this.at.x, D.aim.z - this.at.z) - look.gap, 0, look.lunge) *
				smooth(300, 20, first) *
				(1 - smooth(260, 620, after))
		}
		return far
	}
	/** 身子長的從人旁邊擦過去，不從人身上穿過。side：偏開多少公尺 */
	brush(side, { land }) {
		const x = land.x - this.home.x,
			z = land.z - this.home.z,
			all = Math.hypot(x, z) || 1
		this.at.x -= (z / all) * side
		this.at.z += (x / all) * side
	}
	/** 衝過去時腳下揚起的灰 */
	scuff(dv) {
		this.dust = (this.dust || 0) - dv
		if (this.dust > 0) return
		this.dust = 45
		const { x, z } = this.at
		this.env.fx.smoke({ x, y: 0.5, z, size: 0.9, color: 0x77706a, vy: 0.5, life: 700 })
	}
	place(f) {
		const { look, body } = this,
			D = f.strike,
			sk = look.sinkAt(this.sink),
			lead = D ? D.hits[0] - f.el : 0
		// 躍砸：從原地跳到落點；打完就站在那裡，等規則說牠在哪
		if (this.route && (!this.route.done || this.next || this.going)) {
			// 路還沒走完，或正等著動身：腳在路線說的地方
			this.at.x = this.home.x
			this.at.z = this.home.z
			this.up = 0
		}
		if (this.going || this.perch.falling) {
			// 位置已經照路線擺好
		} else if (D && D.land) {
			// 躍起來砸，或是貼著地面衝過去
			const flat = D.land.airborne === false,
				k = flat ? this.dashAt(lead, D) : this.leapAt(lead)
			this.perch.leave(k)
			this.at.x = lerp(this.home.x, D.land.x, k)
			this.at.z = lerp(this.home.z, D.land.z, k)
			if (flat && look.veer)
				this.brush(look.veer * smooth(0, 0.35, k) * (1 - smooth(0.75, 1, k)), D)
			this.up = flat ? 0 : Math.sin(k * Math.PI) * look.jump
			if (flat && k > 0 && k < 1) this.scuff(f.dv)
			this.landed = { ...D.land, from: { ...f.spot }, left: 2500 }
		} else if (!this.next) {
			const l = this.landed
			if (l) {
				l.left -= f.dv
				if (l.left <= 0 || l.from.x !== f.spot.x || l.from.z !== f.spot.z) this.landed = null
			}
			const to = this.landed || f.spot,
				k = 1 - Math.exp(-f.dv * 0.012)
			this.at.x += (to.x - this.at.x) * k
			this.at.z += (to.z - this.at.z) * k
			this.home.x = this.at.x
			this.home.z = this.at.z
			this.up *= 1 - k
		}
		// 有的招是背對著人打的
		const away = !!D && look.backward.includes(D.id),
			want =
				D && D.aim
					? Math.atan2(D.aim.x - this.home.x, D.aim.z - this.home.z) + (away ? Math.PI : 0)
					: this.going && !this.going.back
						? this.going.yaw
						: f.facing,
			d = Math.atan2(Math.sin(want - this.facing), Math.cos(want - this.facing))
		this.facing += d * (1 - Math.exp(-f.dv * (D ? 0.012 : this.going ? 0.008 : 0.005)))
		// 往後仰是往自己的背後
		const back = body.z * 0.28 + f.reel * 0.5 - this.stepIn(f, D) * (away ? -1 : 1),
			s = Math.sin(this.facing),
			c = Math.cos(this.facing),
			jit = body.wait > 0 && !f.red ? Math.sin(f.shakeT * 0.16) * 0.05 * body.amp : 0
		const ground = this.env.under(this.at.x, this.at.z)
		this.group.position.set(
			this.at.x - s * back + c * (jit + body.x * 0.12),
			0.35 + ground + this.perch.over(ground) + this.up - sk * (look.height + 0.6),
			this.at.z - c * back - s * (jit + body.x * 0.12),
		)
		this.group.rotation.set(-body.z * 0.22 - f.reel * 0.3, this.facing, -body.x * 0.1, 'YXZ')
		this.group.visible = sk < 1 && this.veil > 0.02
	}
	tagAt() {
		const p = this.group.position
		return { x: p.x, y: p.y + this.look.height + 0.25, z: p.z }
	}
	coatAt() {
		const { height } = this.look
		return {
			...this.at,
			y: this.group.position.y + height * 0.55,
			w: height * 0.4,
			h: height * 0.7,
		}
	}
	gleamAt() {
		const p = this.group.position
		return { x: p.x, y: p.y + this.look.height * 0.92, z: p.z, size: 1.0 }
	}
	omenAt() {
		return { ...this.gleamAt(), size: 1.5 }
	}
}

/** 吊著盪到下一個落腳處的敵人：規則直接換了位置、又沒說是走過去的，就演一整段 */
export class Swinger extends Walker {
	constructor(env) {
		super(env)
		/** 正在盪 { from, to, t } */
		this.arc = null
	}
	get walking() {
		return !!this.arc || super.walking
	}
	gait() {
		return this.arc ? { clip: this.look.swings.clip, t: this.arc.t } : super.gait()
	}
	travel(f) {
		const walked = this.seen0 !== null && f.steps !== this.seen0
		super.travel(f)
		if (f.down) this.arc = null
		if (this.arc || walked || f.strike || f.down || this.going || this.landed) return
		if (Math.hypot(f.spot.x - this.at.x, f.spot.z - this.at.z) < 1) return
		// 剛載入或重連：直接站在那裡
		if (this.placed) this.arc = { from: { ...this.at }, to: { ...f.spot }, t: 0 }
	}
	place(f) {
		const { arc, look } = this
		if (arc) {
			const { length, up, from, to } = look.swings
			arc.t += (f.dv / 1000) * (f.strike ? 4 : 1)
			const k = smooth(from, to, arc.t / length)
			this.home.x = this.at.x = lerp(arc.from.x, arc.to.x, k)
			this.home.z = this.at.z = lerp(arc.from.z, arc.to.z, k)
			this.lifted = Math.sin(k * Math.PI) * up
			if (arc.t >= length) {
				this.arc = null
				this.env.onImpact?.({ at: { ...this.at }, power: look.weight * 0.35, kind: 'step' })
			}
		} else this.lifted = 0
		this.placed = true
		super.place(f)
		this.group.position.y += this.lifted
	}
}

/** 會飛的敵人：規則說牠離地多高，這裡負責飛上去、撲下來、摔下來。姿勢與高度偏移在 BossLook.altitudes */
export class Flyer extends Walker {
	constructor(env) {
		super(env)
		/** 現在離地多高；high：規則最近一次說的 */
		this.alt = 0
		this.high = null
		/** 正在換高度 { from, to, start, dur, clip, length, t } */
		this.shift = null
		/** 低掠前在哪 */
		this.low = null
	}
	get airborne() {
		return this.alt > 0.6
	}
	stanceOf() {
		return this.look.altitudeAt(this.airborne ? 'air' : 'ground')
	}
	clipFor(what) {
		return this.stanceOf()[what]
	}
	gait() {
		const { shift } = this
		return shift?.clip
			? { clip: shift.clip, t: Math.min(shift.t / 1000, shift.length - 0.01) }
			: null
	}
	/** 換高度也算在移動：這時不提早舉兵器 */
	get walking() {
		return !!this.shift
	}
	/** 規則說的高度變了：挑一段動作飛過去 */
	travel(f) {
		const y = f.y || 0
		if (this.high === null) {
			this.high = this.alt = y
			this.at.x = this.home.x = f.spot.x
			this.at.z = this.home.z = f.spot.z
		}
		const moved = Math.hypot(f.spot.x - this.home.x, f.spot.z - this.home.z) > 0.3
		if (f.strike || f.down || (y === this.high && !moved)) return
		if (this.shift && this.shift.y === y && !moved) return
		const { transitions } = this.look,
			up = this.alt < 0.6 && y > 0.6,
			// 沒有出手就掉下來：翅膀結冰或被扯下來的
			drop = this.alt > 0.6 && y < 0.6,
			show = up ? transitions.takeoff : drop ? transitions.iceFall : null
		this.high = y
		this.shift = {
			y,
			from: { ...this.at, alt: this.alt },
			to: { ...f.spot, alt: y },
			t: 0,
			dur: show ? show.length * 1000 : 1100,
			clip: show?.clip || null,
			length: show?.length || 0,
			drop,
		}
		this.home.x = f.spot.x
		this.home.z = f.spot.z
	}
	/** 換高度走到哪了；回傳是不是還在換 */
	glide(dv) {
		const s = this.shift
		if (!s) return false
		s.t += dv
		const k = clamp(s.t / s.dur, 0, 1),
			go = smooth(s.drop ? 0 : 0.15, s.drop ? 0.7 : 1, k)
		this.at.x = lerp(s.from.x, s.to.x, go)
		this.at.z = lerp(s.from.z, s.to.z, go)
		// 摔下來是越掉越快，飛起來先慢後快再收
		this.alt = lerp(s.from.alt, s.to.alt, s.drop ? clamp(k / 0.45, 0, 1) ** 2 : go)
		if (s.drop && !s.hit && k >= 0.45) {
			s.hit = true
			this.env.onImpact?.({ at: { ...this.at }, power: this.look.weight * 1.2, kind: 'blow' })
		}
		if (k >= 1) this.shift = null
		return true
	}
	place(f) {
		const D = f.strike,
			lead = D ? D.hits[0] - f.el : 0
		if (D?.land) {
			// 俯衝：從天上直接撲到人面前
			this.shift = null
			this.dive ??= { x: this.at.x, z: this.at.z, alt: this.alt }
			const k = this.leapAt(lead)
			this.at.x = lerp(this.dive.x, D.land.x, k)
			this.at.z = lerp(this.dive.z, D.land.z, k)
			this.alt = this.dive.alt * (1 - k)
			this.up = this.dive.alt > 0.6 ? 0 : Math.sin(k * Math.PI) * this.look.jump
			this.home.x = D.land.x
			this.home.z = D.land.z
			this.high = 0
		} else {
			this.dive = null
			this.up = 0
			if (this.sweep(f, D)) return this.pitchIn(f, D)
			// 倒在天上的跟著身體一起落下
			if (f.down) this.alt *= Math.exp(-f.dv * 0.0025)
			else this.glide(f.dv)
		}
		this.pitchIn(f, D)
	}
	/** 低掠：每一下命中那一刻剛好掠到人面前，中間再拉起來；回傳是不是正在低掠 */
	sweep(f, D) {
		const how = D?.aim && this.look.swoops[D.id]
		if (!how) {
			// 還停在低處就收招：讓下一段換高度從這裡接上去
			if (this.low) {
				this.low = null
				this.high = -1
			}
			return false
		}
		this.low ??= { x: this.at.x, z: this.at.z, alt: Math.max(this.alt, how.alt) }
		this.shift = null
		const { low } = this,
			near = D.hits.reduce((n, at) => {
				const d = f.el - at
				return Math.max(n, d < 0 ? smooth(-460, -40, d) : 1 - smooth(60, 420, d))
			}, 0),
			x = D.aim.x - low.x,
			z = D.aim.z - low.z,
			d = Math.hypot(x, z) || 1,
			go = Math.max(0, d - how.short) / d
		this.at.x = low.x + x * go * near
		this.at.z = low.z + z * go * near
		this.alt = lerp(low.alt, how.alt, near)
		return true
	}
	/** 身體的位置與轉身 */
	pitchIn(f, D) {
		const { look, body } = this,
			sk = look.sinkAt(this.sink),
			at = D?.aim,
			want = at ? Math.atan2(at.x - this.at.x, at.z - this.at.z) : f.facing,
			d = Math.atan2(Math.sin(want - this.facing), Math.cos(want - this.facing)),
			offset = lerp(look.altitudes.ground.y, look.hover, smooth(0, 1.2, this.alt)),
			back = body.z * 0.28 + f.reel * 0.5 - (this.airborne ? 0 : this.stepIn(f, D)),
			s = Math.sin(this.facing),
			c = Math.cos(this.facing)
		this.facing += d * (1 - Math.exp(-f.dv * (D ? 0.012 : 0.005)))
		this.group.position.set(
			this.at.x - s * back + c * body.x * 0.12,
			// 底下是空的時候，高度從井邊的地面算
			0.35 +
				(this.airborne ? 0 : this.env.under(this.at.x, this.at.z)) +
				this.alt +
				this.up +
				offset -
				sk * (look.height + 0.6),
			this.at.z - c * back - s * body.x * 0.12,
		)
		this.group.rotation.set(-body.z * 0.22 - f.reel * 0.3, this.facing, -body.x * 0.1, 'YXZ')
		this.group.visible = sk < 1 && this.veil > 0.02
	}
	/** 胸口離地多高：鏡頭與命中的火花跟著飛上去 */
	get breast() {
		const { ground, air } = this.look.altitudes
		return this.airborne ? this.alt + this.look.hover + air.chest - air.y : ground.chest
	}
	frameFor(home, at) {
		return new SkyDuel(
			home,
			at || this.at,
			this.breast,
			this.env.sight,
			this.alt * (at ? 0.6 : 1),
			this.look.size,
		)
	}
	/** 飛著的時候血條掛在爪子底下：頭頂常常在畫面外，也不該蓋住臉 */
	tagAt() {
		const p = this.group.position,
			y = this.airborne ? this.alt + this.look.hover - 0.5 : this.look.altitudes.ground.tagY
		return { x: p.x, y: y + 0.35, z: p.z }
	}
	coatAt() {
		return { ...this.at, y: 0.35 + this.breast, w: 2, h: 2 }
	}
	gleamAt() {
		return { x: this.group.position.x, y: 0.7 + this.breast, z: this.group.position.z, size: 1.4 }
	}
}
/** 這種敵人在場上怎麼動 */
export const actorFor = (look) =>
	look.altitudes ? Flyer : look.swings ? Swinger : look.walks ? Walker : Colossus
