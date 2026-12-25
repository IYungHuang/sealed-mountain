// 一位成員此刻的全部數值：英雄本身，之後再疊上裝備與符文。規則核心、AI 與預覽只問這一份，
// 不直接讀英雄。狀態（增益、減益）另外在 status.ts 乘上去。
import { type Hero, HEROES, heroOf } from './heroes.js'
import type { ResistSource } from './resist.js'

export class Loadout {
	constructor(protected readonly hero: Hero) {}
	/** 近戰只打得到近處 */
	get melee(): boolean {
		return this.hero.melee
	}
	get kindles(): boolean {
		return this.hero.kindles
	}
	get maxHp(): number {
		return this.hero.maxHp
	}
	/** 1 點行動點走幾公尺 */
	get stride(): number {
		return this.hero.stride
	}
	/** 爬上高處不必多花點數 */
	get nimble(): boolean {
		return this.hero.nimble
	}
	/** 出招傷害倍率 */
	get might(): number {
		return this.hero.might
	}
	/** 全段格擋後反擊的倍率 */
	get riposte(): number {
		return this.hero.riposte
	}
	/** 替多近的隊友擋下一段（公尺）；0 是不會 */
	get ward(): number {
		return this.hero.ward
	}
	/** 本身與裝備的抗性；藥水與增減益由狀態提供 */
	get resists(): readonly ResistSource[] {
		return [{ origin: 'nature', resists: this.hero.resists }]
	}
	atRange(near: boolean): number {
		return this.hero.atRange(near)
	}
	footing(moved: boolean, stay: number): number {
		return this.hero.footing(moved, stay)
	}
}

const BARE = new Map(HEROES.map((h) => [h, new Loadout(h)]))
export const loadoutOf = (p: { hero: number }): Loadout => BARE.get(heroOf(p))!
