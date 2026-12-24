// 第 5 層山門：布景跟著規則換、鐵鉤的數目、道具在畫面與伺服器兩頭都接得上
import { existsSync, readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { parseBeat } from '../server/rooms.js'
import { ITEMS } from '../src/rules/items.js'
import { groundOf, layoutOf } from '../src/rules/layout.js'
import { HALL } from '../src/rules/arenas/hall.js'
import { ITEM_LOOKS } from '../client/game/itemLooks.js'
import { FallenAisle, HallFloor } from '../client/set/hall.js'
import { Relief } from '../client/game/relief.js'
import { HOOKS, HallWorld } from '../client/world/hall.js'
import { LIT, GATE_LIGHT, DaylightRig, useLight } from '../client/gfx/matter/index.js'

const layout = (id: string) => ({ ...HALL, ...groundOf(layoutOf(HALL, id)!) })
const box = (name: string, x: number, z: number, high: number) => {
	const m = new THREE.Mesh(new THREE.BoxGeometry(3, high, 3))
	m.name = name
	m.position.set(x, high / 2, z)
	return m
}

describe('山門大廳', () => {
	it('牆上的鐵鉤一支不多一支不少', () => {
		const hook = { scene: new THREE.Group().add(new THREE.Mesh(new THREE.BoxGeometry())) }
		const rack = HallWorld.prototype.rack
		const half = Math.ceil(HOOKS / 2)
		const mesh = [half, HOOKS - half].map((n, i) =>
			rack(hook, new THREE.MeshBasicMaterial(), n, i ? 1 : -1),
		)
		expect(HOOKS).toBe(4112)
		expect(mesh[0].count + mesh[1].count).toBe(4112)
	})
	it('東側柱廊：完好時沒有石堆，塌了才出現並記進高度；重打一場就收走', async () => {
		const scene = new THREE.Group().add(box('postL', -6, 6, 1), box('fallen', 6, 0, 2))
		const relief = new Relief(-11, 11, -7, 15)
		const kit = {
			THREE,
			stageRig: new THREE.Group(),
			stone: new THREE.MeshBasicMaterial(),
			relief,
			fetch: async () => ({ scene }),
			def: layout('whole'),
		}
		await new HallFloor().build(kit)
		const piece = new FallenAisle()
		await piece.build(kit)
		expect(piece.heap.visible).toBe(false)
		const flat = relief.at(6, 0)
		kit.def = layout('fallen')
		piece.on({ type: 'reshape', kit })
		expect(piece.heap.visible).toBe(true)
		expect(relief.at(6, 0)).toBeGreaterThan(flat + 1)
		for (let i = 0; i < 60; i++) piece.step(16)
		expect(piece.heap.position.y).toBeCloseTo(piece.home)
		kit.def = layout('whole')
		piece.on({ type: 'reshape', kit })
		expect(piece.heap.visible).toBe(false)
		expect(relief.at(6, 0)).toBe(flat)
	})
	it('換場地只換光的數值，換回來就跟原本一樣', () => {
		const day = new DaylightRig()
		useLight(day)
		expect(LIT.fireRim.value.toArray()).toEqual(day.fireRim)
		useLight(GATE_LIGHT)
		expect(LIT.fireRim.value.toArray()).toEqual(GATE_LIGHT.fireRim)
	})
})
describe('道具接到畫面', () => {
	it('每一種都有效果、圖示與按鈕顏色', () => {
		const css = readFileSync('client/style.css', 'utf8')
		for (const id in ITEMS) {
			expect(ITEM_LOOKS[id as keyof typeof ITEMS], id).toBeTruthy()
			expect(existsSync(`assets/ui/item_${id}.png`), id).toBe(true)
			expect(css).toContain(`.boss-element.${id} `)
		}
	})
	it('伺服器收得到用了哪一種、給誰', () => {
		expect(parseBeat({ kind: 'item', item: 'salve', target: 'u2', junk: 1 })).toMatchObject({
			kind: 'item',
			item: 'salve',
			target: 'u2',
		})
	})
})
