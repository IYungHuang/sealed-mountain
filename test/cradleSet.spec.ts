// 孩子坑道的畫面：規則哪裡有光，光池就亮哪裡；布景、鏡頭、氣氛都登記過
import { beforeEach, describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { viewOf } from '../client/game/views.js'
import { matterOf } from '../client/gfx/matter/index.js'
import { CRADLE_SET, PIECES } from '../client/set/index.js'
import { CradleWorld } from '../client/world/cradle.js'
import { openWorld } from '../client/world/index.js'
import { levelOf, POOLS, resetPools, stepPools } from '../client/world/lamplight.js'
import { newBossRoom, roomLights } from '../src/rules/battle.js'

const settle = (lights: object[]) => {
	for (let i = 0; i < 90; i++) stepPools(lights as never, 1000 / 60, i / 60)
}

describe('孩子坑道的畫面', () => {
	beforeEach(resetPools)
	it('零件、材料、世界都登記過', () => {
		const view = viewOf('cradle')
		expect(view.set).toBe(CRADLE_SET)
		for (const { type } of CRADLE_SET.pieces) expect(PIECES).toHaveProperty(type)
		for (const id of Object.values(view.stone!)) expect(matterOf(id)).toBeTruthy()
		const w = openWorld('cradle', { scene: new THREE.Scene(), load: async () => null })
		expect(w).toBeInstanceOf(CradleWorld)
	})
	it('規則的燈與火都有一塊光池，位置與半徑相同；熄了就暗', () => {
		const room = newBossRoom('cradle')
		room.surfaces = [{ kind: 'fire', x: 2, z: 2, r: 1 } as never]
		const lights = roomLights(room)
		expect(lights).toHaveLength(3)
		settle(lights)
		for (const l of lights) {
			expect(levelOf(l)).toBeGreaterThan(0.8)
			const q = POOLS.find((o) => o.place.value.x === l.x && o.place.value.z === l.z)!
			expect(q.place.value.y).toBe(l.r)
		}
		settle(lights.slice(0, 1))
		expect(levelOf(lights[0])).toBeGreaterThan(0.8)
		for (const l of lights.slice(1)) expect(levelOf(l)).toBe(0)
	})
	it('光比位子多時不出錯', () => {
		settle(Array.from({ length: 12 }, (_, i) => ({ x: i, z: 0, r: 2 })))
		expect(POOLS.filter((q) => q.level.value > 0)).toHaveLength(POOLS.length)
	})
})
