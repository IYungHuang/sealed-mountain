// 還在搬東西的石衛：上頭早就沒有人來領了，它們照樣把車推到定位。站定的位置就是等一下開打的位置。
import { AT_FREIGHT, FREIGHT_AT } from '../../../../src/rules/arenas/freight.ts'
import { Extras } from '../../extras.js'

const TALL = 2.5
/** 走一輪（兩步）幾公尺、幾秒 */
const STRIDE = 1.2
const SPAN = 1.5
const world = ({ x, z }) => [x + FREIGHT_AT.x, FREIGHT_AT.y, z + FREIGHT_AT.z]

export class Haulers extends Extras {
	/** 走過去的那一個從哪裡出發：剛把車推到定位 */
	from = [-3, FREIGHT_AT.y, -18]
	constructor(root, party) {
		const spots = [AT_FREIGHT.left, AT_FREIGHT.right, ...(party > 2 ? [AT_FREIGHT.third] : [])]
		super(
			root,
			spots.map((at, i) => ({
				file: 'foe_hauler.glb',
				tall: TALL,
				at: world(at),
				turn: [0, -0.35, 0.2][i],
				clip: 'Idle',
				lag: i * 1.3,
			})),
			{ flat: 0.5, sat: 0.6, gain: 1.15, brush: 5, rim: 1.4 },
		)
	}
	ready() {
		const [man] = this.list
		if (!man) return
		const walk = man.clips.find((c) => c.name === 'Walk')
		man.idle = man.mixer.clipAction(man.act)
		man.walk = walk && man.mixer.clipAction(walk)
		this.place(0)
	}
	get way() {
		const [x, , z] = this.list[0].at
		return Math.hypot(x - this.from[0], z - this.from[2])
	}
	/** 走完要幾秒 */
	get trip() {
		return this.list.length ? (this.way / STRIDE) * SPAN : 0
	}
	/** 走到第 t 秒：背對著人往裡面走，到了才轉過來 */
	place(t) {
		const [man] = this.list
		if (!man) return
		const k = Math.min(1, t / this.trip),
			back = Math.atan2(man.at[0] - this.from[0], man.at[2] - this.from[2]),
			round = Math.max(0, Math.min(1, (t - this.trip) / 1.4)),
			turned = round * round * (3 - 2 * round)
		man.body.position.set(...this.from.map((v, i) => v + (man.at[i] - v) * k))
		man.body.rotation.y = back + (man.turn - back) * turned
		if (!man.walk) return
		// 轉身的時候腳還在動，站定了才停
		const going = t > 0 && round < 1
		if (going === man.going) return
		man.going = going
		const [on, off] = going ? [man.walk, man.idle] : [man.idle, man.walk]
		on.reset().play()
		off.crossFadeTo(on, 0.35, false)
	}
}
