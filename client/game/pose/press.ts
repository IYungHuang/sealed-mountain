// 撐住：把手釘在某個東西的表面上，身體晃動、轉身時手不會滑開。頂門、扶牆、拉繩都能用。
import { type BoneLike, bonesByName, type PoseContext, PoseLayer } from './layer.js'
import { Limb, type LimbSpec } from './limb.js'

export interface PressGate {
	/** 手腕要到哪裡（世界座標）；null 是沒有東西可以撐 */
	target(): { x: number; y: number; z: number } | null
	/** 撐得多牢：1 釘住，0 完全照動作檔 */
	weight(): number
}
export interface PressSpec extends LimbSpec {
	/** 手掌的骨頭：手臂伸過去時，手掌維持原來的方向 */
	hand: string
}

export class PressLayer extends PoseLayer {
	/** 手腕離目標還差多遠（世界單位），搆不到時才會大於 0 */
	short = 0
	private readonly limb: Limb

	private constructor(
		private readonly THREE: any,
		root: any,
		bones: Record<string, BoneLike>,
		spec: PressSpec,
		private readonly gate: PressGate,
	) {
		super(root, [bones[spec.upper], bones[spec.lower], bones[spec.hand]])
		this.limb = new Limb(THREE, bones, spec)
		this.hand = bones[spec.hand]
	}
	private readonly hand: BoneLike

	static create(THREE: any, root: any, spec: PressSpec, gate: PressGate): PressLayer | null {
		const bones = bonesByName(root)
		return bones[spec.upper] && bones[spec.lower] && bones[spec.hand]
			? new PressLayer(THREE, root, bones, spec, gate)
			: null
	}

	protected solve(_ctx: PoseContext): void {
		const { THREE, limb, hand } = this
		const to = this.gate.target()
		const w = to ? this.gate.weight() : 0
		if (!to || w <= 0.001) return
		const wrist = limb.wrist(new THREE.Vector3())
		const elbow = limb.elbow(new THREE.Vector3())
		const facing = (hand as any).getWorldQuaternion(new THREE.Quaternion())
		limb.solve(wrist.lerp(to, w), elbow)
		const parent = hand.parent.getWorldQuaternion(new THREE.Quaternion())
		hand.quaternion.copy(parent.invert().multiply(facing))
		hand.updateWorldMatrix(false, true)
		this.short = limb.wrist(new THREE.Vector3()).distanceTo(wrist)
	}
}
