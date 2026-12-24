// 第二關教的事：站哪裡、什麼時候走、怎麼用場上的東西。每一課都從玩家當下站的地方出題，不把人搬來搬去。
import { dist, type Vec } from './arena.js'
import type { Flasks } from './sources.js'
import type { Element } from './surfaces.js'
import {
	type DefenseMode,
	Lesson,
	type LessonFacts,
	type LessonScene,
	type LessonScript,
	type LessonView,
} from './lessons.js'

/** 在場上走動的一課。隨時可以結束回合，所以一定不會卡死：沒做到就重新出題 */
export abstract class FieldLesson extends Lesson {
	readonly side = 'field'
	override readonly modes: readonly DefenseMode[] = ['parry', 'dodge']
	/** 除了走動、結束回合與防守，還開放什麼 */
	protected readonly opens: readonly string[] = []
	/** 結束回合後魔王會不會出手 */
	get swings(): boolean {
		return this.script !== null
	}
	allows(kind: string, card?: string): boolean {
		return (
			['move', 'end', 'defend', ...this.opens].includes(kind) &&
			(kind !== 'attack' || card === undefined || card === 'steady')
		)
	}
	/** 做到就過；結束回合還沒做到就重來。魔王會出手的課等他揮完才算 */
	override verdict(f: LessonFacts): boolean | null {
		if (f.beat === 'swing') return this.learned(f)
		if (this.swings) return null
		return this.learned(f) || (f.kind === 'end' ? false : null)
	}
}
const NEAR_GOAL = 0.9
/** 點偏這麼多也還要算數 */
export const SLACK = 0.6
/** 最近的合格落點，而且周圍都合格；太窄找不到時才退而求其次 */
function safest(v: LessonView, ok: (at: Vec) => boolean): Vec | undefined {
	const list = v.spots().filter(ok)
	const around = (s: Vec) =>
		[0, 1, 2, 3, 4, 5, 6, 7].every((i) => {
			const a = (i / 8) * Math.PI * 2
			return ok({ x: s.x + Math.cos(a) * SLACK, z: s.z + Math.sin(a) * SLACK })
		})
	const at = list.find(around) ?? list[0]
	return at && { x: at.x, z: at.z }
}

/** 走到亮起的地方。示範近、實做遠，看得到點數怎麼花 */
export class WalkLesson extends FieldLesson {
	override goal(v: LessonView, guided: boolean): Vec | undefined {
		const cost = guided ? 1 : 3
		const list = v.spots().filter((s) => s.cost === cost && dist(s, v.boss) > 6)
		const at = list.at(-1)
		return at && { x: at.x, z: at.z }
	}
	learned(f: LessonFacts): boolean {
		return !!f.goal && dist(f.at, f.goal) <= NEAR_GOAL
	}
}

/** 照本子出手的走位課。實做可以換一份更像正式戰鬥的 */
abstract class SwungLesson extends FieldLesson {
	constructor(
		id: string,
		override readonly script: LessonScript,
		private readonly real: LessonScript = script,
	) {
		super(id)
	}
	override scriptFor(guided: boolean): LessonScript {
		return guided ? this.script : this.real
	}
}

/** 刀往他站的地方砸：走出範圍 */
export class EvadeLesson extends SwungLesson {
	override readonly finish = 'end'
	override goal(v: LessonView, guided: boolean): Vec | undefined {
		return guided ? safest(v, (s) => !v.danger(s).inside) : undefined
	}
	learned(f: LessonFacts): boolean {
		return !f.inside
	}
}

/** 魔王只盯著他站的那一側：繞過去打 */
export class FlankLesson extends FieldLesson {
	override readonly finish = 'act'
	protected override readonly opens = ['attack']
	override scene(v: LessonView): LessonScene {
		return { facing: v.me.x < -0.6 ? -1 : v.me.x > 0.6 ? 1 : 0 }
	}
	override goal(v: LessonView, guided: boolean): Vec | undefined {
		return guided ? safest(v, (s) => v.flank(s) && v.reach(s)) : undefined
	}
	learned(f: LessonFacts): boolean {
		// 這一課只看站位，節奏第一關教過了
		return f.kind === 'attack' && f.flank
	}
	override verdict(f: LessonFacts): boolean | null {
		// 這一課教的是繞到側面，打正面就是沒做到
		return f.kind === 'attack' ? this.learned(f) : super.verdict(f)
	}
}

/** 整條路都在範圍裡，只有落石後面躲得住 */
export class CoverLesson extends SwungLesson {
	override readonly finish = 'end'
	override scene(v: LessonView): LessonScene {
		// 落在旁邊：要走幾步，但一定走得到
		const at = v
			.spots()
			.filter((s) => dist(s, v.me) > 2.4 && dist(s, v.boss) > 6 && dist(s, v.boss) < 11)
			.filter((s) => Math.abs(s.x) < 2.2 && (!v.mate || dist(s, v.mate) > 2.4))[0]
		return at ? { props: [{ kind: 'boulder', x: at.x, z: at.z, standing: true }] } : { props: [] }
	}
	override goal(v: LessonView, guided: boolean): Vec | undefined {
		return guided ? safest(v, (s) => v.danger(s).covered) : undefined
	}
	learned(f: LessonFacts): boolean {
		return f.covered
	}
}

/** 走到倒地的隊友身邊，把人拉起來 */
export class RescueLesson extends FieldLesson {
	override readonly once = true
	override readonly finish = 'act'
	protected override readonly opens = ['rescue']
	override scene(): LessonScene {
		return { props: [] }
	}
	override goal(v: LessonView): Vec | undefined {
		const { mate } = v
		return mate && safest(v, (s) => dist(s, mate) < 1.8)
	}
	learned(f: LessonFacts): boolean {
		return f.rescued
	}
}

/** 瓶子丟得到的距離，留一點餘裕 */
const REACH = 6.4
/** 靠施法的人自己就會的兩種；其餘的人發油和火 */
const casts = (v: LessonView): boolean => v.me.spells.includes('ice')

/**
 * 元素接起來用，對著身體丟。示範時牠身上已經沾好一種，補上另一種；實做時兩樣都自己來。
 * 油碰到火就爆燃；水碰到冰就凍住，少打一段。
 */
export class ElementLesson extends SwungLesson {
	override readonly finish = 'cast'
	override readonly live = true
	protected override readonly opens = ['cast']
	/** 不管平常帶什麼，這一課都發得夠用 */
	override kit(v: LessonView): Flasks {
		return casts(v) ? {} : { oil: 1, fire: 1 }
	}
	override scene(v: LessonView, guided: boolean): LessonScene {
		const coat = !guided ? null : casts(v) ? 'wet' : 'oiled'
		return { props: [], surfaces: [], coat }
	}
	/** 站得太遠丟不到，先亮出該走到哪裡 */
	override goal(v: LessonView): Vec | undefined {
		const near = (at: Vec) => dist(at, v.boss) - v.foot < REACH
		return near(v.me) ? undefined : safest(v, near)
	}
	/** 身上還沒沾東西就先鋪，沾好了就引發；反應過後不再提示 */
	override cue(v: LessonView, guided: boolean): Element | undefined {
		const [fuel, spark]: readonly Element[] = casts(v) ? ['water', 'ice'] : ['oil', 'fire']
		if (v.coats.includes(fuel)) return guided ? spark : undefined
		return v.coats.length || v.iced ? undefined : fuel
	}
	learned(f: LessonFacts): boolean {
		return f.scorched || f.frozen
	}
	override verdict(f: LessonFacts): boolean | null {
		if (f.beat !== 'swing') return null
		// 牠身上還有東西就再等一回合；什麼都不剩才算沒接起來
		return this.learned(f) || (f.coated ? null : false)
	}
}
