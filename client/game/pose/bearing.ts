// 扛住：重心壓低、上身往前頂、兩腳踩在原地。守護、扛重物、頂門都能用；多重由 gate 說，數值在 Bearing。
import { type BoneLike, bonesByName, type PoseContext, PoseLayer } from './layer.js'
import { Limb } from './limb.js'

export interface Bearing {
	/** 骨盆往下多少（公尺） */
	dip: number
	/** 上身往前多少（弧度） */
	lean: number
	/** 頭抬回來幾成，眼睛才還看著前面 */
	level: number
}
export const BRACED: Bearing = { dip: 0.09, lean: 0.16, level: 0.7 }

/** 每秒追上多少 */
const FOLLOW = 9

export class BearingLayer extends PoseLayer {
	/** 現在壓了幾成 */
	weight = 0
	private readonly legs: { limb: Limb; foot: BoneLike }[]

	private constructor(
		private readonly THREE: any,
		root: any,
		private readonly bones: Record<string, BoneLike>,
		private readonly spec: Bearing,
		/** 該壓幾成：0 是照常，超過 1 是正被打得往下沉 */
		private readonly gate: () => number,
	) {
		super(
			root,
			['Hips', 'Spine', 'Head', ...SIDES.flatMap((s) => PARTS.map((p) => s + p))].map(
				(n) => bones[n],
			),
		)
		this.legs = SIDES.map((s) => ({
			limb: new Limb(THREE, bones, {
				upper: s + 'UpperLeg',
				lower: s + 'LowerLeg',
				lowerLength: bones[s + 'Foot'].position.length(),
			}),
			foot: bones[s + 'Foot'],
		}))
	}
	static create(
		THREE: any,
		root: any,
		gate: () => number,
		spec: Bearing = BRACED,
	): BearingLayer | null {
		const bones = bonesByName(root)
		const need = ['Hips', 'Spine', 'Head', ...SIDES.flatMap((s) => PARTS.map((p) => s + p))]
		return need.every((n) => bones[n]) ? new BearingLayer(THREE, root, bones, spec, gate) : null
	}

	protected solve({ dt }: PoseContext): void {
		this.weight += (this.gate() - this.weight) * (1 - Math.exp(-dt * FOLLOW))
		const w = this.weight
		if (w < 0.004) return
		const { THREE, bones, spec, root } = this
		const V = () => new THREE.Vector3()
		const Q = () => new THREE.Quaternion()
		const facing = root.getWorldQuaternion(Q())
		const front = V().set(0, 0, 1).applyQuaternion(facing)
		// 先記下兩腳在哪、朝哪：骨盆往下之後腳要留在原地
		const feet = this.legs.map(({ limb, foot }) => ({
			at: limb.wrist(V()),
			knee: limb.elbow(V()),
			turn: (foot as any).getWorldQuaternion(Q()),
		}))
		const hips = V().setFromMatrixPosition(bones.Hips.matrixWorld)
		hips.y -= spec.dip * w
		bones.Hips.position.copy(bones.Hips.parent.worldToLocal(hips))
		bones.Hips.updateWorldMatrix(false, true)
		this.legs.forEach(({ limb, foot }, i) => {
			// 膝蓋照原本的方向再往前頂一點
			limb.solve(feet[i].at, feet[i].knee.addScaledVector(front, 0.35))
			this.face(foot, feet[i].turn)
		})
		const side = V().set(1, 0, 0).applyQuaternion(facing)
		this.pitch(bones.Spine, side, spec.lean * w)
		this.pitch(bones.Head, side, -spec.lean * spec.level * w)
	}
	/** 繞世界座標的軸轉 */
	private pitch(bone: BoneLike, axis: any, by: number): void {
		const { THREE } = this
		const now = (bone as any).getWorldQuaternion(new THREE.Quaternion())
		this.face(bone, now.premultiply(new THREE.Quaternion().setFromAxisAngle(axis, by)))
	}
	private face(bone: BoneLike, world: any): void {
		const up = bone.parent.getWorldQuaternion(new this.THREE.Quaternion()).invert()
		bone.quaternion.copy(up.multiply(world))
		bone.updateWorldMatrix(false, true)
	}
}
const SIDES = ['Left', 'Right']
const PARTS = ['UpperLeg', 'LowerLeg', 'Foot']
