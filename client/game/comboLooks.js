// 隊友連續技接上的那一下長什麼樣。每一種是一個類別，跟規則 combos.ts 的編號對應。
import { ELEMENT_COLOR } from './ground.js'

export class ComboLook {
	constructor() {
		if (new.target === ComboLook) throw new Error('ComboLook 是抽象類別')
	}
	/** 用哪個聲音 */
	sound = 'slam'
	/** 傳到場地的震動 */
	power = 0.8
	/** at：打在身上的位置；floor：腳下 */
	burst(_at, _floor, _fx) {
		throw new Error('ComboLook.burst 要由子類別實作')
	}
}
/** 拔根：整把根鬚連土帶泥被扯起來 */
class UprootLook extends ComboLook {
	sound = 'uproot'
	power = 1.3
	burst(at, floor, { sparks, smoke, glint }) {
		glint({ ...at, size: 3.4, color: 0xe8e2c8, life: 420, rot: 0.5 })
		sparks({
			...floor,
			count: 70,
			speed: 4.2,
			dy: 5.5,
			color: 0xb8925c,
			life: 0.95,
			size: 0.06,
			spread: 0.8,
		})
		sparks({
			...floor,
			count: 44,
			speed: 3,
			dy: 4.4,
			color: ELEMENT_COLOR.wood,
			life: 1.1,
			size: 0.04,
			spread: 0.7,
		})
		for (let i = 0; i < 6; i++)
			smoke({
				x: floor.x + Math.cos(i * 1.05) * 0.9,
				y: floor.y,
				z: floor.z + Math.sin(i * 1.05) * 0.9,
				size: 1.7,
				color: 0x5a4a35,
				vy: 0.9,
				life: 950,
			})
	}
}
/** 夾擊：正面與側面兩道刀光交叉 */
class PincerLook extends ComboLook {
	sound = 'pincer'
	burst(at, _floor, { sparks, glint }) {
		for (const rot of [0.6, -0.6]) glint({ ...at, size: 3, color: 0xfff0d0, life: 340, rot })
		for (const x of [-1, 1])
			sparks({
				...at,
				x: at.x + x * 0.5,
				count: 26,
				speed: 6,
				color: 0xffd9a0,
				life: 0.45,
				size: 0.03,
				spread: 0.15,
			})
	}
}
export const COMBO_LOOKS = { uproot: new UprootLook(), pincer: new PincerLook() }
