// 悶燒：東西裡面在燒，壞得越多，縫裡的火光越亮、越往外蔓延；掉一塊就猛地亮一下。
// 亮在哪裡由發光貼圖決定（見 gfx/ink.js 的 makeSmolder），這裡只管多亮、多遠。
import { rampAt } from './ramp.js'

export interface SmolderSpec {
	/** 火光的顏色 */
	color: string
	/** 損耗到 at 時：裡面多亮、表面裂縫多亮、從破口蔓延多遠（模型未縮放的公尺） */
	stops: readonly { at: number; burn: readonly [core: number, cracks: number, reach: number] }[]
}
/** 材質讀的 uniform */
export interface SmolderGlow {
	core: { value: number }
	cracks: { value: number }
	reach: { value: number }
}

/** 每秒追上多少；掉東西時亮幾倍、多快暗回來；呼吸般的明滅多深 */
const FOLLOW = 1.8
const FLARE = 1.2
const FADE = 2.2
const BREATH = 0.14

export class Smolder {
	private now: number[] | null = null
	private flare = 0
	private time = 0
	constructor(
		private readonly spec: SmolderSpec,
		private readonly glow: SmolderGlow,
	) {}
	/** 掉了一塊：空氣灌進去，火猛地一亮 */
	kick(): void {
		this.flare = 1
	}
	step(dt: number, wear: number): void {
		const to = rampAt(this.spec.stops, 'burn', wear)
		const k = this.now ? 1 - Math.exp(-dt * FOLLOW) : 1
		this.now = (this.now ?? to).map((v, i) => v + (to[i] - v) * k)
		this.flare *= Math.exp(-dt * FADE)
		this.time += dt
		const breath = 1 + BREATH * (Math.sin(this.time * 1.9) * 0.6 + Math.sin(this.time * 5.3) * 0.4)
		const boost = breath * (1 + this.flare * FLARE)
		this.glow.core.value = this.now[0] * boost
		this.glow.cracks.value = this.now[1] * boost
		this.glow.reach.value = this.now[2]
	}
}
