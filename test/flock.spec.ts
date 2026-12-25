// 觀戰的鳥群：平常停著、受驚亂飛後各自回到不同的棲處、撲人時剛好在命中那一刻掠過
import { describe, expect, it } from 'vitest'
import { Airborne, Flock, Mobbing, Mood, Startled, Watching } from '../client/set/flock.js'

const perches = Array.from({ length: 30 }, (_, i) => ({
	x: -9 + (i % 10) * 2,
	y: 4 + (i % 3),
	z: -9,
}))
const sky = { x: 0, z: 0, r: 7, low: 5, high: 9, pen: 10 }
const flock = (more = {}) => new Flock({ perches, count: 24, sky, ...more })
const run = (f: Flock, seconds: number, each = () => {}) => {
	for (let t = 0; t < seconds; t += 1 / 60) {
		f.step(1 / 60)
		each()
	}
}

describe('鳥群', () => {
	it('Mood 與 Airborne 是抽象的', () => {
		expect(() => new (Mood as any)()).toThrow()
		expect(() => new (Airborne as any)()).toThrow()
	})
	it('一隻一個棲處，沒事就停著', () => {
		const f = flock()
		expect(new Set(f.birds.map((b) => b.perch)).size).toBe(24)
		run(f, 2)
		expect(f.birds.every((b) => b.mood instanceof Watching)).toBe(true)
	})
	it('重擊把全部嚇飛，不飛出井外，幾秒後都回到各自不同的棲處', () => {
		let flushed = 0
		const f = flock({ onFlush: ({ count }: { count: number }) => (flushed = count) })
		f.startle({ x: 0, z: 0 }, 1.4)
		expect(flushed).toBe(24)
		let high = 0
		run(f, 1.5, () => {
			for (const b of f.birds) {
				expect(Math.abs(b.at.x)).toBeLessThanOrEqual(10)
				expect(Math.abs(b.at.z)).toBeLessThanOrEqual(10)
				high = Math.max(high, b.wings)
			}
		})
		expect(high).toBe(1)
		expect(f.birds.some((b) => b.mood instanceof Startled)).toBe(true)
		run(f, 14)
		expect(f.birds.filter((b) => b.mood instanceof Watching).length).toBeGreaterThan(20)
		expect(new Set(f.birds.map((b) => b.perch)).size).toBe(24)
	})
	it('輕輕一下只嚇跑附近的，或沒人理', () => {
		expect(flock().startle({ x: 0, z: 0 }, 0.2)).toBe(0)
		const some = flock().startle({ x: -9, z: -9 }, 0.62)
		expect(some).toBeGreaterThan(0)
		expect(some).toBeLessThan(24)
	})
	it('撲人：命中那一刻就在人身邊，之後散開', () => {
		const f = flock()
		let el: number | null = 0
		const prey = { x: 1, z: 6 },
			hits = [900, 1250]
		f.mob({ el: () => el, hits, preys: [prey], each: 3 })
		const mob = f.birds.filter((b) => b.mood instanceof Mobbing)
		expect(mob).toHaveLength(6)
		const close = new Map<any, number>(mob.map((b) => [b, 99]))
		for (let i = 0; i < 100; i++) {
			el = (el ?? 0) + 1000 / 60
			f.step(1 / 60)
			for (const b of mob)
				close.set(b, Math.min(close.get(b)!, Math.hypot(b.at.x - prey.x, b.at.z - prey.z)))
		}
		for (const d of close.values()) expect(d).toBeLessThan(0.6)
		expect(mob.some((b) => b.mood instanceof Mobbing)).toBe(false)
	})
	it('打兩個人就分頭撲', () => {
		const f = flock()
		f.mob({
			el: () => 0,
			hits: [900],
			preys: [
				{ x: -3, z: 6 },
				{ x: 3, z: 6 },
			],
			each: 4,
		})
		const on = f.birds.map((b) => b.mood).filter((m) => m instanceof Mobbing)
		expect(on.map((m) => (m as InstanceType<typeof Mobbing>).prey.x).sort()).toEqual([-3, -3, 3, 3])
	})
	it('那一招中途收掉：不會停在半空', () => {
		const f = flock()
		f.mob({ el: () => null, hits: [900], preys: [{ x: 0, z: 0 }] })
		f.step(1 / 60)
		expect(f.birds.some((b) => b.mood instanceof Mobbing)).toBe(false)
	})
	it('棲處沒了就搬家', () => {
		const f = flock()
		f.evict((p: { x: number }) => p.x < -4)
		expect(f.birds.every((b) => b.perch.x >= -4 || f.perches.length < 24)).toBe(true)
		run(f, 1)
		expect(f.birds.some((b) => !(b.mood instanceof Watching))).toBe(true)
	})
})
