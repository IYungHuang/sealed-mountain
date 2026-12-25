// 煙道的光：背後是火門縫裡的紅，中間一段只有自己帶著的，前面是營火；門洞外面是豎井那把黃銅色的扇子。
import { WELL_AT } from '../../../../src/rules/arenas/well.ts'
import { TOP } from '../../../set/borrowed.js'
import { wellBeams } from '../../../world/well.js'
import { Carried, Lamp } from '../../lamps.js'

const SEARED = [1, 0.3, 0.07]
export const FIRE_AT = [12.3, WELL_AT.y, -20.6]
/** 戰場的原點在走路座標的哪裡 */
export const WELL_BASE = [WELL_AT.x, WELL_AT.y - TOP, WELL_AT.z]

export const LAMPS = {
	/** 剛關上的火門 */
	door: new Lamp({
		at: [0, 1.4, 2.6],
		floor: 0.4,
		r: 9.5,
		gain: 0.85,
		tint: SEARED,
		kind: 'none',
		flicker: 0.12,
	}),
	/** 營火照到彎道裡來的 */
	spill: new Lamp({
		at: [7, 5, -18.8],
		floor: 4,
		r: 5.6,
		gain: 0.6,
		tint: [1, 0.5, 0.17],
		kind: 'none',
		flicker: 0.12,
	}),
	fire: new Lamp({
		at: [FIRE_AT[0], FIRE_AT[1] + 0.75, FIRE_AT[2]],
		floor: FIRE_AT[1],
		r: 5.8,
		gain: 1.25,
		tint: [1, 0.44, 0.13],
		kind: 'fire',
		flicker: 0.12,
	}),
}
export const OWN = new Carried({
	at: [0, 2, 0],
	floor: 0,
	r: 5,
	gain: 0.34,
	tint: [0.86, 0.88, 0.95],
	flicker: 0.04,
})
export const ALL_LAMPS = [...Object.values(LAMPS), OWN]

/** 光柱自己不知道有牆：過了這個 z 就是岩石裡，照不到 */
const behindRock = (beam, z) =>
	Object.assign(Object.create(beam), {
		at: (p) => beam.at(p).mul(p.z.smoothstep(z, z + 0.9).oneMinus()),
	})
/** 長縫的光掃到南牆的棧道上，也從門洞斜斜照進營火那一間 */
export const BEAMS = wellBeams(WELL_BASE, [
	{ from: [0.3, 8.4], to: [-1.6, 0.4, 9.6], r: 2.3, gain: 0.8 },
	{ from: [0.3, 9], to: [6.2, 0.4, 11.4], r: 1.5, gain: 0.75 },
]).map((b, i, all) => behindRock(b, i === all.length - 1 ? -23.2 : -25.2))
export const GOLD = [1, 0.6, 0.22]
