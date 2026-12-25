import { describe, expect, it } from 'vitest'
import { FollowCam } from '../client/walk/followCam.js'
import { Moment, MomentPlayer } from '../client/walk/moments.js'
import { Heel, Pilot, Wire } from '../client/walk/pilots.js'
// @ts-expect-error three 沒有附型別
import * as THREE from 'three/webgpu'
import { PASSAGE } from '../src/rules/walk/areas/passage.js'

const walkerAt = (x: number, z: number, turn = Math.PI) => ({
	at: { x, z },
	turn,
	speed: 0,
	area: PASSAGE,
	trail: [{ x, z }],
	y: PASSAGE.height({ x, z }),
	group: { position: { x, y: PASSAGE.height({ x, z }), z } },
})

describe('跟在背後的鏡頭', () => {
	const make = (lid = 2.75) =>
		new FollowCam(
			new THREE.PerspectiveCamera(),
			PASSAGE,
			(p: { x: number; z: number }) => PASSAGE.height(p) + lid,
		)
	const settle = (cam: any, w: any) => {
		for (let i = 0; i < 90; i++) cam.step(1 / 60, w, { party: true, moving: false, reduced: false })
		return cam.camera.position
	}
	it('借出去之後停在指定的位置，還回來又跟在背後', () => {
		const w = walkerAt(0, 0),
			cam = make()
		cam.snap(w)
		const home = settle(cam, w).clone()
		cam.lend({ eye: [1, 2, 3], look: [0, 1, 0], fov: 50 })
		expect(settle(cam, w).distanceTo(new THREE.Vector3(1, 2, 3))).toBeLessThan(0.01)
		cam.lend(null)
		expect(settle(cam, w).distanceTo(home)).toBeLessThan(0.01)
	})
	it('背貼著牆時拉近，不會穿到牆後面', () => {
		const w = walkerAt(0, 2.3),
			cam = make()
		cam.snap(w)
		const p = settle(cam, w)
		expect(PASSAGE.open(p, 0)).toBe(true)
	})
	it('往下看也不會鑽到頂板上面', () => {
		const w = walkerAt(0, -14),
			cam = make()
		cam.snap(w)
		cam.turn(0, 9)
		const p = settle(cam, w)
		expect(p.y).toBeLessThan(PASSAGE.height(p) + 2.75)
	})
})

describe('誰決定往哪走', () => {
	it('抽象的不能直接用', () => {
		expect(() => new Pilot().lead(walkerAt(0, 0), 0.1)).toThrow()
	})
	it('連線來的位置會被追上', () => {
		const wire = new Wire(),
			w = walkerAt(0, -9)
		wire.hear([1, -10, 0])
		for (let i = 0; i < 120; i++) w.at = wire.lead(w, 1 / 60).to
		expect(Math.hypot(w.at.x - 1, w.at.z + 10)).toBeLessThan(0.05)
	})
	it('同伴踩著帶頭的人走過的路跟上，轉角不會穿牆', () => {
		const lead = walkerAt(0, -20),
			mate = walkerAt(0, -18.5),
			heel = new Heel({ leader: () => lead, rank: 1 })
		const path = [
			[0, -26.7],
			[-8, -26.7],
			[-12, -25],
		]
		for (const [x, z] of path) {
			for (let i = 0; i < 400; i++) {
				const dx = x - lead.at.x,
					dz = z - lead.at.z,
					far = Math.hypot(dx, dz)
				if (far < 0.05) break
				const k = Math.min(1, 4.3 / 60 / far)
				lead.at = { x: lead.at.x + dx * k, z: lead.at.z + dz * k }
				lead.trail.push({ ...lead.at })
				mate.at = heel.lead(mate, 1 / 60).to
				expect(PASSAGE.stands(mate.at), JSON.stringify(mate.at)).toBe(true)
			}
		}
		for (let i = 0; i < 240; i++) mate.at = heel.lead(mate, 1 / 60).to
		const gap = Math.hypot(mate.at.x - lead.at.x, mate.at.z - lead.at.z)
		expect(gap).toBeGreaterThan(0.6)
		expect(gap).toBeLessThan(4)
	})
})

describe('劇情', () => {
	class Beat extends Moment {
		long = 1
		log: string[] = []
		settle() {
			this.log.push('settle')
		}
		start() {
			this.log.push('start')
		}
	}
	it('一段一段排隊演，每段只演一次；重新進場直接是演完的樣子', () => {
		const a = new Beat(),
			b = new Beat(),
			c = new Beat(),
			player = new MomentPlayer({ a, b, c }, { cam: { lend: () => {} } })
		player.sync(['c'], true)
		player.sync(['c', 'a', 'b'])
		player.sync(['c', 'a', 'b'])
		player.step(0.5)
		expect([a.log, b.log, c.log]).toEqual([['start'], [], ['settle']])
		for (let i = 0; i < 6; i++) player.step(0.5)
		expect(b.log).toEqual(['start'])
		expect(player.busy).toBe(false)
	})
})
