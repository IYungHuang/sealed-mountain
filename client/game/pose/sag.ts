// 垂下：一根骨頭隨著損耗一點一點歪過去，掉東西的時候再猛地一沉。撐不住的頭、鬆脫的肩甲、斷了的樑都能用。
import { type BoneLike, bonesByName, type PoseContext, PoseLayer } from './layer.js'

export interface SagSpec {
	bone: string
	/** 損耗到 at 時歪多少（弧度，模型座標 XYZ）；中間照比例。由小到大排 */
	stops: readonly { at: number; turn: readonly [number, number, number] }[]
	/** 一直有的微微晃動（弧度）與每秒幾次 */
	tremble?: readonly [number, number]
}

/** 每秒追上多少；掉東西時多沉多少、多快回來 */
const FOLLOW = 1.6
const JOLT = 0.07
const SETTLE = 4

/** 損耗到 wear 時的角度 */
export function sagAt(stops: SagSpec['stops'], wear: number): [number, number, number] {
	const next = stops.findIndex((s) => s.at > wear)
	if (next === 0) return [...stops[0].turn]
	if (next < 0) return [...stops[stops.length - 1].turn]
	const a = stops[next - 1]
	const b = stops[next]
	const k = (wear - a.at) / (b.at - a.at)
	return [0, 1, 2].map((i) => a.turn[i] + (b.turn[i] - a.turn[i]) * k) as [number, number, number]
}

export class SagLayer extends PoseLayer {
	/** 目前歪了多少；第一次直接擺好，之後慢慢垂下去 */
	turn: [number, number, number] | null = null
	private jolt = 0
	private time = 0

	private constructor(
		private readonly THREE: any,
		root: any,
		private readonly bone: BoneLike,
		private readonly spec: SagSpec,
	) {
		super(root, [bone])
	}
	static create(THREE: any, root: any, spec: SagSpec | null): SagLayer | null {
		const bone = spec && bonesByName(root)[spec.bone]
		return bone ? new SagLayer(THREE, root, bone, spec) : null
	}
	/** 身上掉了一塊：猛地一沉再穩住 */
	kick(): void {
		this.jolt = 1
	}
	/** 損耗到多少 */
	wear = 0

	protected solve({ dt }: PoseContext): void {
		const { THREE, bone, spec } = this
		const to = sagAt(spec.stops, this.wear)
		const k = this.turn ? 1 - Math.exp(-dt * FOLLOW) : 1
		const from = this.turn ?? to
		this.turn = from.map((v, i) => v + (to[i] - v) * k) as [number, number, number]
		this.jolt *= Math.exp(-dt * SETTLE)
		this.time += dt
		const [deep, rate] = spec.tremble ?? [0, 0]
		const shake = Math.sin(this.time * rate * Math.PI * 2) * deep + this.jolt * JOLT
		const [x, y, z] = this.turn
		// 角度以模型為準：先換到父骨的座標再轉
		const root = this.root.getWorldQuaternion(new THREE.Quaternion())
		const up = root.invert().multiply(bone.parent.getWorldQuaternion(new THREE.Quaternion()))
		const spin = new THREE.Quaternion().setFromEuler(new THREE.Euler(x + shake * 0.5, y, z + shake))
		bone.quaternion.premultiply(up.clone().invert().multiply(spin).multiply(up))
		bone.updateWorldMatrix(false, true)
	}
}
