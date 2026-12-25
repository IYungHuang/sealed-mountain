import { beforeAll, describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { BowLayer } from '../client/game/pose/bow.js'
import { GunLayer } from '../client/game/pose/gun.js'
import { Handlings } from '../client/game/pose/handling.js'
import { loadHero } from './helpers.js'

let archer: any
beforeAll(async () => {
	archer = await loadHero('hero_archer_warden_bare')
})
const DT = 1 / 60

/** 拿著槍把 Shoot 播到第 t 秒，回傳槍口方向與兩手的距離 */
function shoot(t: number) {
	const root = archer.scene,
		string = new THREE.Object3D(),
		mixer = new THREE.AnimationMixer(root),
		layer = GunLayer.create(THREE, root, [string])!
	layer.take(true)
	const act = mixer.clipAction(archer.animations.find((a: any) => a.name === 'Shoot')).play()
	for (let i = 0; i <= Math.round(t / DT); i++) {
		layer.restore()
		act.time = i * DT
		mixer.update(0)
		layer.step({ dt: DT, floorY: 0 })
	}
	const bone = (n: string) => root.getObjectByName(n),
		at = (n: string) => new THREE.Vector3().setFromMatrixPosition(bone(n).matrixWorld),
		muzzle = new THREE.Vector3(0, 1, 0).transformDirection(bone('HandL').matrixWorld),
		apart = at('HandL').distanceTo(at('HandR'))
	layer.restore()
	mixer.stopAllAction()
	return { muzzle, apart, string }
}

describe('拿槍', () => {
	it('瞄準時槍口水平朝前，兩手都在握把上，弦與箭藏起來', () => {
		const { muzzle, apart, string } = shoot(17 / 30)
		expect(muzzle.z).toBeGreaterThan(0.95)
		expect(Math.abs(muzzle.y)).toBeLessThan(0.2)
		expect(apart).toBeLessThan(0.12)
		expect(string.visible).toBe(false)
	})
	it('擊發後槍口往上彈，不會跟著動作檔的手垂下去', () => {
		expect(shoot(20 / 30).muzzle.y).toBeGreaterThan(0.15)
		expect(shoot(24 / 30).muzzle.y).toBeGreaterThan(-0.2)
	})
})

describe('拿法', () => {
	it('照身上的武器切換；不認得的用原本的弓', () => {
		const root = archer.scene,
			bow = BowLayer.create(THREE, root)!,
			gun = GunLayer.create(THREE, root)!,
			taken: string[] = []
		bow.take = (on) => void taken.push('bow' + on)
		gun.take = (on) => void taken.push('gun' + on)
		let now: string | null = null
		const hold = new Handlings({ bow, gun }, 'bow', () => now)
		taken.length = 0
		hold.restore()
		expect(taken).toEqual([])
		now = 'gun'
		hold.restore()
		expect(taken).toEqual(['bowfalse', 'guntrue'])
		now = '沒這種'
		hold.restore()
		expect(taken.slice(2)).toEqual(['gunfalse', 'bowtrue'])
	})
})
