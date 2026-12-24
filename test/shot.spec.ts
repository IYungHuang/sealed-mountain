// 自動取鏡：候選只從手工構圖來。直橋仍走現成分鏡；卸貨場在灰色方塊上挑。
import { afterEach, describe, expect, it } from 'vitest'
import { BossCine } from '../client/game/core.js'
import { GiantFrame } from '../client/game/duel.js'
import { BridgeSpace, useSpace, YardSpace } from '../client/game/camera/space.js'
import {
	ClearSight,
	GuardSource,
	InFrame,
	InSpace,
	ShotPicker,
	ShotRule,
	ShotSource,
	SmashSource,
} from '../client/game/camera/shot.js'
import { GATE } from '../src/rules/arenas/gate.js'
import { YARD } from '../src/rules/arenas/yard.js'

const ASPECT = 16 / 9
const FOE = { x: 0, z: -5.6 }
const HEAD = BossCine.HEAD
const sight = { crowd: () => 0, clear: (p: { y: number }) => p.y }
const HARD = [
	{ x: 6, y: 0, z: -2 },
	{ x: -6, y: 0, z: -2 },
	{ x: -6.7, y: 1.5, z: 4 },
	{ x: 6.7, y: 0.45, z: 6 },
]

afterEach(() => useSpace(new BridgeSpace({ zones: GATE.zones })))

const seen = (
	cam: {
		pos: { x: number; y: number; z: number }
		look: { x: number; y: number; z: number }
		fov: number
	},
	pt: { x: number; y: number; z: number },
) => {
	const p = BossCine.project(cam, pt, ASPECT)
	return p.w > 0 && Math.abs(p.x) < 1 && Math.abs(p.y) < 1
}

const yard = () => useSpace(new YardSpace({ zones: YARD.zones }))

describe('取鏡介面', () => {
	it('沒實作的來源與規則直接報錯', () => {
		expect(() => new ShotSource().candidates({})).toThrow(/ShotSource/)
		expect(() => new ShotRule().reject({}, {})).toThrow(/ShotRule/)
	})
})

describe('挑機位', () => {
	it('淘汰不合法的，留下分數最低的', () => {
		class Two extends ShotSource {
			candidates() {
				return [
					{ id: 'bad', pos: { x: 99, y: 2, z: 2 }, look: { x: 0, y: 1, z: 0 }, fov: 50 },
					{ id: 'ok', pos: { x: 1, y: 2, z: 4 }, look: { x: 0, y: 1, z: 0 }, fov: 50 },
					{ id: 'also', pos: { x: 2, y: 2, z: 5 }, look: { x: 0, y: 1, z: 0 }, fov: 50 },
				]
			}
		}
		class PreferOk extends ShotRule {
			reject(shot: { id: string }) {
				return shot.id === 'bad'
			}
			score(shot: { id: string }) {
				return shot.id === 'ok' ? 0 : 1
			}
		}
		yard()
		const pick = new ShotPicker(new Two(), [new PreferOk(), new InSpace()]).pick({
			hero: { x: 0, y: 1.55, z: 2 },
			foe: HEAD,
		})
		expect(pick.id).toBe('ok')
		expect(pick.fallback).toBeFalsy()
	})
})

describe('卸貨場難站位', () => {
	it('四個難站位、四位英雄的防守鏡頭都看得到自己與赫蘭的頭', () => {
		yard()
		const picker = new ShotPicker(new GuardSource(), [
			new InSpace(),
			new InFrame(),
			new ClearSight(),
		])
		for (const home of HARD)
			for (let kind = 0; kind < 4; kind++) {
				const frame = new GiantFrame(home, FOE, 3.6, sight)
				const shot = picker.pick({
					use: 'guard',
					kind,
					home,
					frame,
					aspect: ASPECT,
					hero: { x: home.x, y: home.y + 1.55, z: home.z },
					foe: HEAD,
				})
				expect(shot.fallback, `${home.x},${home.z} kind ${kind}`).toBeFalsy()
				expect(seen(shot, { x: home.x, y: home.y + 1.55, z: home.z })).toBe(true)
				expect(seen(shot, HEAD), `${home.x},${home.z} kind ${kind} head`).toBe(true)
				expect(yard().free(shot.pos, 0.4)).toBe(true)
			}
	})

	it('四個難站位、四位英雄的重擊命中都看得到人與接觸點', () => {
		yard()
		const picker = new ShotPicker(new SmashSource(), [
			new InSpace(),
			new InFrame(),
			new ClearSight(),
		])
		for (const home of HARD)
			for (let kind = 0; kind < 4; kind++) {
				const frame = new GiantFrame(home, FOE, 3.6, sight)
				const shot = picker.pick({
					use: 'smash',
					kind,
					home,
					frame,
					aspect: ASPECT,
					t: 700,
					impactT: 700,
					hero: { x: home.x, y: home.y + 1.55, z: home.z },
					foe: HEAD,
					contact: frame.spot({ x: 0, y: 1.55, z: -2.75 }),
				})
				expect(shot.fallback, `${home.x},${home.z} kind ${kind}`).toBeFalsy()
				expect(seen(shot, { x: home.x, y: home.y + 1.55, z: home.z })).toBe(true)
				expect(seen(shot, HEAD)).toBe(true)
			}
	})
})

describe('直橋不改現成分鏡', () => {
	it('沒開巨型轉鏡時，防守鏡頭仍是現在的 guardCam', () => {
		useSpace(new BridgeSpace({ zones: GATE.zones }))
		const home = { x: 0, y: 0, z: 2.4 }
		const now = BossCine.guardCam(home, ASPECT, 0, 0)
		const picker = new ShotPicker(new GuardSource(), [
			new InSpace(),
			new InFrame(),
			new ClearSight(),
		])
		const shot = picker.pick({
			use: 'guard',
			kind: 0,
			home,
			frame: null,
			aspect: ASPECT,
			hero: { x: home.x, y: 1.55, z: home.z },
			seeFoe: false,
		})
		expect(shot.pos.x).toBeCloseTo(now.pos.x)
		expect(shot.pos.y).toBeCloseTo(now.pos.y)
		expect(shot.pos.z).toBeCloseTo(now.pos.z)
		expect(shot.fov).toBe(now.fov)
	})
})
