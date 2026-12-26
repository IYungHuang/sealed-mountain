// 英雄的骨架與權重要合人體：折彎的地方對準關節，大腿與小腿的比例像人。
// 基準量自動捕庫的標準人體（tools/livery/rig_audit.py 量、rig_reference.json 存）
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
// @ts-expect-error three 沒有附型別宣告
import * as THREE from 'three'
import { loadHero } from './helpers.js'

const WANT = JSON.parse(readFileSync('tools/livery/rig_reference.json', 'utf8'))
const HEROES = ['knight_courier', 'mage_timer', 'archer_warden', 'paladin_crier']
/** 交界離關節最多差多少（除以整條腿或手臂的長度） */
const OFF = 0.02
const SPLIT = 0.05

interface Joint {
	name: string
	upper: string
	lower: string[]
	end: string[]
}
const joint = (side: 'Left' | 'Right', kind: 'knee' | 'elbow'): Joint =>
	kind === 'knee'
		? {
				name: side + kind,
				upper: side + 'UpperLeg',
				lower: [side + 'LowerLeg'],
				end: [side + 'Foot'],
			}
		: {
				name: side + kind,
				upper: side + 'UpperArm',
				lower: [side + 'LowerArm', `Twist${side[0]}1`, `Twist${side[0]}2`],
				end: ['Palm', 'Fist', 'Hand'].map((n) => n + side[0]),
			}

/** 綁定姿勢下：權重一半一半的地方離關節多遠、上半截佔幾成 */
function measure(scene: any, j: Joint) {
	let skin: any
	scene.traverse((o: any) => o.isSkinnedMesh && (skin ??= o))
	const names: string[] = skin.skeleton.bones.map((b: any) => b.name)
	const spot = (n: string) =>
		new THREE.Vector3().setFromMatrixPosition(
			skin.skeleton.boneInverses[names.indexOf(n)].clone().invert(),
		)
	const [a, b, c] = [spot(j.upper), spot(j.lower[0]), spot(j.end.find((n) => names.includes(n))!)]
	const [one, two] = [b.clone().sub(a), c.clone().sub(b)]
	const long = one.length() + two.length()
	const split = one.length() / long
	const way = one.normalize().add(two.normalize()).normalize()
	const { position, skinIndex, skinWeight } = skin.geometry.attributes
	const at: number[] = []
	const lows = new Set(j.lower.map((n) => names.indexOf(n)))
	const up = names.indexOf(j.upper)
	for (let i = 0; i < position.count; i++) {
		let high = 0
		let low = 0
		for (let k = 0; k < 4; k++) {
			const bone = skinIndex.getComponent(i, k)
			const w = skinWeight.getComponent(i, k)
			if (bone === up) high += w
			else if (lows.has(bone)) low += w
		}
		// 只看正在漸變、離關節近的點
		const p = new THREE.Vector3().fromBufferAttribute(position, i).sub(b)
		if (high + low < 0.7 || p.length() > 0.22 * long) continue
		const share = low / (high + low)
		if (share > 0.3 && share < 0.7) at.push(p.dot(way) / long)
	}
	at.sort((x, y) => x - y)
	return { split, count: at.length, off: at[at.length >> 1] }
}

describe('英雄的關節', () => {
	it.each(HEROES)('%s：折彎對準關節、比例像人', async (hero) => {
		const { scene } = await loadHero(`hero_${hero}`)
		for (const side of ['Left', 'Right'] as const) {
			const elbow = measure(scene, joint(side, 'elbow'))
			expect(elbow.count, `${side} 肘`).toBeGreaterThan(5)
			expect(Math.abs(elbow.off), `${side} 肘`).toBeLessThan(OFF)
			// 法師的腿在長袍底下，量不到
			if (hero === 'mage_timer') continue
			const knee = measure(scene, joint(side, 'knee'))
			expect(knee.count, `${side} 膝`).toBeGreaterThan(5)
			expect(Math.abs(knee.off), `${side} 膝`).toBeLessThan(OFF)
			expect(Math.abs(knee.split - WANT.knee.split), `${side} 大腿`).toBeLessThan(SPLIT)
		}
	})
})
