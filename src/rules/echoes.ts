// 分身：跟本尊一起預告、一起動作，但只有本尊真的打得到人。站在分身範圍裡的人只會心頭一緊，少量失血。
// 誰分得出來只有一條規則（discerns），AI、預覽與畫面都問它：照得到光，影子就藏不住。
import { dist, type Vec } from './arena.js'
import type { Lamp } from './layout.js'
import type { Surface } from './surfaces.js'

/** 沒看穿的分身掃過身上，是那一招每段傷害的幾成；算魔力，照魔力抗性增減 */
export const CHILL = 0.6
/** 被打散之後，隔幾回合再出現 */
export const ECHO_REST = 2
/** 火光照多遠（公尺，從火的邊緣算） */
const FIRELIGHT = 1.2

/** 場上所有照得出影子的光：燈，加上正在燒的火。畫面的光池與下面的 litAt 都用這一份 */
export const lightsOf = ({
	lamps = [],
	surfaces,
}: {
	lamps?: readonly Lamp[]
	surfaces: readonly Surface[]
}): Lamp[] => [
	...lamps.map(({ x, z, r, id }) => (id ? { x, z, r, id } : { x, z, r })),
	...surfaces.filter((s) => s.kind === 'fire').map(({ x, z, r }) => ({ x, z, r: r + FIRELIGHT })),
]
/** 這裡照不照得到光 */
export const litAt = (at: Vec, from: Parameters<typeof lightsOf>[0]): boolean =>
	lightsOf(from).some((l) => dist(l, at) <= l.r)
/** 這裡有多亮 0～1：燈下全亮，過了範圍慢慢暗掉，沒有一刀切的邊 */
export const lightAt = (at: Vec, from: Parameters<typeof lightsOf>[0]): number =>
	lightsOf(from).reduce(
		(best, l) => Math.max(best, Math.min(1, Math.max(0, (1.4 - dist(l, at) / l.r) / 0.6))),
		0,
	)
