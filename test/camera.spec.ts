import { describe, expect, it } from 'vitest'
import { CutIn } from '../client/game/camera/cutIn.js'
import { CameraDirector } from '../client/game/camera/director.js'
import { CameraLayer } from '../client/game/camera/layer.js'
import { FieldLayer, LeadLayer, ObserveLayer } from '../client/game/camera/layers.js'
import { Orbit } from '../client/game/camera/orbit.js'
import { ShaftSpace, YardSpace } from '../client/game/camera/space.js'

const DT = 1 / 60
const orbit = () => new Orbit({ yaw: 0, sweep: 0.5, zoom: [0.5, 1], tilt: [0, 0.3] })
const settle = (o: Orbit) => {
	for (let i = 0; i < 120; i++) o.step(DT, false)
}
const frame = {
	field: true,
	fighting: true,
	sway: 1,
	reduced: false,
	rdt: DT,
	hero: { x: 3, z: 6 },
}

describe('玩家轉視角', () => {
	it('轉到底會變重，放手彈回範圍內', () => {
		const o = orbit()
		o.turn(3, 0)
		settle(o)
		expect(o.now.yaw).toBeGreaterThan(0.5)
		expect(o.now.yaw).toBeLessThan(0.5 + Orbit.GIVE + 1e-6)
		o.release()
		settle(o)
		expect(o.now.yaw).toBeCloseTo(0.5)
	})
	it('平移照畫面的方向走，而且不會走丟', () => {
		const o = orbit()
		o.turn(0.5, 0)
		settle(o)
		o.push = { x: 0, z: -1 }
		o.step(DT, false)
		// 往畫面上方：轉了角度就跟著偏
		expect(o.want.x).toBeLessThan(0)
		expect(o.want.z).toBeLessThan(0)
		for (let i = 0; i < 600; i++) o.step(DT, false)
		expect(Math.hypot(o.now.x, o.now.z)).toBeLessThanOrEqual(Orbit.REACH + 1e-6)
	})
	it('平移到看不見自己時，慢慢收回平移，不轉向也不縮放', () => {
		const o = orbit()
		o.turn(0.3, 0)
		o.zoom(0.8)
		o.want.x = 6
		settle(o)
		for (let i = 0; i < 120; i++) o.regain(DT)
		expect(o.want.x).toBeLessThan(0.1)
		expect(o.want).toMatchObject({ yaw: 0.3, zoom: 0.8 })
	})
	it('拉到最近時以自己的角色為中心，一鍵全部還原', () => {
		const o = orbit()
		o.zoom(0.1)
		settle(o)
		expect(o.now.zoom).toBeCloseTo(0.5)
		expect(o.pivot({ x: 0, y: 0, z: 0 }, { x: 3, z: 6 })).toMatchObject({ x: 3, z: 6 })
		o.turn(0.3, 0.2)
		o.reset()
		settle(o)
		expect(o.now).toEqual({ yaw: 0, tilt: 0, zoom: 1, x: 0, z: 0 })
	})
})

describe('鏡頭分層', () => {
	it('俯視與觀戰共用水平角', () => {
		const o = orbit()
		o.turn(0.4, 0)
		settle(o)
		for (const layer of [new FieldLayer(o), new ObserveLayer(o)]) {
			const { pos, look } = layer.shot(frame)
			expect(Math.atan2(pos.x - look.x, pos.z - look.z)).toBeCloseTo(0.4)
		}
	})
	it('觀戰與俯視之間 0.45 秒走完', () => {
		const field = new FieldLayer(orbit())
		const run = (frames: number) => {
			for (let i = 0; i < frames; i++) field.step(frame)
		}
		run(24)
		expect(field.settled).toBe(false)
		run(4)
		expect(field.w).toBe(1)
	})
	it('上面的層蓋過下面的；沒實作的層會直接報錯', () => {
		class Still extends CameraLayer {
			constructor(id: string, w: number) {
				super(id)
				this.w = w
			}
			step() {}
			shot() {
				return this.place({ x: this.w, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, 50)
			}
		}
		const d = new CameraDirector([new Still('a', 1), new Still('b', 0.8), new Still('c', 0)])
		expect(d.step({}).pos.x).toBeCloseTo(0.84)
		expect(d.lead).toBe('b')
		expect(() => new CameraLayer('x').step({})).toThrow()
	})
	it('引導只推近，不轉向', () => {
		const layer = new LeadLayer()
		layer.step({ lead: 1, reduced: false })
		const view = { pos: { x: 0, y: 10, z: 10 }, look: { x: 0, y: 0, z: 0 }, fov: 52, roll: 0 }
		const to = layer.shot({ leadTo: { x: 0, y: 2, z: -5 } }, view)
		expect(layer.w).toBeCloseTo(0.08)
		for (const k of ['x', 'y', 'z'] as const)
			expect(to.look[k] - to.pos[k]).toBeCloseTo(view.look[k] - view.pos[k])
	})
})

describe('切進格擋', () => {
	it('從全景：先引導 180 毫秒再切，切完 110 毫秒才揮', () => {
		const c = new CutIn()
		c.begin(1, 1000, true)
		expect([c.cut(1179), c.cut(1180), c.done(1289), c.done(1290)]).toEqual([
			false,
			true,
			false,
			true,
		])
		expect(c.lead(1090)).toBeCloseTo(0.5)
		expect(c.lead(1200)).toBe(0)
	})
	it('從特寫：直接切', () => {
		const c = new CutIn()
		c.begin(1, 1000, false)
		expect([c.cut(1000), c.lead(1000), c.done(1110)]).toEqual([true, 0, true])
		c.clear()
		expect([c.on, c.key, c.cut(9999), c.done(9999)]).toEqual([false, null, false, false])
	})
	it('場地自己說能平移到哪裡；左右不穿過井壁', () => {
		const o = new Orbit({
			yaw: 0,
			sweep: 0.5,
			zoom: [0.5, 1],
			tilt: [0, 0.3],
			pan: { x: [-2, 2], z: [-4, 1] },
		})
		o.push = { x: 1, z: 1 }
		for (let i = 0; i < 200; i++) o.step(1 / 60, false)
		expect(o.want.x).toBe(2)
		expect(o.want.z).toBe(1)
		const well = new ShaftSpace()
		expect(well.keep({ x: 15, y: 9, z: 14 })).toEqual({ x: 8.6, y: 9, z: 14 })
		expect(new YardSpace().keep({ x: 15, y: 9, z: 14 }).x).toBe(15)
	})
})
