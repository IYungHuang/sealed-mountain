// 支撐物：魔王頂著、靠著或抓著的大東西。長什麼樣、按哪裡由 ButtressLook 給；手怎麼貼上去見 pose/press.ts。
import { PoseStack } from './pose/layer.js'
import { SagLayer } from './pose/sag.js'
import { SheddingLayer } from './pose/shedding.js'
import { Crumbler } from './rubble.js'
import { Smolder } from './smolder.js'

export class ButtressLook {
	/** assets/models 下的檔名 */
	model = ''
	/** 模型放大幾倍、怎麼轉（弧度，YXZ） */
	scale = 1
	turn = [0, 0, 0]
	/** 手腕固定在舞台的哪裡；模型會擺到「被按的那一點」剛好貼著手掌 */
	palm = [0, 0, 0]
	/** 手腕到掌面多厚（公尺，舞台座標） */
	gap = [0, 0, 0]
	/** 各階段按在哪根骨頭；palm、turn 可以另外指定 { phase, bone, palm, turn } */
	grips = [{ phase: 0, bone: 'Press' }]
	/** 哪隻手撐，見 pose/press.ts */
	limb = null
	/** 沒人撐的時候滑多遠 [x, y, z]、歪多少 */
	slip = [0, 0, 0]
	tip = 0
	ink = {}
	/** 熱從哪裡傳進來（模型未縮放時的座標） */
	heart = [0, 0, 0]
	/** 會剝落的部分，見 pose/shedding.ts；phase 可以是小數：1.5 是第二階段打到一半 */
	sheds = []
	/** 越來越歪的部分，見 pose/sag.ts；沒有是 null */
	sag = null
	/** 裡面的火怎麼隨著崩壞越燒越旺，見 smolder.ts；沒有是 null */
	smolder = null
	/** 平常怎麼掉碎石，見 rubble.js；沒有是 null。從模型裡 Crumb 開頭的骨頭掉 */
	weathering = null
	/** 碎石往哪邊崩（每秒公尺）：朝場地，才會落在看得到的地方 */
	spill = [0, 0, 0]
	gripAt(phase) {
		return this.grips.findLast((g) => phase >= g.phase) || this.grips[0]
	}
}

/** 每秒多快：手離開、手伸回來、石頭滑出來、推回去、換階段時挪過去 */
const LET_GO = 14
const REACH = 9
const SLIDE = 5
const SHOVE = 4.5
const SHIFT = 2.5
/** 撐到幾成算貼住 */
const FIRM = 0.8
/** 倒下時掉多深（公尺） */
const DROP = 20
/** 一根骨頭在舞台座標的哪裡 */
const parentSpot = ({ THREE, parent }, bone) =>
	parent.worldToLocal(bone.getWorldPosition(new THREE.Vector3()))
const ease = (dt, speed) => 1 - Math.exp(-dt * speed)

export class Buttress {
	/** env：{ THREE, parent, onLoose(點，舞台座標), onCatch(點), onRelease(點), onCrumb(點, { count, size() }) } */
	constructor(env, look) {
		const { THREE } = env
		this.env = env
		this.look = look
		this.group = new THREE.Group()
		this.group.rotation.order = 'YXZ'
		this.group.visible = false
		env.parent.add(this.group)
		/** 撐得多牢：1 手貼著，0 放開了 */
		this.held = 1
		/** 滑出來多少 0～1 */
		this.slid = 0
		/** 目前的按點（模型座標，已放大）、手腕位置與傾斜；模型來了才有 */
		this.now = null
		this.shell = null
		this.at = new THREE.Vector3()
		this.crumbs = []
		this.crumbler =
			look.weathering &&
			new Crumbler(look.weathering, (fall) => {
				const from = this.crumbs[Math.floor(Math.random() * this.crumbs.length)]
				if (from) env.onCrumb(parentSpot(env, from), fall)
			})
	}
	/** glow：材質上的悶燒 uniform（gfx/ink.js 的 makeSmolder） */
	dress(model, glow = null) {
		const { THREE, parent, onLoose } = this.env,
			{ look, group } = this
		model.scale.setScalar(look.scale)
		model.traverse((o) => {
			if (!o.isMesh) return
			o.castShadow = o.receiveShadow = true
			o.frustumCulled = false
		})
		group.add(model)
		this.sag = SagLayer.create(THREE, model, look.sag)
		this.shell = SheddingLayer.create(THREE, model, look.sheds, {
			onLoose: (at) => {
				this.sag?.kick()
				this.smolder?.kick()
				onLoose(parent.worldToLocal(at.clone()))
			},
		})
		this.smolder = look.smolder && glow && new Smolder(look.smolder, glow)
		/** 先垂下去，再算碎塊從哪裡掉 */
		this.pose = new PoseStack([this.sag, this.shell])
		group.updateWorldMatrix(true, true)
		const vec = (v) => new THREE.Vector3(...v)
		this.poses = new Map(
			look.grips.map((g) => [
				g,
				{
					spot: group.worldToLocal(
						model.getObjectByName(g.bone).getWorldPosition(new THREE.Vector3()),
					),
					palm: vec(g.palm || look.palm),
					turn: vec(g.turn || look.turn),
				},
			]),
		)
		model.traverse((o) => o.name.startsWith('Crumb') && this.crumbs.push(o))
		group.visible = true
	}
	/** 手腕該到哪（舞台座標）；石頭滑出來時手跟著石面走 */
	palmAt() {
		const { slip } = this.look
		return this.at.set(slip[0], slip[1], slip[2]).multiplyScalar(this.slid).add(this.now.palm)
	}
	/** 同上，世界座標；模型還沒來是 null */
	wrist() {
		return this.now && this.env.parent.localToWorld(this.palmAt())
	}
	/** f：{ dv, hold（要不要撐著）, wear（損耗：階段＋這階段打掉幾成）, sink（魔王倒下多少） } */
	step({ dv, hold, wear, sink }) {
		const dt = dv / 1000,
			{ look, group, env } = this,
			was = this.held >= FIRM
		this.held += ((hold ? 1 : 0) - this.held) * ease(dt, hold ? REACH : LET_GO)
		if (!this.poses) return
		const to = this.poses.get(look.gripAt(wear)),
			firm = this.held >= FIRM
		// 換階段時慢慢挪過去；第一次直接擺好
		this.now ||= { spot: to.spot.clone(), palm: to.palm.clone(), turn: to.turn.clone() }
		for (const k of ['spot', 'palm', 'turn']) this.now[k].lerp(to[k], ease(dt, SHIFT))
		// 手先貼到石面，才推得回去
		if (!hold) this.slid += (1 - this.slid) * ease(dt, SLIDE)
		else if (firm) this.slid -= this.slid * ease(dt, SHOVE)
		if (firm !== was) env[firm ? 'onCatch' : 'onRelease'](this.palmAt())

		// 以手掌貼著的那一點為支點擺位
		const { spot, turn } = this.now
		group.rotation.set(turn.x + look.tip * this.slid + sink * 0.25, turn.y, turn.z)
		const root = spot.clone().applyEuler(group.rotation).negate().add(this.palmAt())
		group.position.set(
			root.x + look.gap[0],
			root.y + look.gap[1] - sink * sink * DROP,
			root.z + look.gap[2] + sink * 1.5,
		)
		group.visible = sink < 1
		if (this.crumbler && group.visible) this.crumbler.step(dt, Math.floor(wear))
		if (this.sag) this.sag.wear = wear
		this.smolder?.step(dt, wear)
		this.shell?.enter(wear)
		this.pose.restore()
		this.pose.step({ dt, floorY: 0 })
	}
}
