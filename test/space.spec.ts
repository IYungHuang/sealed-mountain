// 鏡頭空間由場地提供。直橋用 BridgeSpace 包住現有數字，換一份空間鏡頭才會跟著變
import { afterEach, describe, expect, it } from 'vitest'
import { BossCine } from '../client/game/core.js'
import { Duel } from '../client/game/duel.js'
import { BridgeSpace, CameraSpace, space, useSpace } from '../client/game/camera/space.js'
import { GATE } from '../src/rules/arenas/gate.js'

afterEach(() => useSpace(new BridgeSpace({ zones: GATE.zones })))

describe('CameraSpace', () => {
	it('是抽象類別，沒實作的方法直接報錯', () => {
		const empty = new CameraSpace()
		expect(() => empty.crowd({ x: 0, z: 0 })).toThrow()
		expect(() => empty.free({ x: 0, y: 1, z: 0 })).toThrow()
	})
})

describe('BridgeSpace 包住直橋現有數字', () => {
	const bridge = () => new BridgeSpace({ zones: GATE.zones })

	it('高度圖範圍、旋轉與現在的場地相同', () => {
		const s = bridge()
		expect(s.bounds).toEqual({ box: { x0: -7, x1: 7, z0: -5, z1: 11 }, ceiling: 16 })
		expect(s.orbit).toEqual({
			yaw: 0,
			sweep: Math.PI / 6,
			zoom: [0.55, 1],
			tilt: [-0.03, 0.32],
		})
		expect(s.shadow).toEqual({ left: -13, right: 13, top: 13, bottom: -13, near: 2, far: 52 })
	})

	it('橋心不擠，出了岩壁與門前才擠', () => {
		const s = bridge()
		expect(s.crowd({ x: 0, z: 2 })).toBe(0)
		expect(s.crowd({ x: 5, z: 2 })).toBeCloseTo(1.5)
		expect(s.crowd({ x: 0, z: -4 })).toBeCloseTo(0.6)
	})

	it('高台與斷牆讓鏡頭更擠', () => {
		const s = bridge()
		expect(s.crowd({ x: -4.65, z: 7 })).toBeGreaterThan(0)
		expect(s.crowd({ x: 4.6, z: 7 })).toBeGreaterThan(0)
	})

	it('站在橋上鏡頭 x 上限 4.55，站在岩肩跟著往外', () => {
		const s = bridge()
		expect(s.edge({ x: 0, z: 2 })).toBe(4.55)
		expect(s.edge({ x: 4.6, z: -1.8 })).toBeCloseTo(7)
		expect(s.duelEdge).toBe(4.4)
		expect(s.guardWall({ x: 0, z: 2 })).toBe(3.75)
		expect(s.guardWall({ x: 4.6, z: -1.8 })).toBeCloseTo(5.8)
		expect(s.menuCap({ x: 0, z: 2 })).toBe(4.9)
		expect(s.menuCap({ x: 4.6, z: 7 })).toBeCloseTo(6.3)
	})

	it('界外放不下鏡頭；高度圖沒蓋東西時地面是 0', () => {
		const s = bridge()
		expect(s.free({ x: 0, y: 2, z: 2 })).toBe(true)
		expect(s.free({ x: 8, y: 2, z: 2 })).toBe(false)
		expect(s.floorAt(0, 2, 10)).toBe(0)
	})
})

describe('鏡頭讀場地空間，不寫死直橋', () => {
	it('預設就是直橋；換一份更寬的空間，防守鏡頭可以超出 4.55', () => {
		expect(space()).toBeInstanceOf(BridgeSpace)
		const home = { x: 0, y: 0, z: 2.4 }
		const tight = BossCine.guardCam(home, 1.78, 0, 0)
		expect(Math.abs(tight.pos.x)).toBeLessThanOrEqual(3.75)

		class Wide extends BridgeSpace {
			edge() {
				return 20
			}
			guardWall() {
				return 20
			}
		}
		useSpace(new Wide({ zones: GATE.zones }))
		const loose = BossCine.guardCam(home, 1.78, 0, 0)
		expect(Math.abs(loose.pos.x)).toBeGreaterThan(3.75)
	})

	it('人形敵人的對戰座標也問場地，不自己夾 4.4', () => {
		const home = { x: 0, z: 4 },
			foe = { x: 0, z: 0 },
			sight = { crowd: () => 0, clear: (p: { y: number }) => p.y }
		const duel = new Duel(home, foe, 1.55, sight)
		expect(duel.inside({ x: 9, y: 1, z: 0 }).x).toBe(4.4)

		class Wide extends BridgeSpace {
			constructor(o: ConstructorParameters<typeof BridgeSpace>[0]) {
				super(o)
				this.duelEdge = 20
			}
		}
		useSpace(new Wide({ zones: GATE.zones }))
		expect(new Duel(home, foe, 1.55, sight).inside({ x: 9, y: 1, z: 0 }).x).toBe(9)
	})
})
