/** 輪廓光、倒影與金屬反射的方向和顏色。換場地只換這一份 */
export class LightRig {
	fireDir = [0, 0.45, -0.9]
	fireRim = [1.0, 0.36, 0.09]
	coldDir = [-0.5, 0.8, 0.35]
	coldRim = [0.16, 0.3, 0.62]
	gateDir = [0, 0.2, -0.98]
}

/** 山門：火從門縫來 */
export const GATE_LIGHT = new LightRig()

let current = GATE_LIGHT
export const lightRig = () => current
export function useLight(next) {
	current = next
	return current
}
