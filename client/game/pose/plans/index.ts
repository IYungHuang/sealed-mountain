// 每份英雄模型的手臂走法，由 tools/arms/plan.ts 產生；檔名就是模型名。換了模型沒重算，test/wrist.spec.ts 會抓到。
import type { ArmPlan } from '../armPlan.js'

const files: Record<string, () => Promise<{ default: unknown }>> = {
	'hero_knight_courier.glb': () => import('./hero_knight_courier.json'),
	'hero_mage_timer.glb': () => import('./hero_mage_timer.json'),
	'hero_archer_warden.glb': () => import('./hero_archer_warden.json'),
	'hero_paladin_crier.glb': () => import('./hero_paladin_crier.json'),
}
const NONE: ArmPlan = { hz: 60, clips: {} }

/** 沒有規劃過，或載不到，就照動作檔原本的手肘 */
export async function armPlanFor(model: string): Promise<ArmPlan> {
	try {
		return ((await files[model]?.())?.default as ArmPlan) ?? NONE
	} catch {
		return NONE
	}
}
