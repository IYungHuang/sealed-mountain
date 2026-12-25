// 梯子：朝向由平台決定，手腳都落在梯子上，上下是同一套倒著走
import { describe, expect, it } from 'vitest'
import { ENCOUNTERS } from '../src/rules/battle.js'
import { Ladder, laddersOf, RAIL } from '../client/game/ladder.js'
import { Route } from '../client/game/route.js'
import { ClimbLayer } from '../client/game/camera/layers.js'

const DECK = { x0: -2, x1: 2, z0: -2, z1: 2 }
const SIDES = [
	['東', { x: 2, z: 0 }, { x: 1, z: 0 }],
	['西', { x: -2, z: 0 }, { x: -1, z: 0 }],
	['南', { x: 0, z: 2 }, { x: 0, z: 1 }],
	['北', { x: 0, z: -2 }, { x: 0, z: -1 }],
] as const
const inside = (p: { x: number; z: number }) => Math.abs(p.x) < 2 && Math.abs(p.z) < 2
const steps = Array.from({ length: 201 }, (_, i) => i / 200)
const gap = (a: any, b: any) => Math.hypot(a.x - b.x, a.y - b.y, a.z - b.z)

describe('梯子', () => {
	it.each(SIDES)('靠在%s邊：從外面面向平台爬，爬完站在台面上', (_, at, out) => {
		const l = new Ladder(DECK, at, 1.5)
		expect(l.out.x).toBeCloseTo(out.x)
		expect(l.out.z).toBeCloseTo(out.z)
		expect(Math.sin(l.yaw)).toBeCloseTo(-out.x)
		expect(Math.cos(l.yaw)).toBeCloseTo(-out.z)
		expect(inside(l.foot)).toBe(false)
		expect(inside(l.ledge)).toBe(true)
		expect(l.body(0)).toMatchObject({ ...l.foot, y: 0 })
		expect(gap(l.body(1), { ...l.ledge, y: 1.5 })).toBeLessThan(1e-6)
	})
	it('身體、手與腳都連續地動，手腳碰得到身體', () => {
		const l = new Ladder(DECK, SIDES[2][1], 1.5)
		for (let i = 1; i < steps.length; i++) {
			const [a, b] = [steps[i - 1], steps[i]]
			expect(gap(l.body(a), l.body(b)), `身體 ${b}`).toBeLessThan(0.08)
			for (const side of [1, -1]) {
				expect(gap(l.ankle(a, side), l.ankle(b, side)), `腳 ${side} ${b}`).toBeLessThan(0.12)
				if (l.hold(b) > 0.01)
					expect(gap(l.grip(a, side), l.grip(b, side)), `手 ${side} ${b}`).toBeLessThan(0.12)
				// 腿長約 0.9，髖約高 1
				const { x, y, z } = l.body(b)
				if (l.share(b) > 0.99)
					expect(gap(l.ankle(b, side), { x, y: y + 0.95, z }), `腿 ${side} ${b}`).toBeLessThan(1.1)
			}
		}
	})
	it('最上面的橫檔跟台面一樣高，立柱高過台面', () => {
		const l = new Ladder(DECK, SIDES[0][1], 1.5)
		expect(l.rung(RAIL.rungs - 1)).toBeCloseTo(1.5)
		expect(l.top).toBeGreaterThan(1.75)
	})
	it('每個場地的每一把梯子，走得上去也下得來，鏡頭看得到人', () => {
		for (const def of Object.values(ENCOUNTERS)) {
			const lift = (x: number, z: number) =>
				def.zones.find((q) => x >= q.at.x0 && x <= q.at.x1 && z >= q.at.z0 && z <= q.at.z1)?.y ?? 0
			const ladders = laddersOf(def.floor, lift)
			for (const l of ladders) {
				const home = { ...l.off(2), y: 0 }
				const route = new Route({ speed: 5.5, lift, ladders, climbMs: 2000 })
				const go = (path: any[], y: number) => {
					route.add(home, path)
					let climbed = 0
					for (let i = 0; i < 400 && !route.done; i++) if (route.step(33, home)?.ladder) climbed++
					expect(climbed, def.id).toBeGreaterThan(40)
					expect(home.y, def.id).toBeCloseTo(y)
				}
				go([l, l.off(-0.9)], l.y)
				go([l, l.off(1.5)], 0)
				const cam = new ClimbLayer(def.floor)
				cam.step({ ladder: l, rdt: 1 })
				expect(cam.at.look.y).toBeGreaterThan(l.y)
				expect(Math.hypot(cam.at.pos.x - l.x, cam.at.pos.z - l.z)).toBeLessThan(6)
			}
		}
	})
})
