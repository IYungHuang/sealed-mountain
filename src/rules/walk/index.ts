// 走路的段落登記表：新的一段＝一份資料加這裡一筆
import type { Area } from './area.js'
import { PASSAGE } from './areas/passage.js'

export const AREAS: Record<string, Area> = { [PASSAGE.id]: PASSAGE }
export const areaOf = (id: unknown): Area | null =>
	typeof id === 'string' && Object.hasOwn(AREAS, id) ? AREAS[id] : null
export { Area, type AreaDef, GIRTH } from './area.js'
export * from './ground.js'
export * from './trigger.js'
export { RUN, Walk } from './walk.js'
