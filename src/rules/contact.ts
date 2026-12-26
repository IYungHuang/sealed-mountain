// 腳碰到地上的元素。走過去、停下來、敵人出手後還站在裡面，都問同一份；敵我都一樣。
import { dist, type Vec } from './arena.js'
import { hasCoat } from './body.js'
import { GROUND } from './ground.js'
import { reactionHurt, searOf, type Soaked, soak, standsIn } from './soak.js'
import { STATUSES, type StatusState } from './status.js'
import type { Flash, Surface } from './surfaces.js'

/** 只是走過去沾到的，撐到這回合結束 */
const PASSING = 1

export interface Contact {
	statuses: StatusState[]
	reactions: Flash[]
	/** 身上的火把腳下這一塊點著了 */
	ignites: boolean
}
/** 碰到這一塊會怎樣；沒有任何變化就是 null。stay：停在裡面，不只是走過 */
export function contact(who: Soaked, s: Surface, stay: boolean): Contact | null {
	const { kind } = s
	if (kind === 'steam') return null
	// 冰面很滑但不沾身：濕的人停在上面才會凍住
	if (kind === 'ice' && !(stay && hasCoat(who.statuses, 'water'))) return null
	const { fuel } = GROUND[kind]
	if (fuel && hasCoat(who.statuses, 'fire'))
		return {
			statuses: [...who.statuses],
			reactions: [{ type: fuel, ...(s.dose ? { dose: s.dose } : {}) }],
			ignites: true,
		}
	const old = who.statuses.find((o) => STATUSES[o.id].coat === kind)
	if (old && (!stay || old.left === null)) return null
	const next = soak(who, [kind])
	const statuses = next.statuses.map((o) => {
		if (STATUSES[o.id].coat !== kind || o.left === null || o.fed) return o
		const { turns } = STATUSES[o.id]
		// 抗性已經算在 o.left 裡，走過去的照同一個比例
		const left = stay || !turns ? o.left : (o.left * PASSING) / turns
		// 已經沾著的不會因為再踩一次而變短
		return { ...o, left: Math.max(left, old?.left ?? 0) }
	})
	return { statuses, reactions: next.reactions, ignites: false }
}

/** 腳下的每一種各挑最旺的一塊：疊了好幾塊火也只碰一次 */
export function underfoot(who: Soaked, surfaces: readonly Surface[]): Surface[] {
	const out = new Map<Surface['kind'], Surface>()
	for (const s of surfaces) {
		if (!standsIn(who, s)) continue
		const top = out.get(s.kind)
		if (!top || (s.fed && !top.fed)) out.set(s.kind, s)
	}
	return [...out.values()]
}

/** 站在這裡等敵人出完手，會掉多少血、身上變成什麼。預覽與 AI 用；正式結算另外算波及旁人 */
export function endure(
	who: Soaked,
	surfaces: readonly Surface[],
): { hurt: number; statuses: readonly StatusState[] } {
	let { statuses } = who
	let hurt = 0
	let reacted = false
	for (const s of underfoot(who, surfaces)) {
		const met = contact({ ...who, statuses }, s, true)
		if (!met) continue
		statuses = met.statuses
		for (const { type, dose } of met.reactions) hurt += reactionHurt(who, type, dose)
		reacted ||= met.reactions.length > 0
	}
	return { hurt: reacted ? hurt : searOf({ ...who, statuses }, surfaces), statuses }
}

/** 一段路上新踩進去的一塊 */
export interface Touch extends Vec {
	surface: Surface
	/** 最後停在裡面，不只是走過 */
	stay: boolean
}
/** 沿路踩進哪些元素，依先後。本來就站在裡面的不算，讓人來得及離開 */
export function trail(
	who: Soaked,
	surfaces: readonly Surface[],
	path: readonly Vec[],
	level: (p: Vec) => number,
): Touch[] {
	if (!surfaces.length) return []
	const within = (p: Vec) => {
		const here = { ...who, x: p.x, z: p.z, level: level(p) }
		return surfaces.filter((s) => standsIn(here, s))
	}
	const known = new Set(within(who))
	const out: Omit<Touch, 'stay'>[] = []
	let a: Vec = who
	for (const b of path) {
		const n = Math.max(1, Math.ceil(dist(a, b) / 0.15))
		for (let i = 1; i <= n; i++) {
			const p = { x: a.x + ((b.x - a.x) * i) / n, z: a.z + ((b.z - a.z) * i) / n }
			for (const surface of within(p)) {
				if (known.has(surface)) continue
				known.add(surface)
				out.push({ ...p, surface })
			}
		}
		a = b
	}
	const end = within(a)
	return out.map((t) => ({ ...t, stay: end.includes(t.surface) }))
}
