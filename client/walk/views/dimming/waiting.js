// 還站在封牆前面排隊的三個人。站的位置就是等一下開打的位置。
import { AT_QUEUE, QUEUE_AT } from '../../../../src/rules/arenas/queue.ts'
import * as THREE from 'three/webgpu'
import { Extras } from '../../extras.js'

/** 敲牆時上臂與前臂朝哪（世界座標，牆在 -z） */
const WAYS = [new THREE.Vector3(-0.2, 0.1, -1), new THREE.Vector3(0.1, 0.62, -1)].map((v) =>
	v.normalize(),
)

export class Waiting extends Extras {
	constructor(root) {
		super(
			root,
			AT_QUEUE.map(({ x, z }, i) => ({
				file: 'foe_miner.glb',
				tall: [1.95, 1.86, 1.98][i],
				at: [x + QUEUE_AT.x, QUEUE_AT.y, z + QUEUE_AT.z],
				// 面向封牆，不是每個人都站得正
				turn: Math.PI + [0.14, -0.1, 0.05][i],
				clip: 'Idle',
				lag: i * 1.1,
			})),
			{ flat: 0.5, sat: 0.5, gain: 1.05, brush: 6, rim: 1.4 },
		)
	}
	ready() {
		for (const p of this.list) {
			p.spine = p.body.getObjectByName('Spine')
			p.arm = ['LeftUpperArm', 'LeftLowerArm', 'HandL'].map((n) => p.body.getObjectByName(n))
			p.head = p.body.getObjectByName('Head')
			p.chest = p.body.getObjectByName('Chest')
		}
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
		this.raise(this.list.at(-1))
		const [near] = this.list
		if (!near?.body.visible || !this.turned) return
		// 從左肩往後看：進來的人在他的左後方
		near.spine?.rotateY(0.3 * this.turned)
		near.chest?.rotateY(0.6 * this.turned)
		near.head?.rotateY(1.05 * this.turned)
	}
}
