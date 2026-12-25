// 還站在封牆前面排隊的三個人。站的位置就是等一下開打的位置。
import { AT_QUEUE, QUEUE_AT } from '../../../../src/rules/arenas/queue.ts'
import { Extras } from '../../extras.js'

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
			p.head = p.body.getObjectByName('Head')
			p.chest = p.body.getObjectByName('Chest')
		}
	}
	/** 最後面那個回過頭來：0 沒有、1 轉過來了。接在動作後面疊上去 */
	notice(k) {
		this.turned = k
	}
	step(t, dt) {
		super.step(t, dt)
		const [near] = this.list
		if (!near?.body.visible || !this.turned) return
		// 從左肩往後看：進來的人在他的左後方
		near.spine?.rotateY(0.3 * this.turned)
		near.chest?.rotateY(0.6 * this.turned)
		near.head?.rotateY(1.05 * this.turned)
	}
}
