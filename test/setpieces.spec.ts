// 佈景物件：換得掉舊的、載不到就維持原樣；赫蘭的手與門閂不會插進橋面
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { lookOf } from '../client/game/bosses.js'
import { viewOf } from '../client/game/views.js'
import { place, SetPiece } from '../client/game/setpieces.js'
import { loadHero } from './helpers.js'

class Rubble extends SetPiece {
	override model = 'rubble.glb'
	override at = [1, 2, 3]
	override scale = 2
	override replaces = ['old'] as never[]
}

function yard(res: unknown) {
	const parent = new THREE.Group(),
		old = new THREE.Mesh(),
		stone = new THREE.MeshBasicMaterial()
	old.name = 'old'
	parent.add(old)
	return { parent, old, stone, ink() {}, load: async () => res }
}

describe('佈景物件', () => {
	it('載入後擺到位、換上石材，並藏掉被取代的那一塊', async () => {
		const scene = new THREE.Group(),
			mesh = new THREE.Mesh()
		scene.add(mesh)
		const env = yard({ scene })
		await place(env, new Rubble())
		expect(scene.position.toArray()).toEqual([1, 2, 3])
		expect(scene.scale.x).toBe(2)
		expect(mesh.material).toBe(env.stone)
		expect(env.old.visible).toBe(false)
	})
	it('載不到就什麼都不動', async () => {
		const env = yard(null)
		expect(await place(env, new Rubble())).toBe(null)
		expect(env.old.visible).toBe(true)
		expect(env.parent.children.length).toBe(1)
	})
	it('照直橋座標擺的東西不會出現在別的場地', () => {
		expect(viewOf('herlan').setpieces.length).toBeGreaterThan(0)
		for (const id of ['yard', 'field', 'sentinel']) expect(viewOf(id).setpieces, id).toEqual([])
	})
	it('赫蘭取代的石板真的在石橋裡，模型也都在', async () => {
		const bridge = (await loadHero('causeway')).scene
		for (const p of viewOf('herlan').setpieces) {
			expect((await loadHero(p.model.replace('.glb', ''))).scene).toBeTruthy()
			for (const n of p.replaces) expect(bridge.getObjectByName(n), n).toBeTruthy()
		}
	})
})

describe('赫蘭與橋面', () => {
	const DECK = 0.35
	/** 每個動作裡，手與門閂在橋面範圍內最低到哪裡 */
	async function lowest() {
		const { scene, animations } = await loadHero('boss_herlan'),
			look = lookOf('herlan') as any,
			size = new THREE.Box3().setFromObject(scene),
			group = new THREE.Group(),
			v = new THREE.Vector3(),
			out: Record<string, number> = {}
		scene.scale.setScalar(look.height / (size.max.y - size.min.y))
		group.add(scene)
		group.position.set(...look.at)
		group.rotation.x = look.pitch
		const held: [any, number][] = []
		scene.traverse((o: any) => {
			if (!o.isSkinnedMesh) return
			const { skinIndex: si, skinWeight: sw } = o.geometry.attributes
			for (let i = 0; i < si.count; i += 5) {
				let b = 0
				for (let c = 1; c < 4; c++) if (sw.getComponent(i, c) > sw.getComponent(i, b)) b = c
				if (/^Fist|^Hand/.test(o.skeleton.bones[si.getComponent(i, b)].name)) held.push([o, i])
			}
		})
		expect(held.length).toBeGreaterThan(100)
		const mixer = new THREE.AnimationMixer(scene)
		for (const a of animations) {
			mixer.stopAllAction()
			mixer.clipAction(a).play()
			out[a.name] = Infinity
			for (let k = 0; k <= 14; k++) {
				mixer.setTime((a.duration * k) / 14.01)
				group.updateMatrixWorld(true)
				for (const [o, i] of held) {
					o.localToWorld(o.getVertexPosition(i, v))
					if (Math.abs(v.x) < 3.6 && v.z > -5.3) out[a.name] = Math.min(out[a.name]!, v.y)
				}
			}
		}
		return out
	}
	it('任何動作都不插進橋面；直劈與頓地要碰得到', async () => {
		const low = await lowest()
		for (const [name, y] of Object.entries(low)) expect(y, name).toBeGreaterThan(DECK - 0.15)
		expect(low.Strike).toBeLessThan(DECK + 0.25)
		expect(low.StrikeCall).toBeLessThan(DECK + 0.25)
	})
})
