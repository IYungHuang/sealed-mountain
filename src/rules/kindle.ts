// 火與立著的東西怎麼互相影響。只推算、不改狀態：預覽、AI 與正式結算都用這一份。
import { dist, type Vec } from './arena.js'
import { OIL_FIRE_TURNS } from './ground.js'
import { propOf, type PropState } from './props.js'
import { pour } from './reactions.js'
import { type Element, type Reaction, type Surface, SURFACE_R, SURFACE_TURNS } from './surfaces.js'

export interface Ground {
	surfaces: Surface[]
	props: PropState[]
	reactions: Reaction[]
}

/** 一次潑出好幾樣：前面的先鋪好，最後一樣才觸發反應，所以「油、火」一定會炸 */
export function splash(
	list: readonly Surface[],
	at: Vec,
	elements: readonly Element[],
	by: string,
	fed = false,
): Pick<Ground, 'surfaces' | 'reactions'> {
	const last = elements.at(-1)
	if (!last) return { surfaces: [...list], reactions: [] }
	const base = { x: at.x, z: at.z, r: SURFACE_R, high: false, left: SURFACE_TURNS, by }
	let id = list.reduce((n, s) => Math.max(n, s.id), 0)
	const laid = elements.slice(0, -1).map((kind) => ({ ...base, kind, id: ++id }))
	const out = pour([...list, ...laid], {
		...base,
		kind: last,
		...(fed ? { fed, left: OIL_FIRE_TURNS } : {}),
	})
	return { surfaces: out.list, reactions: out.reactions }
}

/** 碰得到它的火 */
const licked = (p: PropState, list: readonly Surface[]): Surface | undefined =>
	list.find((s) => s.kind === 'fire' && !s.high && dist(s, p) < s.r + propOf(p).radius * 0.5)

const change = (g: Ground, i: number, pick: 'catchFire' | 'burnOut', direct = false) => {
	const p = g.props[i]
	const fate = pick === 'catchFire' ? propOf(p).catchFire(direct) : propOf(p).burnOut()
	if (!fate) return
	const { burn: _, ...rest } = p
	g.props[i] = { ...rest, standing: fate.standing, ...(fate.burn ? { burn: fate.burn } : {}) }
	// 誰的火點著的，燒出來的火就算誰的
	const by = licked(p, g.surfaces)?.by ?? ''
	const next = splash(g.surfaces, p, fate.pours ?? [], by, fate.fed)
	g.surfaces = next.surfaces
	g.reactions.push(...next.reactions)
}

/**
 * 地面變了之後，把火傳給碰到的東西，一路連鎖到停。
 * direct：有人親手點的，油桶當場就炸；火自己蔓延過來的會先冒煙一回合，讓人來得及離開
 */
export function kindle(from: Ground, direct: boolean): Ground {
	const g: Ground = { ...from, props: [...from.props], reactions: [...from.reactions] }
	const tried = new Set<number>()
	for (;;) {
		const i = g.props.findIndex(
			(p, k) => p.standing && !p.burn && !tried.has(k) && licked(p, g.surfaces),
		)
		if (i < 0) break
		tried.add(i)
		change(g, i, 'catchFire', direct)
	}
	// 身邊的火被澆熄，它也跟著熄
	g.props = g.props.map((p) => {
		if (!p.burn || licked(p, g.surfaces)) return p
		const { burn: _, ...rest } = p
		return rest
	})
	return g
}

/** 過一回合：燒完的垮掉或炸開，再把火傳出去 */
export function ageProps(from: Ground): Ground {
	const g: Ground = { ...from, props: [...from.props], reactions: [...from.reactions] }
	g.props.forEach((p, i) => {
		if (!p.standing || !p.burn) return
		if (p.burn > 1) g.props[i] = { ...p, burn: p.burn - 1 }
		else change(g, i, 'burnOut')
	})
	return kindle(g, false)
}
