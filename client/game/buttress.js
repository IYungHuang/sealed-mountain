// 支撐物：魔王頂著、靠著或抓著的大東西。長什麼樣、按哪裡由 ButtressLook 給；手怎麼貼上去見 pose/press.ts。
import { SheddingLayer } from './pose/shedding.js'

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
	/** 各階段按在哪根骨頭；palm 可以另外指定手腕的位置 { phase, bone, palm } */
	grips = [{ phase: 0, bone: 'Press' }]
	/** 哪隻手撐，見 pose/press.ts */
	limb = null
	/** 沒人撐的時候滑多遠 [x, y, z]、歪多少 */
	slip = [0, 0, 0]
	tip = 0
	ink = {}
	/** 熱從哪裡傳進來（模型未縮放時的座標） */
	heart = [0, 0, 0]
	/** 會剝落的部分，見 pose/shedding.ts */
	sheds = []
	gripAt(phase) {
		return this.grips.findLast((g) => phase >= g.phase) || this.grips[0]
	}
}

/** 手離開後多快滑出來、推回去多快（每秒） */
const SLIDE = 5
const SHOVE = 9
const near = (a, b, k) => a + (b - a) * k

export class Buttress {
	/** env：{ THREE, parent, onLoose(點，舞台座標), onCatch(點) } */
	constructor(env, look) {
		this.env = env
		this.look = look
		this.group = new env.THREE.Group()
		this.group.rotation.set(...look.turn, 'YXZ')
		this.group.visible = false
		env.parent.add(this.group)
		/** 撐得多牢：1 手貼著，0 放開了 */
		this.held = 1
		/** 滑出來多少 0～1 */
		this.slid = 0
		this.sunk = 0
		this.grip = null
		this.palm = null
		this.want = new env.THREE.Vector3()
		this.shell = null
		this.at = new env.THREE.Vector3()
	}
	dress(model) {
		const { THREE } = this.env
		model.scale.setScalar(this.look.scale)
		model.traverse((o) => {
			if (!o.isMesh) return
			o.castShadow = o.receiveShadow = true
			o.frustumCulled = false
		})
		this.group.add(model)
		this.model = model
		this.shell = SheddingLayer.create(THREE, model, this.look.sheds, {
			onLoose: (at) => this.env.onLoose(this.env.parent.worldToLocal(at.clone())),
		})
		// 每個按點離模型原點多遠，擺位時用
		this.group.position.set(0, 0, 0)
		this.group.updateWorldMatrix(true, true)
		this.spots = new Map(
			this.look.grips.map(({ bone }) => [
				bone,
				this.env.parent.worldToLocal(
					model.getObjectByName(bone).getWorldPosition(new THREE.Vector3()),
				),
			]),
		)
		this.group.visible = true
	}
	/** 手腕該到哪（世界座標）；模型還沒來是 null */
	wrist() {
		return this.palm ? this.env.parent.localToWorld(this.at.copy(this.palm)) : null
	}
	/** f：{ dv, hold（要不要撐著）, phase, sink（魔王倒下多少） } */
	step({ dv, hold, phase, sink }) {
		const dt = dv / 1000,
			{ look, group } = this,
			was = this.held
		this.held = near(this.held, hold ? 1 : 0, 1 - Math.exp(-dt * (hold ? SHOVE : 14)))
		if (!this.model) return
		const at = look.gripAt(phase),
			spot = this.spots.get(at.bone),
			palm = at.palm || look.palm
		// 換按點時慢慢滑過去；第一次直接擺好
		if (this.grip) this.grip.lerp(spot, 1 - Math.exp(-dt * 2.5))
		else this.grip = spot.clone()
		if (this.palm) this.palm.lerp(this.want.set(...palm), 1 - Math.exp(-dt * 2.5))
		else this.palm = new this.env.THREE.Vector3(...palm)
		const caught = was < 0.8 && this.held >= 0.8
		this.slid = near(this.slid, 1 - this.held, 1 - Math.exp(-dt * (hold ? SHOVE : SLIDE)))
		if (caught) this.env.onCatch(this.at.copy(this.palm))
		this.sunk = sink
		const p = (i) =>
			this.palm.getComponent(i) + look.gap[i] - this.grip.getComponent(i) + look.slip[i] * this.slid
		group.position.set(p(0), p(1) - sink * sink * 13, p(2) + sink * 1.5)
		group.rotation.x = look.turn[0] + look.tip * this.slid + sink * 0.25
		if (this.shell) {
			this.shell.enter(phase)
			this.shell.restore()
			this.shell.step({ dt, floorY: 0 })
		}
	}
}
