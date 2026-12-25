// 爬梯：手抓立柱、腳踩橫檔，武器先背到背後。手腳要到哪由梯子說，這裡只負責把身體接上去。
// 放在手腕之後、布料之前。
import { bonesByName, type BoneLike, type PoseContext, PoseLayer } from './layer.js'
import { Limb } from './limb.js'
import { elbowAt, type WristLayer } from './wrist.js'

type Point = { x: number; y: number; z: number }
/** 正在爬的那一刻；座標都是世界座標 */
export interface ClimbNow {
	/** 整個人、兩隻手各有多少在爬 0～1 */
	share: number
	hold: number
	/** 左、右 */
	hands: readonly [Point, Point]
	feet: readonly [Point, Point]
	/** 立柱往上的方向 */
	rail: Point
}
export interface ClimbGate {
	now(): ClimbNow | null
}
/** 手上的東西收到哪裡：以胸口為原點、面朝 +z 的座標；axis：握持骨的哪個方向，要指向 way */
export interface Stow {
	bone: string
	at: readonly [number, number, number]
	axis: readonly [number, number, number]
	way: readonly [number, number, number]
	/** 對準之後再繞著 way 轉，讓握持骨的另一個方向盡量指向 to；細長的不必寫 */
	then?: {
		axis: readonly [number, number, number]
		to: readonly [number, number, number]
	}
}

const LEGS = ['Left', 'Right'] as const
/** 上身往梯子靠幾度；頭抬起來看上面 */
const LEAN = 0.1
const LOOK = -0.28

export class ClimbLayer extends PoseLayer {
	private readonly legs: { limb: Limb; foot: BoneLike; rest: any }[]
	private readonly stowed: { spec: Stow; bone: BoneLike }[]

	private constructor(
		private readonly THREE: any,
		root: any,
		private readonly bones: Record<string, BoneLike>,
		private readonly wrists: WristLayer,
		stows: readonly Stow[],
		private readonly gate: ClimbGate,
	) {
		super(root, [
			...['Hips', 'Spine', 'Head'].map((n) => bones[n]),
			...LEGS.flatMap((s) => ['UpperLeg', 'LowerLeg', 'Foot'].map((n) => bones[s + n])),
			...new Set([...stows.map((s) => bones[s.bone]), ...wrists.bones()]),
		])
		root.updateWorldMatrix(true, true)
		const inside = this.turnOf(root).invert()
		this.legs = LEGS.map((s) => ({
			limb: new Limb(THREE, bones, {
				upper: s + 'UpperLeg',
				lower: s + 'LowerLeg',
				lowerLength: bones[s + 'Foot'].position.length(),
			}),
			foot: bones[s + 'Foot'],
			rest: inside.clone().multiply(this.turnOf(bones[s + 'Foot'])),
		}))
		this.stowed = stows.map((spec) => ({ spec, bone: bones[spec.bone] }))
	}

	static create(
		THREE: any,
		root: any,
		wrists: WristLayer | null,
		stows: readonly Stow[],
		gate: ClimbGate,
	): ClimbLayer | null {
		const bones = bonesByName(root)
		const need = ['Hips', 'Spine', 'Chest', 'Head', 'LeftFoot', 'RightFoot']
		return wrists && [...need, ...stows.map((s) => s.bone)].every((n) => bones[n])
			? new ClimbLayer(THREE, root, bones, wrists, stows, gate)
			: null
	}

	protected solve(_ctx: PoseContext): void {
		const now = this.gate.now()
		if (!now || now.share <= 0.001) return
		const { bones, root } = this
		const w = now.share
		const facing = this.turnOf(root)
		const scale = root.getWorldScale(this.v()).x
		// 骨盆：正對梯子、站直；上身靠過去一點，頭往上看
		const spin = (bone: BoneLike, pitch: number) => {
			const to = facing.clone().multiply(this.q().setFromAxisAngle(this.v(1, 0, 0), pitch))
			this.face(bone, this.turnOf(bone).slerp(to, w))
		}
		spin(bones.Hips, 0)
		spin(bones.Spine, LEAN)
		spin(bones.Head, LOOK)
		// 兩隻腳的中間就是重心
		const mid = now.feet[0].x + now.feet[1].x
		const midZ = now.feet[0].z + now.feet[1].z
		const hips = this.v().setFromMatrixPosition(bones.Hips.matrixWorld)
		const base = this.v().setFromMatrixPosition(root.matrixWorld)
		const side = this.v(1, 0, 0).applyQuaternion(facing)
		const off = (mid / 2 - base.x) * side.x + (midZ / 2 - base.z) * side.z
		hips.addScaledVector(side, off * 0.4 * w)
		bones.Hips.position.copy(bones.Hips.parent.worldToLocal(hips))
		bones.Hips.updateWorldMatrix(false, true)
		this.legs.forEach(({ limb, foot, rest }, i) => {
			const ankle = limb.wrist(this.v()).lerp(this.v().copy(now.feet[i]), w)
			// 膝蓋往前也往外頂
			const knee = limb
				.shoulder(this.v())
				.addScaledVector(this.v(0, 0, 1).applyQuaternion(facing), 0.6 * scale)
				.addScaledVector(side, (i ? -0.25 : 0.25) * scale)
			limb.solve(ankle, knee)
			this.face(foot, facing.clone().multiply(rest))
		})
		this.stow(facing, scale, now.hold)
		for (const hand of this.wrists.arms()) {
			const left = hand.spec.upper.startsWith('Left')
			this.grab(hand, now.hands[left ? 0 : 1], now, facing, scale, left ? 1 : -1)
		}
	}

	/** 手上的東西背到背後。拳頭掛在握持骨底下，要在抓梯子之前做 */
	private stow(facing: any, scale: number, k: number): void {
		const chest = this.v().setFromMatrixPosition(this.bones.Chest.matrixWorld)
		for (const { spec, bone } of this.stowed) {
			const way = this.v(...spec.way).normalize()
			const turn = this.q().setFromUnitVectors(this.v(...spec.axis).normalize(), way)
			if (spec.then) this.swing(turn, way, spec.then.axis, this.v(...spec.then.to))
			const at = this.v(...spec.at)
				.multiplyScalar(scale)
				.applyQuaternion(facing)
				.add(chest)
			const from = this.v().setFromMatrixPosition(bone.matrixWorld)
			bone.position.copy(bone.parent.worldToLocal(from.lerp(at, k)))
			this.face(bone, this.turnOf(bone).slerp(facing.clone().multiply(turn), k))
		}
	}

	/** 一隻手抓住立柱：先放拳頭，再解手臂 */
	private grab(
		hand: ReturnType<WristLayer['arms']>[number],
		to: Point,
		now: ClimbNow,
		facing: any,
		scale: number,
		side: number,
	): void {
		const { limb, fist, rest } = hand
		const rail = this.v().copy(now.rail).normalize()
		const pole = this.v(side * 0.9, -0.7, -0.25)
			.multiplyScalar(scale)
			.applyQuaternion(facing)
			.add(hand.shoulder)
		const target = this.v().copy(to)
		const wrist = this.v(0, -0.05, -0.08).multiplyScalar(scale).applyQuaternion(facing).add(target)
		const turn = this.q()
		for (let i = 0; i < 3; i++) {
			const elbow = elbowAt(this.THREE, hand.shoulder, wrist, pole, hand.upper, hand.lower)
			this.aim(
				turn,
				hand.along,
				wrist.clone().sub(elbow).normalize(),
				hand.spec.grip.axisOf(),
				rail,
			)
			wrist.copy(hand.wrist).multiplyScalar(scale).applyQuaternion(turn).add(target)
		}
		const k = now.hold
		const was = limb.wrist(this.v())
		const elbow = limb.elbow(this.v()).lerp(pole, k)
		const at = this.v().setFromMatrixPosition(fist.matrixWorld).lerp(target, k)
		fist.position.copy(fist.parent.worldToLocal(at))
		this.face(fist, this.turnOf(fist).slerp(turn.multiply(rest), k))
		limb.solve(was.lerp(wrist, k), elbow)
		this.wrists.untwist(hand.spec)
	}

	/** 前臂的方向對準 way；握得住柄的手，掌心的柄再轉到順著 rail */
	private aim(out: any, along: any, way: any, axis: readonly number[] | null, rail: any): void {
		out.setFromUnitVectors(along, way)
		if (axis) this.swing(out, way, axis, rail, true)
	}
	/** 繞著 way 轉，讓 axis 盡量對到 to。either：反過來指也可以 */
	private swing(out: any, way: any, axis: readonly number[], to: any, either = false): void {
		const flat = (p: any) => p.addScaledVector(way, -p.dot(way)).normalize()
		const a = flat(this.v(axis[0], axis[1], axis[2]).applyQuaternion(out))
		const b = flat(to.clone())
		if (either && a.dot(b) < 0) b.negate()
		const angle = Math.atan2(a.clone().cross(b).dot(way), a.dot(b))
		out.premultiply(this.q().setFromAxisAngle(way, angle))
	}

	/** 讓骨頭在世界裡轉成 turn */
	private face(bone: BoneLike, turn: any): void {
		bone.quaternion.copy(this.turnOf(bone.parent).invert().multiply(turn))
		bone.updateWorldMatrix(false, true)
	}
	private turnOf(b: any): any {
		return b.getWorldQuaternion(this.q())
	}
	private v(x = 0, y = 0, z = 0): any {
		return new this.THREE.Vector3(x, y, z)
	}
	private q(): any {
		return new this.THREE.Quaternion()
	}
}

/** 依英雄編號：劍斜背；測桿斜背；弓與箭斜背；錘頭朝下背著，盾蓋在外面 */
export const HERO_STOWS: readonly (readonly Stow[])[] = [
	[{ bone: 'Weapon', at: [-0.2, 0.3, -0.24], axis: [0, 1, 0], way: [0.42, -0.9, 0] }],
	[{ bone: 'HandR', at: [0, 0.02, -0.24], axis: [0, 1, 0], way: [-0.4, 0.9, 0] }],
	[
		{ bone: 'HandL', at: [0, 0.05, -0.26], axis: [-0.942, 0, -0.336], way: [0.35, 0.93, 0] },
		{ bone: 'Arrow', at: [0.05, 0, -0.22], axis: [0, 1, 0], way: [0.35, 0.93, 0] },
	],
	[
		{
			bone: 'HandL',
			at: [0, 0.05, -0.24],
			axis: [0, -1, 0],
			way: [0, 0, -1],
			then: { axis: [0, 0, 1], to: [0, 1, 0] },
		},
		{
			bone: 'HandR',
			at: [-0.1, 0.1, -0.18],
			axis: [0, 1, 0],
			way: [0.3, -0.95, 0],
			then: { axis: [0, 0, 1], to: [1, 0, 0] },
		},
	],
]
