// 走路的段落登記表：新的一段＝一份資料加這裡一筆
import type { Area } from './area.js'
import { DIMMING } from './areas/dimming.js'
import { FLUE } from './areas/flue.js'
import { HAULWAY } from './areas/haulway.js'
import { PASSAGE } from './areas/passage.js'

export const AREAS: Record<string, Area> = Object.fromEntries(
	[PASSAGE, DIMMING, HAULWAY, FLUE].map((a) => [a.id, a]),
)
export const areaOf = (id: unknown): Area | null =>
	typeof id === 'string' && Object.hasOwn(AREAS, id) ? AREAS[id] : null
export { Area, type AreaDef, GIRTH } from './area.js'
export * from './ground.js'
export * from './trigger.js'
export { RUN, Walk } from './walk.js'
