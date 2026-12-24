// 赫蘭：動作接得上、出手不改時間、石殼照階段剝落，重連與再戰時直接是該有的樣子
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { beforeAll, describe, expect, it } from 'vitest'
import { lookOf } from '../client/game/bosses.js'
import { bonesByName } from '../client/game/pose/layer.js'
import { SheddingLayer } from '../client/game/pose/shedding.js'
import { HERLAN } from '../src/rules/bosses/herlan.js'
import { loadHero } from './helpers.js'

const look = lookOf('herlan') as any
let model: any
beforeAll(async () => {
	model = await loadHero('boss_herlan')
})
const clip = (name: string) => model.animations.find((a: any) => a.name === name)
/** 某個動作的某一刻，每根骨頭的朝向 */
function posed(name: string, t: number): Record<string, any> {
	const mixer = new THREE.AnimationMixer(model.scene)
	mixer.clipAction(clip(name)).play()
	mixer.setTime(t)
	const out: Record<string, any> = {}
	for (const b of Object.values(bonesByName(model.scene))) out[b.name] = b.quaternion.clone()
	mixer.stopAllAction()
	return out
}
const apart = (a: Record<string, any>, b: Record<string, any>) =>
	Math.max(...Object.keys(a).map((k) => a[k].angleTo(b[k])))

describe('赫蘭的動作', () => {
	it('每一招的每一段都有自己的起手與揮擊，長度照遊戲的時間表', () => {
		for (const m of HERLAN.moves)
			for (let i = 0; i < m.hitOffsetsMs.length; i++) {
				expect(clip('Windup' + look.arm(m.id, i)).duration).toBeCloseTo(0.733, 2)
				expect(clip('Strike' + look.arm(m.id, i)).duration).toBeCloseTo(0.667, 2)
			}
		expect(clip('Hit').duration).toBeCloseTo(0.6, 2)
	})
	it('舉到頂就接著揮，從站姿開始、回到站姿', () => {
		const stand = posed('Idle', 0)
		for (const arm of ['', 'Sweep', 'Back', 'Call']) {
			expect(apart(posed('Windup' + arm, 0.033), stand)).toBeLessThan(0.02)
			expect(apart(posed('Windup' + arm, 0.45), posed('Strike' + arm, 0.033))).toBeLessThan(0.05)
			expect(apart(posed('Strike' + arm, 0.666), stand)).toBeLessThan(0.05)
		}
	})
	it('手臂不會在一格之內翻轉', () => {
		for (const a of model.animations) {
			let last = posed(a.name, 0)
			for (let t = 1 / 60; t < a.duration; t += 1 / 60) {
				const now = posed(a.name, t)
				expect(apart(last, now), `${a.name} ${t.toFixed(2)}`).toBeLessThan(0.9)
				last = now
			}
		}
	})
	it('各階段的站姿都在模型裡，長度相符', () => {
		expect(look.stanceAt(0)).toBeNull()
		for (const s of look.stances) expect(clip(s.clip).duration).toBeCloseTo(s.length, 2)
		expect(Math.max(...look.stances.map((s: any) => s.phase))).toBeLessThan(HERLAN.phases.length)
	})
})

describe('石殼', () => {
	const wear = (onLoose?: () => void) =>
		SheddingLayer.create(THREE, model.scene, look.sheds, { onLoose })!
	const run = (l: SheddingLayer, s: number) => {
		for (let t = 0; t < s; t += 1 / 30) {
			l.restore()
			l.step({ dt: 1 / 30, floorY: 0 })
		}
	}
	const shells = () => Object.keys(bonesByName(model.scene)).filter((n) => n.startsWith('Shell'))

	it('每一塊都歸某個階段管，最後全部掉光', () => {
		const l = wear()
		l.enter(0)
		run(l, 0.2)
		expect(l.worn).toBe(shells().length)
		l.enter(1)
		run(l, 4)
		expect(l.worn).toBeGreaterThan(0)
		expect(l.worn).toBeLessThan(shells().length)
		l.enter(2)
		run(l, 4)
		expect(l.worn).toBe(0)
	})
	it('中途加入直接是掉完的樣子，不重演；再戰時裝回來', () => {
		let loose = 0
		const l = wear(() => loose++)
		l.enter(1)
		const left = l.worn
		run(l, 1)
		expect(l.worn).toBe(left)
		expect(loose).toBe(0)
		l.enter(2)
		run(l, 4)
		expect(loose).toBe(left)
		l.enter(0)
		run(l, 0.1)
		expect(l.worn).toBe(shells().length)
		for (const n of shells()) expect((bonesByName(model.scene)[n] as any).scale.x, n).toBeCloseTo(1)
	})
	it('沒有外殼的敵人不受影響', () => {
		expect(SheddingLayer.create(THREE, model.scene, (lookOf('guard') as any).sheds)).toBeNull()
	})
})
