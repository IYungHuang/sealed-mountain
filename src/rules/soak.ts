// 元素沾到身上。會沾上元素的都是一個 Soaked，走同一份規則；這裡不問他站哪一邊。
// 反應規則先算出原本會怎樣，抗性在這裡最後才套上去。
import { dist, type Vec } from './arena.js'
import { coatsOf, douse, hasCoat } from './body.js'
import { GROUND } from './ground.js'
import { ruleOf } from './reactions.js'
import { eased, lasting, resistAll, type ResistKind, type ResistSource, roundHp } from './resist.js'
import {
	heftOf,
	STATUSES,
	type StatusId,
	type StatusState,
	touchedBy,
	withStatus,
} from './status.js'
import { type Element, type Flash, type ReactionType, type Surface } from './surfaces.js'

export interface Soaked extends Vec {
	/** 傷害表看哪一欄：差別在體型，不在敵我 */
	build: 'hero' | 'boss'
	/** 在高台上 */
	level: number
	/** 腳踩得到地；嵌在場景裡的魔王碰不到 */
	grounded: boolean
	statuses: readonly StatusState[]
	resists: readonly ResistSource[]
}

/** 是不是真的踩在裡面 */
export const standsIn = (who: Soaked, s: Vec & Pick<Surface, 'r' | 'level'>): boolean =>
	who.grounded && s.level === who.level && dist(s, who) < s.r

const hurtBy = (who: Soaked, kinds: readonly ResistKind[], dmg: number): number =>
	eased(dmg, resistAll(who.resists, kinds))
/** 蒸汽只遮視線，不歸任何抗性管 */
const kindsOf = (s: Surface): readonly ResistKind[] => (s.kind === 'steam' ? [] : [s.kind])

/** 這種反應傷他多少 */
export function reactionHurt(who: Soaked, type: ReactionType, dose = 1): number {
	const rule = ruleOf(type)
	return hurtBy(who, rule.kins, rule.force(who.build, dose))
}

/** 加上一種狀態；份量照抗性增減，太輕就換成比較輕的那一種 */
export function afflict(who: Soaked, id: StatusId): StatusState[] {
	const { kins, milder } = STATUSES[id]
	const power = lasting(1, resistAll(who.resists, kins))
	if (milder && power <= 0.5) return afflict(who, milder)
	return withStatus(who.statuses, id, power === 1 ? {} : { power })
}

/** 依序沾上這幾樣之後，身上變成什麼、發生哪些反應。只推算，不改傳入的資料 */
export function soak(
	who: Soaked,
	elements: readonly Element[],
): { statuses: StatusState[]; reactions: Flash[] } {
	let statuses = [...who.statuses]
	const reactions: Flash[] = []
	for (const element of elements) {
		// 已經沾著同一種的，再潑一次沒有新的好處
		const before = hasCoat(statuses, element) ? statuses : touchedBy(statuses, element)
		const next = douse(before, [element])
		reactions.push(...next.reactions)
		statuses = next.statuses
		// 只有這一下新沾上的才受抗性影響
		for (const s of next.statuses) {
			if (before.includes(s)) continue
			const { coat, milder } = STATUSES[s.id]
			if (milder) statuses = afflict({ ...who, statuses: statuses.filter((o) => o !== s) }, s.id)
			else if (coat && s.left !== null) {
				const left = lasting(s.left, resistAll(who.resists, [coat]))
				statuses = statuses.map((o) => (o === s ? { ...s, left } : o))
			}
		}
	}
	return { statuses, reactions }
}

/** 這個狀態此刻咬得多緊，1 是一般；畫面拿來決定火竄多高、寒氣多濃 */
export function gripOf(who: Soaked, s: StatusState): number {
	const { coat } = STATUSES[s.id]
	return heftOf(s) * (coat ? 1 - resistAll(who.resists, [coat]) : 1)
}

/** 腳下與身上的，敵人出手後一共會傷他多少；只算最痛的一處 */
export const searOf = (who: Soaked, surfaces: readonly Surface[]): number =>
	Math.max(
		0,
		...surfaces
			.filter((s) => standsIn(who, s))
			.map((s) => hurtBy(who, kindsOf(s), GROUND[s.kind][who.build](s))),
		...who.statuses.flatMap((worn) =>
			coatsOf([worn]).map((s) =>
				roundHp(hurtBy(who, kindsOf(s), GROUND[s.kind].worn(who.build, s)) * heftOf(worn)),
			),
		),
	)
