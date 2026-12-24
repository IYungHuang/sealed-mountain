// 注視：頭轉向某個人，或在沒有目標時四處張望。任何有頭骨的角色都能用。
import { type BoneLike, bonesByName, type PoseContext, PoseLayer } from './layer.js'

export interface GazeGate {
	/** 看哪裡（世界座標）；null 是四處張望 */
	target(): { x: number; y: number; z: number } | null
	/** 頭能自由轉多少：1 正常，0 完全照動作檔 */
	weight(): number
}
export interface GazeSpec {
	bone: string
	/** 左右、低頭、抬頭最多轉多少（弧度） */
	yaw: number
	down: number
	up: number
	/** 張望時左右擺多少 */
	wander: number
}
export const GAZE: GazeSpec = { bone: 'Head', yaw: 0.75, down: 0.45, up: 0.25, wander: 0.4 }

/** 每秒跟上的速度：盯人是猛地轉過去，張望是慢慢的 */
const SNAP = 11
const DRIFT = 2.5
const within = (x: number, a: number, b: number) => Math.max(a, Math.min(b, x))

export class GazeLayer extends PoseLayer {
	yaw = 0
	pitch = 0
	private time = 0

	private constructor(
		private readonly THREE: any,
		root: any,
		private readonly head: BoneLike,
		private readonly spec: GazeSpec,
		private readonly gate: GazeGate,
	) {
		super(root, [head])
	}
	static create(THREE: any, root: any, gate: GazeGate, spec = GAZE): GazeLayer | null {
		const head = bonesByName(root)[spec.bone]
		return head ? new GazeLayer(THREE, root, head, spec, gate) : null
	}

	protected solve({ dt }: PoseContext): void {
		const { THREE, spec, head } = this
		this.time += dt
		const w = this.gate.weight()
		const at = this.gate.target()
		const turn = this.root.getWorldQuaternion(new THREE.Quaternion())
		const back = turn.clone().invert()
		let yaw = spec.wander * Math.sin(this.time * 0.7) * Math.sin(this.time * 0.31 + 1)
		let pitch = 0
		if (at) {
			const to = new THREE.Vector3(at.x, at.y, at.z)
				.sub(new THREE.Vector3().setFromMatrixPosition(head.matrixWorld))
				.applyQuaternion(back)
			yaw = within(Math.atan2(to.x, to.z), -spec.yaw, spec.yaw)
			pitch = within(Math.atan2(-to.y, Math.hypot(to.x, to.z)), -spec.up, spec.down)
		}
		const k = 1 - Math.exp(-dt * (at || w < 1 ? SNAP : DRIFT))
		this.yaw += (yaw * w - this.yaw) * k
		this.pitch += (pitch * w - this.pitch) * k
		// 在角色自己的座標裡轉，不管骨頭本身朝哪
		const add = new THREE.Quaternion()
			.setFromEuler(new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ'))
			.premultiply(turn)
			.multiply(back)
		const parent = head.parent.getWorldQuaternion(new THREE.Quaternion())
		head.quaternion.premultiply(parent.clone().invert().multiply(add).multiply(parent))
		head.updateWorldMatrix(false, true)
	}
}
