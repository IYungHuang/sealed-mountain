// 瞄準：武器指向與目標之間的差距，由脊椎分攤補上，整個上半身連手帶武器一起轉過去。
// 弓只是第一個用的；任何「兩根骨頭連成一條瞄準線」的武器給一份 AimSpec 就能用。
import { bonesByName, type BoneLike, type PoseContext, PoseLayer } from './layer.js'

export interface AimSpec {
	/** 由下往上，平均分攤轉動 */
	spine: readonly string[]
	/** 瞄準線：從 tail 指向 tip */
	tail: string
	tip: string
	/** 最多補幾度，再多就不自然 */
	limit: number
}

/** 什麼時候要對準：1 完全對準，0 照動作檔 */
export interface AimGate {
	weight(): number
}

/** 出手後維持多久、多久之後完全放掉（秒） */
const STAY = 0.3
const GONE = 0.9

const smooth = (a: number, b: number, x: number) => {
	const k = Math.max(0, Math.min(1, (x - a) / (b - a)))
	return k * k * (3 - 2 * k)
}

export class AimLayer extends PoseLayer {
	private readonly spine: BoneLike[]
	private readonly tail: BoneLike
	private readonly tip: BoneLike
	/** 目前補了多少（角色座標），放箭後慢慢歸零 */
	private readonly turn: any
	private readonly none: any
	private since = Infinity

	private constructor(
		private readonly THREE: any,
		root: any,
		bones: Record<string, BoneLike>,
		private readonly spec: AimSpec,
		private readonly gate: AimGate,
	) {
		super(
			root,
			spec.spine.map((n) => bones[n]),
		)
		this.spine = spec.spine.map((n) => bones[n])
		this.tail = bones[spec.tail]
		this.tip = bones[spec.tip]
		this.turn = new THREE.Quaternion()
		this.none = new THREE.Quaternion()
	}

	/** 骨架上缺了哪一根就回傳 null */
	static create(THREE: any, root: any, spec: AimSpec, gate: AimGate): AimLayer | null {
		const bones = bonesByName(root)
		return [...spec.spine, spec.tail, spec.tip].every((n) => bones[n])
			? new AimLayer(THREE, root, bones, spec, gate)
			: null
	}

	protected solve({ dt, aim }: PoseContext): void {
		const w = aim ? this.gate.weight() : 0
		if (w > 0) {
			this.since = 0
			// 轉動時箭尾也會跟著移，多算一次才會真的穿過目標
			const all = new this.THREE.Quaternion()
			for (let i = 0; i < 2; i++) {
				const more = this.miss(aim, i ? all : null)
				all.premultiply(more)
			}
			const angle = 2 * Math.acos(Math.min(1, Math.abs(all.w)))
			const most = (this.spec.limit * Math.PI) / 180
			this.turn.copy(this.none).slerp(all, w * Math.min(1, most / Math.max(angle, 1e-6)))
			const q = this.rootTurn()
			this.turn.premultiply(q.clone().invert()).multiply(q)
		} else this.since += dt
		const left = 1 - smooth(STAY, GONE, this.since)
		if (left <= 0) return
		const q = this.rootTurn()
		const world = this.none
			.clone()
			.slerp(this.turn, left)
			.premultiply(q)
			.multiply(q.clone().invert())
		this.apply(world)
	}

	private rootTurn(): any {
		return this.root.getWorldQuaternion(new this.THREE.Quaternion())
	}

	/** 還差多少才指著目標（世界座標的轉動）；already：先假設脊椎已經轉了這麼多 */
	private miss(aim: any, already: any): any {
		const { THREE } = this
		const at = (b: BoneLike) => new THREE.Vector3().setFromMatrixPosition(b.matrixWorld)
		const tail = at(this.tail)
		const tip = at(this.tip)
		if (already) {
			const pivot = at(this.spine[this.spine.length - 1])
			for (const p of [tail, tip]) p.sub(pivot).applyQuaternion(already).add(pivot)
		}
		const to = new THREE.Vector3(aim.x, aim.y, aim.z).sub(tail).normalize()
		return new THREE.Quaternion().setFromUnitVectors(tip.sub(tail).normalize(), to)
	}

	private apply(world: any): void {
		const { THREE } = this
		const share = this.none.clone().slerp(world, 1 / this.spine.length)
		for (const b of this.spine) {
			const parent = b.parent.getWorldQuaternion(new THREE.Quaternion())
			b.quaternion.premultiply(parent.clone().invert().multiply(share).multiply(parent))
			b.updateWorldMatrix(false, true)
		}
	}
}
