// 盤在塔外的巨龍。平常箍著塔，偶爾鬆開，繞著塔飛一圈：場上只看得到影子掃過去，塔身失了支撐，跟著呻吟。
// 有破口的地方，牠會把臉湊到水簾後面看。整隻從來沒有同時出現在一個畫面裡。
import * as THREE from 'three/webgpu'
import { uniform } from 'three/tsl'
import { skyShade } from '../gfx/matter/skyShade.js'
import { arc, sheet, splash } from '../water/falls.js'
import { Veil } from '../water/veil.js'
import { Lurker } from './lurker.js'

/** 兩張剪影由 tools/world/dragon_shade.py 從模型算出來；換了模型重跑就好 */
const WINGS = '/shade/dragon_wings.png'
const FACE = '/shade/dragon_face.png'

/** 從頭上飛過的影子。露天的場景才掛；戰鬥與走路共用 */
export class DragonWing extends Lurker {
	id = 'dragonwing'
	voice = 'dragon'
	every = [45, 95]
	crossing = 9
	/** 剪影整張圖多寬（公尺）；翼展約九成 */
	size = 84
	/** 最深的時候擋掉幾成天光 */
	dark = 0.94
	/** 影子的邊多糊：低低掠過才看得出翼膜一格一格的弧 */
	soft = 1.1
	/** 影子從哪裡進來、往哪裡出去：[x, z]。整隻比場地大得多，身體從場外過，掃過場上的是一整面翼 */
	path = [
		[-46, 26],
		[6, -52],
	]
	/** 主光從哪裡來，影子才會跟著斜 */
	sun = [-3.2, 24, -5]
	build(kit) {
		this.kit = kit
		skyShade.size.value = this.size
		skyShade.lean(this.sun)
		skyShade.depth.value = 0
		skyShade.soft.value = this.soft
		return skyShade.wear(WINGS)
	}
	pose(_near, walk) {
		if (walk === null) return void (skyShade.depth.value = 0)
		const [[x0, z0], [x1, z1]] = this.path
		skyShade.at.value.set(x0 + (x1 - x0) * walk, z0 + (z1 - z0) * walk)
		skyShade.turn.value = Math.atan2(x1 - x0, -(z1 - z0))
		skyShade.depth.value = this.dark
		if (!this.shook && walk > 0.5) {
			this.shook = true
			this.tread()
		}
	}
	stroll() {
		this.shook = false
		super.stroll()
	}
}

/** 北牆的大破口：中心 x、半寬、底、頂；與 tools/world/build_shaft.py 的 BREACH 一致 */
export const BREACH = { x: -5.7, z: -11.15, half: 3.7, low: -0.3, high: 13.2 }

/** 水簾後面的側臉 */
export class DragonFace extends Lurker {
	id = 'dragonface'
	voice = 'dragon'
	pan = -0.4
	lungs = 13
	every = [34, 70]
	crossing = 15
	approach = 8
	retreat = 7
	/** 湊過來看多久就走 */
	linger = 22
	weight = 0.4
	/** 水還剩幾成：牠擋在外頭的時候，水也被擋住一些 */
	flow = uniform(1)
	/** 圖有多寬（公尺）；頭佔其中六成 */
	size = 24
	build(kit) {
		this.kit = kit
		const { x, z, half, low, high } = BREACH,
			tall = high - low + 9,
			mid = (low + high) / 2 - 1
		this.veil = new Veil({ wide: half * 2 + 5, tall, size: this.size, eye: [0.236, 0.462] })
		const back = this.veil.build()
		back.position.set(x, mid, z - 2.4)
		const group = new THREE.Group()
		group.name = this.id
		// 從破口上緣翻進來的水：外面一片寬的、裡面幾股，一路掉到井底的霧裡
		const from = { y: high + 1.4, floor: -10, out: 0.32, n: 22 }
		for (const [dx, wide, dz, thick] of [
			[0, half * 2 + 0.7, 0.42, 0.26],
			[-1.7, 2.3, 0.6, 0.36],
			[2.2, 1.5, 0.68, 0.4],
		])
			group.add(
				sheet(arc({ ...from, z: z + dz }), {
					x: x + dx,
					wide,
					flow: this.flow,
					thick,
					tint: [0.5, 0.64, 0.69],
				}),
			)
		group.add(
			splash({
				box: [x - half, z + 0.6, x + half, z + 1.5, 0.1],
				up: 2.4,
				out: 1.2,
				count: 220,
				flow: this.flow,
				tint: [0.5, 0.62, 0.66],
			}),
			back,
		)
		kit.stageRig.add(group)
		return this.veil.wear(FACE)
	}
	/** 吊橋塌掉的那一下，整面牆都在響，牠過來看 */
	lures(event) {
		return event.type === 'reshape' ? { key: 'fell', on: true } : null
	}
	pose(near, walk, breath) {
		const { veil } = this,
			// 眼睛要停在破口中間：圖的中心往右讓開
			rest = (0.5 - 0.236) * this.size,
			was = veil.at.value.x
		let x = rest + 1 + (1 - near) * 26,
			close = near
		if (walk !== null) {
			x = 24 - walk * 52
			close = Math.min(1, 2.4 * Math.sin(walk * Math.PI))
		}
		veil.at.value.set(x, 2.6 + breath * 0.35)
		const dt = this.dt || 0.016
		veil.drag.value.x += (Math.max(-9, Math.min(9, (x - was) / dt)) - veil.drag.value.x) * 0.12
		veil.near.value = close
		veil.open.value = Math.max(0, near * 5 - 4)
		this.flow.value = 1 - close * 0.4
	}
	step(dv, scene) {
		this.dt = Math.max(0.001, dv / 1000)
		super.step(dv, scene)
	}
}
