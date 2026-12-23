// 場上立著的東西。房間裡只存 { kind, x, z, standing }；擋不擋路、能不能躲、能不能推倒由這裡的類別決定。
import type { Vec } from './arena.js'

export type PropKind = 'pillar' | 'boulder'
export interface PropState extends Vec {
	kind: PropKind
	standing: boolean
}

export abstract class TerrainProp {
	abstract readonly kind: PropKind
	abstract readonly name: string
	/** 擋路與擋刀的半徑（公尺） */
	abstract readonly radius: number
	/** 躲在後面多近才算有掩護；0 是擋不了 */
	readonly cover: number = 0
	/** 推向魔王的傷害；0 是推不動 */
	readonly topple: number = 0
}

class Pillar extends TerrainProp {
	readonly kind = 'pillar'
	readonly name = '石柱'
	readonly radius = 0.55
	override readonly cover = 2.6
	override readonly topple = 40
}

/** 石雨留下的落石：矮，要貼近才躲得住，推過去也輕一點 */
class Boulder extends TerrainProp {
	readonly kind = 'boulder'
	readonly name = '落石'
	readonly radius = 0.6
	override readonly cover = 2
	override readonly topple = 24
}

export const PROPS: Record<PropKind, TerrainProp> = {
	pillar: new Pillar(),
	boulder: new Boulder(),
}
export const propOf = (p: Pick<PropState, 'kind'>): TerrainProp => PROPS[p.kind]
