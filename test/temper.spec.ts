// 敵人忍不住的四段：引信與畫面讀同一個計時；換段只觸發一次；頭部注視不會越轉越多
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import { lookOf } from '../client/game/bosses.js'
import { BRINK_MS, fusesOf, GRACE_SHOWN_MS, mostUrgent, stageOf } from '../client/game/fuses.js'
import { GazeLayer } from '../client/game/pose/gaze.js'
import { Feeling, Smoulder } from '../client/game/temper.js'
import {
	bossTick,
	graceOf,
	joinBossRoom,
	newBossRoom,
	PLAYER_TIMEOUT_MS,
	setBossCalm,
	startBossMatch,
} from '../src/rules/battle.js'

describe('四段', () => {
	it('依蓄力換段，最後三秒一定是最後一段', () => {
		for (const of of [11_000, 15_000, 20_000, 24_000]) {
			const at = (k: number) => stageOf(k, of * (1 - k))
			expect(at(0)).toBe(0)
			expect(at(0.29)).toBe(0)
			expect(at(0.3)).toBe(1)
			expect(at(0.6)).toBe(2)
			expect(at(1 - (BRINK_MS + 10) / of)).toBe(2)
			expect(at(1 - (BRINK_MS - 10) / of)).toBe(3)
			expect(at(1)).toBe(3)
		}
	})
	it('會等不及的敵人都有自己的四段', () => {
		for (const id of ['herlan', 'guard']) expect(lookOf(id).temper.moods).toHaveLength(4)
	})
	it('每次蓄力每段只換一次，換完會落定', () => {
		const f = new Feeling(new Smoulder())
		let ups = 0
		for (const s of [0, 1, 2, 3, 0]) for (let i = 0; i < 90; i++) if (f.step(16, s, i / 60)) ups++
		expect(ups).toBe(3)
		for (let i = 0; i < 90; i++) f.step(16, 3, 0)
		expect(f.stir).toBeLessThan(0.01)
		expect(f.reach).toBeGreaterThan(2.9)
	})
})

describe('從容時的逾時', () => {
	const room = (humans: number) => {
		const r = newBossRoom('herlan')
		for (let i = 0; i < humans; i++) joinBossRoom(r, { uid: 'u' + i, name: 'n' + i })
		setBossCalm(r, 'u0', true, 0)
		startBossMatch(r, { uid: 'u0', name: 'n0' }, 0)
		return r
	}
	it('一個人沒有時限；兩個人時引信燒完的那一刻就是逾時', () => {
		expect(graceOf(room(1), 1e6)).toBeNull()
		const r = room(2),
			end = r.phaseStartedAt + PLAYER_TIMEOUT_MS
		expect(mostUrgent(fusesOf(r, end - GRACE_SHOWN_MS - 1))).toBeNull()
		expect(mostUrgent(fusesOf(r, end - 5000))).toMatchObject({ k: 0.5, stage: 2 })
		expect(mostUrgent(fusesOf(r, end - 1))!.stage).toBe(3)
		expect(bossTick(r, end - 1)).toBe(false)
		expect(bossTick(r, end)).toBe(true)
	})
})

describe('注視', () => {
	const rig = () => {
		const root = new THREE.Group(),
			neck = new THREE.Bone(),
			head = new THREE.Bone()
		neck.name = 'Neck'
		head.name = 'Head'
		neck.rotation.set(0.4, 0.2, 0.1)
		head.rotation.set(-0.3, 0, 0.5)
		root.rotation.y = 0.8
		root.add(neck.add(head))
		return { root, head }
	}
	it('姿勢沒有變時，盯一百幀還是同一個角度，還原後回到原樣', () => {
		const { root, head } = rig(),
			was = head.quaternion.clone(),
			at = root.localToWorld(new THREE.Vector3(2, 0, 4)),
			g = GazeLayer.create(THREE, root, { target: () => at, weight: () => 1 })!
		const run = (n: number) => {
			for (let i = 0; i < n; i++) {
				g.restore()
				g.step({ dt: 0.016, floorY: 0 })
			}
			return head.quaternion.clone()
		}
		const a = run(100)
		expect(g.yaw).toBeCloseTo(Math.atan2(2, 4), 2)
		expect(a.angleTo(run(100))).toBeLessThan(1e-3)
		g.restore()
		expect(head.quaternion.angleTo(was)).toBeLessThan(1e-6)
	})
})
