// 從上面那一層走過去的人影：只在那段劇情出現。身體與動作就是第 6 層的礦工與工頭。
import { Extras } from '../../extras.js'

/** [模型, 多高, 晚幾秒出來, 隔多遠, 走多快] */
const FILE = [
	['foe_miner.glb', 1.95, 0, -50.6, 1.05],
	['foe_miner.glb', 1.85, 1.5, -51.3, 1.05],
	['boss_gaffer.glb', 2.95, 2.7, -52.3, 1.3],
]
const FROM = -11.4

export class PassersBy extends Extras {
	constructor(root, floor) {
		super(
			root,
			FILE.map(([file, tall, late, z, pace]) => ({
				file,
				tall,
				late,
				pace,
				at: [FROM, floor, z],
				turn: -Math.PI / 2,
				clip: 'Walk',
			})),
		)
	}
	shown = false
	step(t, dt) {
		super.step(t, dt)
		for (const { body, late, pace } of this.list)
			body.position.x = FROM - Math.max(0, t - late + 0.9) * pace
	}
}
