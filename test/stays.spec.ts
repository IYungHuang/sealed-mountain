// 給在人身上的守護樣子與地裂：狀態說有才有，走開就倒，確認之前不長
import { describe, expect, it } from 'vitest'
import { ARMS, scarArm, scarAt, SCARS } from '../client/gfx/ground.js'
import { Scars } from '../client/game/scars.js'
import { PlainStay, ShoreStay, Stay, Stays, STAYS } from '../client/game/stays.js'

const post = (x = 0, z = 0) => ({ x, y: 0.35, z, yaw: Math.PI, shown: true, far: 0 })
function yard() {
	const put = new Map<number, unknown>(),
		env = { shores: { put: (i: number, m: unknown) => put.set(i, m) }, chips() {}, dust() {} }
	const stays = new Stays(env, 'guarded', STAYS)
	const by = { kind: 0, at: { x: 0, z: 0 }, waiting: false }
	const run = (ms: number, people: any[]) => {
		for (let t = 0; t < ms; t += 20) stays.step(0.02, people)
	}
	return { put, stays, by, run, up: (seat: number) => !!put.get(seat * 2) }
}

describe('守護待在身上的樣子', () => {
	it('抽象類別不能直接用', () => {
		expect(() => new (Stay as any)({}, 0)).toThrow()
	})
	it('有狀態的人腳後有石楔，沒有的沒有；狀態結束就收掉', () => {
		const y = yard()
		y.run(300, [
			{ post: post(), by: y.by },
			{ post: post(6), by: null },
		])
		expect(y.up(0)).toBe(true)
		expect(y.up(1)).toBe(false)
		y.run(1200, [
			{ post: post(), by: null },
			{ post: post(6), by: null },
		])
		expect(y.up(0)).toBe(false)
		expect(y.stays.held.size).toBe(0)
	})
	it('那一招還沒確認之前不長；確認後離得遠的人晚一點才長', () => {
		const y = yard()
		const people = (waiting: boolean) =>
			[0, 3.6].map((x) => ({ post: post(x), by: { ...y.by, waiting } }))
		y.run(400, people(true))
		expect(y.stays.held.size).toBe(0)
		y.run(60, people(false))
		expect([...y.stays.held.keys()]).toEqual([0])
		y.run(200, people(false))
		expect(y.stays.held.size).toBe(2)
	})
	it('走開就倒、停下來在新的地方再頂起來，走動時仍壓低重心', () => {
		const y = yard()
		y.run(400, [{ post: post(), by: y.by }])
		const stay = y.stays.held.get(0).stay
		expect(stay).toBeInstanceOf(ShoreStay)
		for (let i = 1; i <= 30; i++) y.run(20, [{ post: post(i * 0.08), by: y.by }])
		expect(stay.standing).toBe(false)
		expect(y.stays.bearing(0)).toBeGreaterThan(0.3)
		y.run(700, [{ post: post(2.4), by: y.by }])
		expect(stay.standing).toBe(true)
		expect(stay.at.x).toBeCloseTo(2.4)
	})
	it('沒登記樣子的英雄用素的，不佔石楔', () => {
		const y = yard()
		y.run(100, [{ post: post(), by: { ...y.by, kind: 2 } }])
		expect(y.stays.held.get(0).stay).toBeInstanceOf(PlainStay)
		expect(y.up(0)).toBe(false)
	})
	it('看不到的人不畫石楔', () => {
		const y = yard()
		y.run(300, [{ post: { ...post(), shown: false }, by: y.by }])
		expect(y.up(0)).toBe(false)
	})
	it('換場立刻清乾淨', () => {
		const y = yard()
		y.run(300, [{ post: post(), by: y.by }])
		y.stays.drop()
		expect(y.up(0)).toBe(false)
	})
})

describe('地裂', () => {
	const at = { x: 1, y: 0.35, z: 2 }
	it('確認之前只裂受力點，確認後才往外跑，跑到就停', () => {
		const s = new Scars()
		const scar = s.strike({ at })
		for (let i = 0; i < 20; i++) s.step(20)
		const near = Scars.reach(scar)
		expect(near).toBeLessThan(0.5)
		expect(scarArm[0].z).toBe(0)
		s.split(scar, [{ x: 4.6, z: 2 }], 18)
		s.step(100)
		expect(scarAt[0].w).toBeCloseTo(near + 1.8)
		expect(scarArm[0].z).toBeGreaterThan(0)
		for (let i = 0; i < 20; i++) s.step(20)
		expect(scarAt[0].w).toBeCloseTo(near + 3.6)
		s.drop()
		expect(scarAt[0].w).toBe(-1)
	})
	it('放滿了從最舊的淡掉，永遠有空位；方向再多也不超過上限', () => {
		const s = new Scars()
		const all = Array.from({ length: SCARS * 2 }, () => {
			const scar = s.strike({ at })
			s.split(
				scar,
				Array.from({ length: ARMS + 3 }, (_, k) => ({ x: k, z: 0 })),
			)
			for (let i = 0; i < 80; i++) s.step(20)
			return scar
		})
		expect(s.list.filter(Boolean).length).toBeLessThan(SCARS)
		expect(s.list).toContain(all.at(-1))
		expect(all.at(-1)!.ends.length).toBe(ARMS)
		s.drop()
	})
	it('裂縫頭一路揚灰，只落在縫上', () => {
		const dust: { x: number; z: number }[] = []
		const s = new Scars({ onRun: (p: any) => dust.push(p) })
		const scar = s.strike({ at })
		s.split(scar, [{ x: 5, z: 2 }])
		for (let i = 0; i < 40; i++) s.step(20)
		expect(dust.length).toBeGreaterThan(3)
		expect(dust.every((d) => Math.abs(d.z - 2) < 1e-6 && d.x <= 5)).toBe(true)
		s.drop()
	})
})
