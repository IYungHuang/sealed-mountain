// 巨型敵人的座標跟著「英雄 → 目標」轉。焦段與距離不變。直橋仍用 STRAIGHT。
import { afterEach, describe, expect, it } from 'vitest'
import { BossCine } from '../client/game/core.js'
import { Duel, GiantFrame, STRAIGHT } from '../client/game/duel.js'
import { BridgeSpace, useSpace, YardSpace } from '../client/game/camera/space.js'
import { GATE } from '../src/rules/arenas/gate.js'
import { YARD } from '../src/rules/arenas/yard.js'

const sight = {
	crowd: () => 0,
	clear: (p: { y: number }) => p.y,
}
const FOE = { x: 0, z: -5.6 }
const HEAD = BossCine.HEAD
const ASPECT = 16 / 9

afterEach(() => useSpace(new BridgeSpace({ zones: GATE.zones })))

const yard = () => useSpace(new YardSpace({ zones: YARD.zones }))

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

describe('GiantFrame', () => {
	it('是 Duel 的一種：跟著目標轉，但不縮小、不改焦段', () => {
		yard()
		const home = { x: 6, y: 0, z: -2 }
		const frame = new GiantFrame(home, FOE, 3.6, sight)
		expect(frame).toBeInstanceOf(Duel)
		expect(frame.duel).toBe(true)
		expect(frame.scale).toBe(1)
		expect(frame.lens).toBeNull()
		expect(frame.leap(2.4)).toBe(2.4)
		expect(frame.push).toBe(1)
		const here = frame.into({ ...home, y: 0 })
		expect(here.x).toBeCloseTo(0)
		const back = frame.into(frame.out({ x: 1.3, y: 2, z: -0.4 }))
		expect(back.x).toBeCloseTo(1.3)
		expect(back.y).toBeCloseTo(2)
		expect(back.z).toBeCloseTo(-0.4)
	})

	it('鏡頭轉過去之後，距離與視野跟轉之前同一組數字', () => {
		yard()
		const home = { x: 6, y: 0, z: -2 }
		const frame = new GiantFrame(home, FOE, 3.6, sight)
		const raw = BossCine.guardCam(frame.into({ ...home, y: 0 }), ASPECT, 0, 0, frame.lens)
		const cam = frame.camera(raw)
		expect(cam.fov).toBe(raw.fov)
		const before = Math.hypot(
			raw.pos.x - raw.look!.x,
			raw.pos.y - raw.look!.y,
			raw.pos.z - raw.look!.z,
		)
		const after = Math.hypot(
			cam.pos.x - cam.look!.x,
			cam.pos.y - cam.look!.y,
			cam.pos.z - cam.look!.z,
		)
		expect(after).toBeCloseTo(before)
	})

	it('直橋預設不轉巨型鏡頭', () => {
		expect(spaceAim()).toBe(false)
		expect(STRAIGHT.yaw).toBe(0)
	})
})

function spaceAim() {
	return !!(useSpace(new BridgeSpace({ zones: GATE.zones })) as { aimGiant?: boolean }).aimGiant
}

describe('難站位的防守鏡頭', () => {
	const homes = [
		{ x: 6, y: 0, z: -2 },
		{ x: -6, y: 0, z: -2 },
		{ x: -6.7, y: 1.5, z: 4 },
		{ x: 6.7, y: 0.45, z: 6 },
	]

	it('STRAIGHT 在側翼拍不到赫蘭的頭', () => {
		yard()
		const home = homes[0]
		const cam = STRAIGHT.camera(BossCine.guardCam(home, ASPECT, 0, 0, STRAIGHT.lens))
		expect(seen(cam, HEAD)).toBe(false)
	})

	it('GiantFrame 讓四個難站位、四位英雄都看得到赫蘭的頭', () => {
		yard()
		for (const home of homes)
			for (let kind = 0; kind < 4; kind++) {
				const frame = new GiantFrame(home, FOE, 3.6, sight)
				const cam = frame.camera(BossCine.guardCam(frame.into(home), ASPECT, kind, 0, frame.lens))
				expect(seen(cam, HEAD), `${home.x},${home.z} kind ${kind}`).toBe(true)
			}
	})
})
