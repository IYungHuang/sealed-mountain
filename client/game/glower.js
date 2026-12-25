// 眼神：把主敵的情緒換成眼睛的顏色與亮度，牠自己和旁邊看的都用這一份。
// 顏色只說牠多急著出手，跟介面的引信同一組；到了第幾階段用亮度與睜眼的數量說，兩件事才不會混在一起。
import { Color } from 'three/webgpu'
import { makeShine } from '../gfx/eyeshine.js'
import { STAGE_COLOR } from './temper.js'

const TO = new Color()
/** 引信的顏色提到最亮：亮度由 POWER 決定 */
const HUE = STAGE_COLOR.map((c) => {
	const { r, g, b } = TO.set(c)
	return new Color(r, g, b).multiplyScalar(1 / Math.max(r, g, b))
})
/** 四段各多亮 */
const POWER = [2.2, 4.5, 7, 10]

export class Glower {
	shine = makeShine()
	stage = 0
	late = false
	over = false
	constructor() {
		this.shine.color.value.copy(HUE[0])
	}
	/** 主敵現在：stage 急到第幾段、late 過了第一階段、over 倒下了 */
	step(dv, { stage, late, over }) {
		Object.assign(this, { stage, late, over })
		const { color, power } = this.shine,
			k = 1 - Math.exp(-dv * (stage ? 0.012 : 0.004))
		color.value.lerp(HUE[stage], k)
		power.value += ((over ? 0 : POWER[stage] * (late ? 1.45 : 1)) - power.value) * k
	}
	/** 旁觀的有幾成睜著眼：越急越多，後段全部盯著看 */
	get watching() {
		if (this.over) return 0
		return this.late ? 1 : [0.55, 0.7, 0.9, 1][this.stage]
	}
}
