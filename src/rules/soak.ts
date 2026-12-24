// 元素沾到身上。會沾上元素的都是一個 Soaked，走同一份規則；這裡不問他站哪一邊。
// 反應規則先算出原本會怎樣，抗性在這裡最後才套上去。
import { dist, type Vec } from './arena.js'
import { coatsOf, douse } from './body.js'
import { GROUND } from './ground.js'
import { ruleOf } from './reactions.js'
import { eased, lasting, resistOf, type ResistKind, type ResistSource } from './resist.js'
import { STATUSES, type StatusId, type StatusState, withStatus } from './status.js'
import { type Element, type ReactionType, type Surface } from './surfaces.js'

export interface Soaked extends Vec {
	/** 傷害表看哪一欄：差別在體型，不在敵我 */
	build: 'hero' | 'boss'
	/** 在高台上 */
	high: boolean
	/** 腳踩得到地；嵌在場景裡的魔王碰不到 */
	grounded: boolean
	statuses: readonly StatusState[]
	resists: readonly ResistSource[]
}

/** 是不是真的踩在裡面 */
export const standsIn = (who: Soaked, s: Vec & Pick<Surface, 'r' | 'high'>): boolean =>
	who.grounded && s.high === who.high && dist(s, who) < s.r

/** 蒸汽只遮視線，不歸任何抗性管 */
const hurtBy = (who: Soaked, kind: ResistKind | 'steam', dmg: number): number =>
	kind === 'steam' ? dmg : eased(dmg, resistOf(who.resists, kind))

/** 這種反應傷他多少 */
export function reactionHurt(who: Soaked, type: ReactionType): number {
	const rule = ruleOf(type)
	return hurtBy(who, rule.kin, rule[who.build])
}

/** 加上一種狀態；扛得住就換成比較輕的那一種 */
export function afflict(who: Soaked, id: StatusId): StatusState[] {
	const { kin, milder } = STATUSES[id]
	if (milder && kin && lasting(1, resistOf(who.resists, kin)) < 1) return afflict(who, milder)
	return withStatus(who.statuses, id)
}

/** 依序沾上這幾樣之後，身上變成什麼、發生哪些反應。只推算，不改傳入的資料 */
export function soak(
	who: Soaked,
	elements: readonly Element[],
): { statuses: StatusState[]; reactions: ReactionType[] } {
	let statuses = [...who.statuses]
	const reactions: ReactionType[] = []
	for (const element of elements) {
		const before = statuses
		const next = douse(before, [element])
		reactions.push(...next.reactions)
		statuses = next.statuses
		// 只有這一下新沾上的才受抗性影響
		for (const s of next.statuses) {
			if (before.includes(s)) continue
			const { coat, milder } = STATUSES[s.id]
			if (milder) statuses = afflict({ ...who, statuses: statuses.filter((o) => o !== s) }, s.id)
			else if (coat && s.left !== null) {
				const left = lasting(s.left, resistOf(who.resists, coat))
				statuses = statuses.flatMap((o) => (o !== s ? [o] : left > 0 ? [{ ...s, left }] : []))
			}
		}
	}
	return { statuses, reactions }
}

/** 沾在身上的火比站在火裡輕多少：人會拍掉，巨人不會 */
const CLING = { hero: 0.5, boss: 1 }

/** 腳下與身上的，敵人出手後一共會傷他多少；只算最痛的一處 */
export const searOf = (who: Soaked, surfaces: readonly Surface[]): number =>
	Math.max(
		0,
		...surfaces
			.filter((s) => standsIn(who, s))
			.map((s) => hurtBy(who, s.kind, GROUND[s.kind][who.build](s))),
		...coatsOf(who.statuses).map((s) =>
			hurtBy(who, s.kind, GROUND[s.kind][who.build](s) * CLING[who.build]),
		),
	)
