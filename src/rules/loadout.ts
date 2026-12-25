// 一位成員此刻的全部數值：英雄本身，再疊上裝備。規則核心、AI 與預覽只問這一份，不直接讀英雄。
// 同一種加成先相加、最後乘一次，所以裝備的先後不影響結果。狀態（增益、減益）另外在 status.ts 乘上去。
import {
	type Bearer,
	type Bonus,
	type Owned,
	type Swing,
	type Trait,
	type TraitContext,
	traitsOf,
} from './gear.js'
import { type Hero, HEROES, heroOf } from './heroes.js'
import type { ResistSource } from './resist.js'

export class Loadout {
	constructor(
		protected readonly hero: Hero,
		protected readonly traits: readonly Trait[] = [],
	) {}
	private sum(key: Exclude<keyof Bonus, 'resists'>): number {
		return this.traits.reduce((n, t) => n + (t.bonus[key] ?? 0), 0)
	}
	/** 近戰只打得到近處 */
	get melee(): boolean {
		return this.hero.melee
	}
	/** 普通出招也是魔力 */
	get arcane(): boolean {
		return this.hero.arcane
	}
	get kindles(): boolean {
		return this.hero.kindles
	}
	get maxHp(): number {
		return this.hero.maxHp
	}
	/** 1 點行動點走幾公尺 */
	get stride(): number {
		return Math.max(1, this.hero.stride + this.sum('stride'))
	}
	/** 爬上高處不必多花點數 */
	get nimble(): boolean {
		return this.hero.nimble
	}
	/** 出招傷害倍率 */
	get might(): number {
		return this.hero.might * (1 + this.sum('might'))
	}
	/** 全段格擋後反擊的倍率 */
	get riposte(): number {
		return this.hero.riposte * (1 + this.sum('riposte'))
	}
	/** 替多近的隊友擋下一段（公尺）；0 是不會 */
	get ward(): number {
		return this.hero.ward ? Math.max(0, this.hero.ward + this.sum('ward')) : 0
	}
	/** 本身與裝備的抗性；藥水與增減益由狀態提供 */
	get resists(): readonly ResistSource[] {
		return [
			{ origin: 'nature', resists: this.hero.resists },
			...this.traits.flatMap(({ bonus: { resists } }) =>
				resists ? [{ origin: 'gear' as const, resists }] : [],
			),
		]
	}
	/** 裝備讓挨到的傷害剩幾成 */
	taken(who: Bearer): number {
		return this.traits.reduce((k, t) => k * t.taken(who), 1)
	}
	/** 裝備讓這一下多痛 */
	dealt(swing: Swing): number {
		return this.traits.reduce((k, t) => k * t.dealt(swing), 1)
	}
	/** 救起隊友時多回幾成 */
	get mercy(): number {
		return this.traits.reduce((n, t) => n + t.mercy, 0)
	}
	onTurn(ctx: TraitContext): void {
		for (const t of this.traits) t.onTurn(ctx)
	}
	onParried(ctx: TraitContext): void {
		for (const t of this.traits) t.onParried(ctx)
	}
	atRange(near: boolean): number {
		return this.hero.atRange(near)
	}
	footing(moved: boolean, stay: number): number {
		return this.hero.footing(moved, stay)
	}
}

const BARE = new Map(HEROES.map((h) => [h, new Loadout(h)]))
export const loadoutOf = (p: { hero: number; gear?: readonly Owned[] }): Loadout =>
	p.gear?.length ? new Loadout(heroOf(p), traitsOf(p.gear)) : BARE.get(heroOf(p))!
