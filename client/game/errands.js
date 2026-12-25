// 公布的行程：在每一處要打的地方刻上幾道痕，幾道就是還剩幾回合；輪到的那一道會燒起來。
// 不靠聲音也數得出來。範圍本身由 terrain 的預告畫，這裡只管順序。
import * as THREE from 'three/webgpu'
import { fxMesh } from '../gfx/fx.js'
import { brinkOf } from '../../src/rules/arena.ts'

const TOP = 0.35
const SIZE = 2.1
/** 兩處刻痕至少離多遠 */
const APART = 1.7
/** 從靠玩家的邊緣往裡面找，同一排先中間再兩旁 */
const INSETS = [1, 1 + APART, 1 + APART * 2, 1 + APART * 3]
const ACROSS = [0, APART, -APART]

/** 場地最靠鏡頭的這一段，畫面上被底下的按鈕蓋住 */
export const APRON = 3.6

const near = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < APART - 0.01
/** 鏡頭在 +z 那一頭斜著往下看：東西立在前面，後面一段也會被它擋住 */
const hidden = (at, c) =>
	c.standing && Math.abs(c.x - at.x) < 1.5 && c.z - at.z > -1.2 && c.z - at.z < 3.2
/** 往旁邊挪了還在範圍裡 */
const within = (s, dx) => !dx || (s.type === 'slab' && Math.abs(dx) < s.hx - 0.4)

/** 每一項刻在哪裡：在自己的範圍裡、互不重疊、盡量不被擋住，也不躲在按鈕底下（z 不超過 front）。空位不夠時寧可被擋，也不疊在一起 */
export function tallySpots(foe, errands, props = [], front = Infinity) {
	const out = []
	for (const { shapes } of errands) {
		const [shape] = shapes
		const free = INSETS.flatMap((d) => {
			const at = brinkOf(shape, foe, d)
			return ACROSS.filter((dx) => within(shape, dx)).map((dx) => ({ x: at.x + dx, z: at.z }))
		}).filter((at) => !out.some((q) => near(q, at)))
		const seen = free.filter((at) => at.z <= front),
			clear = (at) => !props.some((c) => hidden(at, c))
		out.push(seen.find(clear) || free.find(clear) || free[0] || brinkOf(shape, foe))
	}
	return out
}

export class Tallies {
	/** most：最多公布幾項 */
	constructor({ stageRig, lift, most = 3 }) {
		this.lift = lift
		this.marks = Array.from({ length: most }, (_, i) => {
			const m = fxMesh(new THREE.PlaneGeometry(SIZE, SIZE), 'tally', 7)
			m.rotation.x = -Math.PI / 2
			m.fx.uCount.value = i + 1
			m.visible = false
			stageRig.add(m)
			return { m, on: 0 }
		})
	}
	/** foe：照行程走的敵人，沒有就傳 null；burn：這回合的引信燒掉幾成 */
	step(dv, foe, burn = 0, props = [], front = Infinity) {
		const list = foe?.agenda || [],
			spots = foe ? tallySpots(foe, list, props, front) : []
		this.marks.forEach((q, i) => {
			const at = spots[i]
			// 換了地方就重新刻，不要滑過去
			if (at && (at.x !== q.x || at.z !== q.z)) Object.assign(q, { x: at.x, z: at.z, on: 0 })
			q.on += ((at ? 1 : 0) - q.on) * (1 - Math.exp(-dv * 0.006))
			q.m.visible = q.on > 0.01
			if (!q.m.visible) return
			q.m.position.set(q.x, TOP + 0.07 + this.lift(q.x, q.z), q.z)
			q.m.fx.uOn.value = q.on * (i ? 0.85 : 1)
			q.m.fx.uBurn.value = i ? 0 : burn
		})
	}
}
