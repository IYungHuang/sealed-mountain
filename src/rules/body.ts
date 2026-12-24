// 潑在身上的元素。身上沾的東西當成疊在同一處的幾塊地面，交給同一份反應規則，所以地上會怎樣、身上就怎樣。
import { pour } from './reactions.js'
import { STATUSES, type StatusId, type StatusState, withStatus } from './status.js'
import { type Element, type Flash, type Surface, SURFACE_TURNS } from './surfaces.js'

const SPOT = { x: 0, z: 0, r: 1, high: false, by: '' }
const COATS = Object.values(STATUSES).filter((s) => s.coat)
const coatId = (kind: Surface['kind']): StatusId | undefined =>
	COATS.find((s) => s.coat === kind)?.id

/** 剛沾上的一份 */
const fresh = (kind: Element): Pick<Surface, 'left' | 'dose'> => {
	const effect = COATS.find((s) => s.coat === kind)
	return {
		left: effect?.turns ?? SURFACE_TURNS,
		...(effect?.stacks ? { dose: 1 } : {}),
	}
}

/** 身上沾著的，換成一塊塊地面 */
export const coatsOf = (list: readonly StatusState[]): Surface[] =>
	list.flatMap((s, i) => {
		const { coat } = STATUSES[s.id]
		return coat
			? [
					{
						...SPOT,
						id: i + 1,
						kind: coat,
						left: s.left ?? Infinity,
						...(s.fed ? { fed: true } : {}),
						...(s.stack ? { dose: s.stack } : {}),
					},
				]
			: []
	})
export const hasCoat = (list: readonly StatusState[], kind: Element): boolean =>
	list.some((s) => STATUSES[s.id].coat === kind)

/** 依序潑上這幾樣之後，身上變成什麼、發生哪些反應。只推算，不改傳入的資料 */
export function douse(
	list: readonly StatusState[],
	elements: readonly Element[],
): { statuses: StatusState[]; reactions: Flash[] } {
	let statuses = [...list]
	const reactions: Flash[] = []
	for (const kind of elements) {
		const next = pour(coatsOf(statuses), { ...SPOT, kind, ...fresh(kind) })
		const kept = statuses.filter((s) => {
			const { coat } = STATUSES[s.id]
			return !coat || next.list.some((o) => o.kind === coat)
		})
		statuses = kept
		for (const o of next.list) {
			const id = coatId(o.kind)
			if (!id) continue
			const old = statuses.find((s) => s.id === id)
			const left = Number.isFinite(o.left) ? o.left : null
			if (old && old.left === left && !!old.fed === !!o.fed && old.stack === o.dose) continue
			statuses = withStatus(statuses, id, {
				left,
				...(o.fed ? { fed: true } : {}),
				...(o.dose ? { stack: o.dose } : {}),
			})
		}
		for (const { type, dose } of next.reactions) {
			reactions.push({ type, ...(dose ? { dose } : {}) })
			if (type !== 'freeze') continue
			// 凍住就把水和冰都用掉；凍不住的時候冰還留著
			const iced = withStatus(statuses, 'frozen')
			if (iced.some((s) => s.id === 'frozen')) statuses = iced.filter((s) => s.id !== 'chilled')
		}
	}
	return { statuses, reactions }
}
