import * as THREE from 'three/webgpu'
import { uniform } from 'three/tsl'

/** 輪廓光、倒影與金屬反射的方向和顏色。換場地只換這一份 */
export class LightRig {
	/** 主光從哪來、給輪廓什麼顏色 */
	fireDir = [0, 0.45, -0.9]
	fireRim = [1.0, 0.36, 0.09]
	coldDir = [-0.5, 0.8, 0.35]
	coldRim = [0.16, 0.3, 0.62]
	gateDir = [0, 0.2, -0.98]
	/** 空氣裡的光束 */
	ray = [1.0, 0.36, 0.1]
}

/** 山門：火從門縫來 */
export const GATE_LIGHT = new LightRig()

/** 門裡面：天光從高處落下，沒有火 */
export class DaylightRig extends LightRig {
	fireDir = [-0.4, 0.28, -0.87]
	fireRim = [0.36, 0.48, 0.6]
	coldRim = [0.14, 0.22, 0.34]
	ray = [0.42, 0.58, 0.74]
}

/** 山門大廳：天光從西側拱頂的破洞斜進來；地面貼著看時不能整片反白 */
export class NaveRig extends DaylightRig {
	fireDir = [-0.62, 0.5, -0.6]
	fireRim = [0.3, 0.34, 0.37]
	coldRim = [0.08, 0.12, 0.18]
	ray = [0.58, 0.64, 0.68]
}

/** 地底的住處：光從岩縫漏下來，濾成灰綠 */
export class DampRig extends DaylightRig {
	fireDir = [0.38, 0.4, -0.83]
	fireRim = [0.42, 0.5, 0.4]
	coldRim = [0.15, 0.22, 0.2]
	ray = [0.5, 0.58, 0.44]
}

/** 舊地城：兩側店面的火把是主角，頭上格柵漏一點冷光 */
export class TownRig extends DaylightRig {
	fireDir = [-0.55, 0.45, -0.7]
	fireRim = [0.46, 0.26, 0.12]
	coldDir = [0.4, 0.8, -0.3]
	coldRim = [0.13, 0.17, 0.24]
	ray = [0.72, 0.52, 0.32]
}

/** 風井：天光從井口垂直落下，青白 */
export class ShaftRig extends DaylightRig {
	fireDir = [0.08, 0.92, -0.12]
	fireRim = [0.55, 0.68, 0.74]
	coldDir = [-0.35, 0.7, 0.4]
	coldRim = [0.18, 0.26, 0.32]
	ray = [0.62, 0.74, 0.8]
}

/** 孩子坑道：低低的暖燈從側面來，暗處只剩一點冷灰的輪廓 */
export class LampRig extends DaylightRig {
	fireDir = [-0.55, 0.5, -0.65]
	fireRim = [0.34, 0.22, 0.12]
	coldDir = [0.5, 0.7, -0.4]
	coldRim = [0.12, 0.13, 0.17]
	ray = [0.7, 0.45, 0.22]
}

/** 砌死坑道：灰白的光從牆縫斜斜漏進來，空氣裡是石灰粉 */
export class SealedRig extends DaylightRig {
	fireDir = [-0.26, 0.58, -0.77]
	fireRim = [0.46, 0.45, 0.41]
	coldDir = [0.42, 0.72, 0.55]
	coldRim = [0.16, 0.17, 0.18]
	ray = [0.68, 0.66, 0.59]
}

/** 門後的坑道：油燈的赭黃從頭上來，背後留一點門外的冷 */
export class PassageRig extends DaylightRig {
	fireDir = [-0.35, 0.72, -0.55]
	fireRim = [0.42, 0.29, 0.14]
	coldDir = [0.3, 0.6, 0.74]
	coldRim = [0.12, 0.17, 0.22]
	ray = [0.72, 0.52, 0.28]
}

/** 漸暗：快熄的燈是橘紅的，其餘是井底帶進來的冷藍灰 */
export class DimmingRig extends DaylightRig {
	fireDir = [-0.4, 0.68, -0.6]
	fireRim = [0.4, 0.2, 0.09]
	coldDir = [0.35, 0.62, 0.7]
	coldRim = [0.13, 0.18, 0.25]
	ray = [0.36, 0.22, 0.13]
}

/** 卸貨場：熱從北邊的路口貼著地漫過來，暗紅；背後是坑道帶來的灰 */
export class HeatRig extends DaylightRig {
	fireDir = [-0.42, 0.34, -0.84]
	fireRim = [0.62, 0.2, 0.08]
	coldDir = [0.4, 0.68, 0.6]
	coldRim = [0.17, 0.16, 0.17]
	ray = [0.6, 0.24, 0.11]
}

/** 煙道：頭頂沒有燈，只有一點冷灰的輪廓；背後留著火門的紅 */
export class FlueRig extends DaylightRig {
	fireDir = [0, 0.3, 0.95]
	fireRim = [0.34, 0.13, 0.06]
	coldDir = [0.3, 0.8, -0.5]
	coldRim = [0.12, 0.16, 0.22]
	ray = [0.4, 0.3, 0.2]
}

/** 門後的豎井：黃銅色的光從東牆的長縫橫掃進來，背後是鐵的冷藍 */
export class WellRig extends DaylightRig {
	fireDir = [0.84, 0.42, -0.34]
	fireRim = [0.62, 0.42, 0.16]
	coldDir = [-0.55, 0.6, 0.55]
	coldRim = [0.12, 0.19, 0.27]
	gateDir = [0.9, 0.3, -0.2]
	ray = [0.72, 0.5, 0.2]
}

let current = GATE_LIGHT
export const lightRig = () => current
/** 材質讀的是這裡：換場地只改數值，不重編著色器 */
export const LIT = Object.fromEntries(
	Object.entries(GATE_LIGHT).map(([k, v]) => [k, uniform(new THREE.Vector3(...v))]),
)
export function useLight(next) {
	current = next
	for (const k in LIT) LIT[k].value.fromArray(next[k])
	return current
}
/** 走著走著換光：路上的幾站 [離起點多遠, LightRig]，由近到遠；at 落在兩站之間就照比例混 */
export function blendLight(stops, at) {
	const i = Math.max(
			0,
			stops.findLastIndex(([d]) => d <= at),
		),
		[from, a] = stops[i],
		[to, b] = stops[Math.min(i + 1, stops.length - 1)],
		k = to > from ? Math.max(0, Math.min(1, (at - from) / (to - from))) : 0
	for (const key in LIT) LIT[key].value.fromArray(a[key].map((v, n) => v + (b[key][n] - v) * k))
}
