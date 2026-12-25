// 兩段式肢體解算：給定手腕要到的位置與手肘朝向，算出上臂與前臂的旋轉。手臂、腿、魔王的手都能用。
import type { BoneLike } from './layer.js'

export interface LimbSpec {
	upper: string
	lower: string
	/** 前臂骨頭沿本地 +Y 到手腕的長度（模型單位） */
	lowerLength: number
	/** 骨架的骨頭不是沿 +Y 長的：直接給手腕在前臂骨頭裡的位置 */
	lowerEnd?: readonly [number, number, number]
}

export class Limb {
	readonly upper: BoneLike
	readonly lower: BoneLike
	private readonly end: any
	private readonly a
	private readonly b
	private readonly c
	private readonly d
	private readonly e
	private readonly q
	private readonly pq

	constructor(
		THREE: any,
		bones: Record<string, BoneLike>,
		readonly spec: LimbSpec,
	) {
		this.upper = bones[spec.upper]
		this.lower = bones[spec.lower]
		this.end = new THREE.Vector3(...(spec.lowerEnd ?? [0, spec.lowerLength, 0]))
		this.a = new THREE.Vector3()
		this.b = new THREE.Vector3()
		this.c = new THREE.Vector3()
		this.d = new THREE.Vector3()
		this.e = new THREE.Vector3()
		this.q = new THREE.Quaternion()
		this.pq = new THREE.Quaternion()
	}

	/** 手腕目前的世界座標 */
	wrist(out: any): any {
		return out.copy(this.end).applyMatrix4(this.lower.matrixWorld)
	}
	shoulder(out: any): any {
		return out.setFromMatrixPosition(this.upper.matrixWorld)
	}
	elbow(out: any): any {
		return out.setFromMatrixPosition(this.lower.matrixWorld)
	}
	/** 伸直時的世界長度 */
	reach(scale: number): number {
		return (this.lower.position.length() + this.spec.lowerLength) * scale
	}

	/** elbowTo：手肘盡量靠近的世界座標 */
	solve(wrist: any, elbowTo: any): void {
		const { a, b, c, d, e } = this
		this.shoulder(a)
		this.elbow(b)
		this.wrist(c)
		const l1 = a.distanceTo(b)
		const l2 = b.distanceTo(c)
		d.subVectors(wrist, a)
		const len = Math.max(Math.abs(l1 - l2) + 1e-4, Math.min(d.length(), (l1 + l2) * 0.999))
		d.normalize()
		const along = (l1 * l1 - l2 * l2 + len * len) / (2 * len)
		const out = Math.sqrt(Math.max(0, l1 * l1 - along * along))
		e.subVectors(elbowTo, a).addScaledVector(d, -e.dot(d))
		if (e.lengthSq() < 1e-10) e.subVectors(b, a).addScaledVector(d, -e.dot(d))
		e.normalize().multiplyScalar(out).addScaledVector(d, along).add(a)
		this.turn(this.upper, a, b, e)
		this.elbow(b)
		this.wrist(c)
		this.turn(this.lower, b, c, d.multiplyScalar(len).add(a))
	}

	/** 把骨頭從指向 from 轉成指向 to（最小旋轉，不改自轉） */
	private turn(bone: BoneLike, at: any, from: any, to: any): void {
		const u = from.clone().sub(at).normalize()
		const v = to.clone().sub(at).normalize()
		bone.parent.getWorldQuaternion(this.pq)
		this.q.setFromUnitVectors(u, v).multiply(this.pq)
		bone.quaternion.premultiply(this.pq.invert().multiply(this.q))
		bone.updateWorldMatrix(false, true)
	}
}
