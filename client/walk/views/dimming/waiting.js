// 還站在封牆前面排隊的人。站的位置就是等一下開打的位置；一個人來是六個，四個人來是十二個。
import { AT_QUEUE, inLine, QUEUE_AT } from '../../../../src/rules/arenas/queue.ts'
import * as THREE from 'three/webgpu'
import { CarriedLamp } from '../../../game/lantern.js'
import { inkModel } from '../../../gfx/ink.js'
import { Extras } from '../../extras.js'
import { LINE } from './lamps.js'

/** 敲牆時上臂與前臂朝哪（世界座標，牆在 -z） */
const WAYS = [new THREE.Vector3(-0.2, 0.1, -1), new THREE.Vector3(0.1, 0.62, -1)].map((v) =>
	v.normalize(),
)

export class Waiting extends Extras {
	constructor(root, party) {
		super(
			root,
			AT_QUEUE.slice(0, inLine(party)).map(({ x, z }, i) => ({
				file: i ? 'foe_waiting.glb' : 'foe_miner.glb',
				tall: i ? 1.98 * [1, 0.95, 1.04, 0.98, 1.01][(i - 1) % 5] : 2.25,
				at: [x + QUEUE_AT.x, QUEUE_AT.y, z + QUEUE_AT.z],
				// 面向封牆，不是每個人都站得正
				turn: Math.PI + [0.05, -0.1, 0.14, -0.04, 0.08][i % 5],
				clip: 'Idle',
				lag: i * 1.1,
			})),
			{ flat: 0.5, sat: 0.5, gain: 1.05, brush: 6, rim: 1.4 },
		)
	}
	/** 鏡頭退到哪裡才看得到整條隊伍（z） */
	get behind() {
		return (this.last?.at[2] ?? -25.7) + (this.list.length > 6 ? 4 : 2.7)
	}
	/** 離入口最近的那一個：隊伍會折回去，不一定是排最後的 */
	get last() {
		return this.list.reduce((a, b) => (b.at[2] > a.at[2] ? b : a), this.list[0])
	}
	ready() {
		for (const p of this.list) {
			p.spine = p.body.getObjectByName('Spine')
			p.arm = ['LeftUpperArm', 'LeftLowerArm', 'HandL'].map((n) => p.body.getObjectByName(n))
			p.head = p.body.getObjectByName('Head')
			p.chest = p.body.getObjectByName('Chest')
		}
	}
	/** 只有一盞燈，最後面那個提著 */
	async load(load) {
		const [goods] = await Promise.all([load('mess.glb'), super.load(load)]),
			model = goods?.scene.getObjectByName('lamp')
		if (!model) return
		inkModel(model, { flat: 0.4, sat: 0.7, gain: 1.5, brush: 7, rim: 0.9 })
		this.lamp = new CarriedLamp({ parent: this.root, model, floorAt: () => QUEUE_AT.y, blaze: 0.4 })
	}
	/** 燈跟著手走，光跟著燈走 */
	shine(dt) {
		const { last, lamp } = this
		LINE.lit = lamp && last?.body.visible ? 1 : 0
		if (!lamp) return
		lamp.root.visible = !!LINE.lit
		if (!LINE.lit) return
		this.hand ??= { model: last.body, group: last.body }
		lamp.step(this.hand, () => false, dt)
		LINE.move(lamp.flameAt())
	}
	/** 把左手抬到牆上：先轉上臂，再轉前臂，各自對準要去的方向 */
	raise(man) {
		if (!man?.body.visible || !this.reach || man.arm.some((b) => !b)) return
		man.body.updateWorldMatrix(true, true)
		for (const [i, way] of WAYS.entries()) {
			const bone = man.arm[i],
				from = bone.getWorldPosition(new THREE.Vector3()),
				now = man.arm[i + 1].getWorldPosition(new THREE.Vector3()).sub(from).normalize(),
				turn = new THREE.Quaternion().slerp(
					new THREE.Quaternion().setFromUnitVectors(now, way),
					this.reach,
				),
				up = bone.parent.getWorldQuaternion(new THREE.Quaternion())
			// 世界座標裡的轉動換回骨頭自己的
			bone.quaternion.premultiply(up.clone().invert().multiply(turn).multiply(up))
			bone.updateWorldMatrix(false, true)
		}
	}
	/** 最後面那個回過頭來：0 沒有、1 轉過來了。接在動作後面疊上去 */
	notice(k) {
		this.turned = k
	}
	/** 排第一個的人舉起手敲牆：0 垂著、1 手貼在牆上 */
	knock(k) {
		this.reach = k
	}
	step(t, dt) {
		super.step(t, dt)
		this.raise(this.list[0])
		this.shine(dt)
		const near = this.last
		if (!near?.body.visible || !this.turned) return
		// 從左肩往後看：進來的人在他的左後方
		near.spine?.rotateY(0.3 * this.turned)
		near.chest?.rotateY(0.6 * this.turned)
		near.head?.rotateY(1.05 * this.turned)
	}
}
