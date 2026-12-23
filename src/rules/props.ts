// 場上立著的東西。房間裡只存 { kind, x, z, standing }；擋不擋路、能不能躲、能不能推倒由這裡的類別決定。
import type { Vec } from './arena.js'

export type PropKind = 'pillar'
export interface PropState extends Vec {
	kind: PropKind
	standing: boolean
}

export abstract class TerrainProp {
	abstract readonly kind: PropKind
	/** 擋路與擋刀的半徑（公尺） */
	abstract readonly radius: number
	/** 躲在後面多近才算有掩護；0 是擋不了 */
	readonly cover: number = 0
	/** 推向魔王的傷害；0 是推不動 */
	readonly topple: number = 0
}

class Pillar extends TerrainProp {
	readonly kind = 'pillar'
	readonly radius = 0.55
	override readonly cover = 2.6
	override readonly topple = 40
}

export const PROPS: Record<PropKind, TerrainProp> = { pillar: new Pillar() }
export const propOf = (p: Pick<PropState, 'kind'>): TerrainProp => PROPS[p.kind]
