// 更衣：預設與裝備怎麼合、換得太快舊的會作廢、換下來的會回收
// @ts-expect-error three 沒有附型別
import * as THREE from 'three/webgpu'
import { describe, expect, it } from 'vitest'
import { Dresser, HERO_RIGS, wardrobeOf } from '../client/game/wear/index.js'
import { Afterimage } from '../client/game/afterimage.js'

function body(hero: 'knight' | 'paladin') {
	const root = new THREE.Group()
	for (const name of new Set(Object.values(HERO_RIGS[hero].sockets))) {
		const b = new THREE.Bone()
		b.name = name
		root.add(b)
	}
	return root
}
/** 每次載入都是新的一份；release() 才放行 */
function closet() {
	const made: { file: string; mesh: THREE.Mesh; gone: boolean }[] = [],
		gates: (() => void)[] = []
	const load = (file: string) =>
		new Promise<{ scene: THREE.Group } | null>((done) =>
			gates.push(() => {
				const mesh = new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()),
					it = { file, mesh, gone: false }
				mesh.geometry.addEventListener('dispose', () => (it.gone = true))
				made.push(it)
				done({ scene: new THREE.Group().add(mesh) })
			}),
		)
	return { made, gates, load, release: () => gates.splice(0).forEach((g) => g()) }
}
const shield = (path: string[] = []) => [{ def: 'gateShield' as const, path }]
const calls = () => {
	const log: string[] = []
	return { log, before: () => log.push('before'), after: () => log.push('after') }
}

async function ready(c: ReturnType<typeof closet>) {
	const d = new Dresser('paladin', { load: c.load, finish() {} })
	const p = d.prepare([])
	c.release()
	const clothes = await p
	const root = body('paladin')
	d.mount(root)
	d.wear(clothes)
	return { d, root }
}

describe('更衣', () => {
	it('同一個欄位，裝備蓋過預設；拿不動的不會穿上', () => {
		expect(wardrobeOf('paladin').get('armor').look.id).toBe('crierShield')
		expect(wardrobeOf('paladin', shield(['keep'])).get('armor')).toMatchObject({
			look: { id: 'gateShield' },
			path: ['keep'],
		})
		expect([...wardrobeOf('knight', shield()).keys()]).toEqual(['weapon', 'cape'])
	})
	it('換上新的，舊的從身上拿下來並回收；沒變就不動', async () => {
		const c = closet(),
			{ d, root } = await ready(c),
			hook = calls()
		await d.sync([], hook)
		expect(hook.log).toEqual([])
		const p = d.sync(shield(), hook)
		c.release()
		await p
		expect(hook.log).toEqual(['before', 'after'])
		expect(c.made[0].gone).toBe(true)
		const on: THREE.Object3D[] = []
		root.traverse((o: any) => o.isMesh && on.push(o))
		// 聖騎士預設還帶著鎚（wear_crier_hammer.glb），換盾不拆鎚
		expect(on).toEqual([c.made[2].mesh, c.made[1].mesh])
	})
	it('連換兩次，先要的後到也蓋不掉後要的', async () => {
		const c = closet(),
			{ d } = await ready(c),
			hook = calls()
		const first = d.sync(shield(['keep']), hook),
			[slow] = c.gates.splice(0)
		const second = d.sync(shield(['break']), hook)
		c.release()
		await second
		slow()
		await first
		expect(d.outfit!.slots.get('armor').path).toEqual(['break'])
		expect(c.made.filter((m) => !m.gone).map((m) => m.file)).toEqual([
			'wear_crier_hammer.glb',
			'wear_gate_shield_break.glb',
		])
		expect(hook.log).toEqual(['before', 'after'])
	})
	it('載不到就留著原本那件', async () => {
		const c = closet(),
			{ d } = await ready(c)
		d.load = async () => null
		await d.sync(shield(), calls())
		expect(d.outfit!.slots.get('armor').look.id).toBe('crierShield')
		expect(c.made[0].gone).toBe(false)
	})
	it('殘影包含手上的東西，停在那一刻的位置；藏起來的不算', () => {
		const root = new THREE.Group(),
			mesh = () => new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial()),
			[blade, hidden] = [mesh(), mesh()]
		hidden.visible = false
		root.add(blade, hidden)
		blade.position.x = 2
		const ghost: any = new Afterimage(root, 0)
		ghost.freeze(() => {})
		blade.position.x = 9
		root.updateMatrixWorld(true)
		ghost.updateMatrixWorld(true)
		expect(ghost.children.map((m: any) => m.visible)).toEqual([true, false])
		expect(ghost.children[0].matrixWorld.elements[12]).toBe(2)
	})
})
