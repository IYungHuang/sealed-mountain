// 頭頂上的東西：完好與垮掉兩套跟著地形換，淡出與投影交給鏡頭與世界
import { describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { groundOf, layoutOf } from '../src/rules/layout.js'
import { HALL } from '../src/rules/arenas/hall.js'
import { HallRoof } from '../client/set/hall.js'
import { VIGIL_GOODS } from '../client/set/hallGoods.js'
import { Overhead } from '../client/set/overhead.js'

const layout = (id: string) => ({ ...HALL, ...groundOf(layoutOf(HALL, id)!) })
async function roof(id: string) {
	const scene = new THREE.Group()
	const piece = new HallRoof()
	for (const { name } of piece.parts) {
		const m = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial())
		m.name = name
		scene.add(m)
	}
	const kit = {
		stageRig: new THREE.Group(),
		masonry: new THREE.MeshBasicMaterial(),
		plank: new THREE.MeshBasicMaterial(),
		above: [] as any[],
		fetch: async () => ({ scene }),
		def: layout(id),
	}
	await piece.build(kit)
	const up = (name: string) =>
		(piece.pieces as any[]).find((p) => p.object.name === name).object.position.y > -1
	return { piece, kit, up }
}

describe('頭頂上的東西', () => {
	it('抽象的不能直接用', () => {
		expect(() => new Overhead()).toThrow()
	})
	it('全部登記給鏡頭淡出，而且不擋主光', async () => {
		const { piece, kit } = await roof('whole')
		expect(kit.above).toHaveLength(piece.parts.length)
		for (const { object, mats } of kit.above) {
			expect(object.castShadow).toBe(false)
			expect(mats.length).toBeGreaterThan(0)
		}
	})
	it('垮下去之前先晃一下，換成破的那一套；重打馬上復原', async () => {
		const { piece, kit, up } = await roof('whole')
		expect([up('vaultR'), up('vaultTorn'), up('vaultL')]).toEqual([true, false, true])
		kit.def = layout('fallen')
		piece.on({ type: 'reshape', kit })
		expect(up('vaultR')).toBe(true)
		piece.step(piece.wait + 1)
		expect([up('vaultR'), up('vaultTorn'), up('vaultL')]).toEqual([false, true, true])
		kit.def = layout('whole')
		piece.on({ type: 'reshape', kit })
		expect([up('vaultR'), up('vaultTorn')]).toEqual([true, false])
	})
	it('半路載入已經垮掉的場地，直接就是破的', async () => {
		const { up } = await roof('fallen')
		expect([up('arcR'), up('arcTorn')]).toEqual([false, true])
	})
	it('門底下的行李都在走不到的地方', () => {
		for (const [name, x, , z] of VIGIL_GOODS as any[])
			expect(
				HALL.floor.some((r) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1),
				`${name} ${x},${z}`,
			).toBe(false)
	})
})
