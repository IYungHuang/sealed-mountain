// 剝落：身上一塊塊的外殼，到了某個階段就掉下來。外殼是什麼（岩殼、鎧甲、樹皮）由角色的資料決定。
import { boxOf, Dropped, keepDrawn } from './dropped.js'
import { type BoneLike, bonesByName, type PoseContext, PoseLayer } from './layer.js'

/** 倒下時才掉的，階段寫這個 */
export const FALLEN = 99

export interface ShedPlan {
	/** 到第幾階段時掉 */
	phase: number
	/** 這塊骨頭算不算在內 */
	takes(bone: string): boolean
	/** 整件的東西（面罩、蓋子）：不碎，掉到地上躺著；不寫就是碎石，縮小消失 */
	readonly whole?: boolean
}
export interface ShedEvents {
	/** 有一塊鬆脫了；at 是世界座標 */
	onLoose?(at: { x: number; y: number; z: number }): void
	/** 整件的東西落地 */
	onLand?(at: { x: number; y: number; z: number }): void
}

/** 一塊從鬆脫到完全看不見要多久（秒） */
const FALL = 1.7
/** 同一階段的石塊不會同時掉：最晚的那塊晚多少（秒） */
const SPREAD = 1.3
const PULL = 11
const GONE = 1e-4
/** 整件的東西鬆脫後幾乎直直掉下來（公尺／秒） */
const STRAIGHT = 0.35

interface Plate {
	bone: BoneLike & { scale: any }
	phase: number
	delay: number
	drift: any
	spin: any
	/** 掉了多久；負的是還在等，Infinity 是早就沒了 */
	since: number
	loose: boolean
	/** 整件掉的才有：零件的盒子 */
	box: any
	dropped: Dropped | null
}

export class SheddingLayer extends PoseLayer {
	private phase = -1

	private constructor(
		private readonly THREE: any,
		root: any,
		private readonly plates: Plate[],
		private readonly events: ShedEvents,
	) {
		super(
			root,
			plates.map((p) => p.bone),
		)
	}
	/** 沒有外殼的模型回傳 null */
	static create(
		THREE: any,
		root: any,
		plans: readonly ShedPlan[],
		events: ShedEvents = {},
	): SheddingLayer | null {
		const bones = Object.values(bonesByName(root)) as Plate['bone'][]
		const plates = plans.flatMap((plan) =>
			bones
				.filter((b) => plan.takes(b.name))
				.map((bone, i, all) => {
					const a = i * 2.4
					return {
						bone,
						phase: plan.phase,
						delay: (((i * 7) % all.length) / all.length) * SPREAD,
						drift: new THREE.Vector3(Math.sin(a) * 1.6, 0.9 + (i % 3) * 0.5, 1.6 + (i % 4) * 0.5),
						spin: new THREE.Vector3(Math.cos(a), Math.sin(a * 1.7), Math.sin(a)).normalize(),
						since: -Infinity,
						loose: false,
						box: plan.whole ? boxOf(THREE, root, bone) : null,
						dropped: null,
					}
				}),
		)
		for (const p of plates) if (p.box) keepDrawn(root, p.bone)
		return plates.length ? new SheddingLayer(THREE, root, plates, events) : null
	}

	/** 換階段。第一次與倒退（重連、再戰）直接擺成該有的樣子，不演 */
	enter(phase: number): void {
		if (phase === this.phase) return
		const play = this.phase >= 0 && phase > this.phase
		for (const p of this.plates) {
			const off = phase >= p.phase
			if (play && off && p.phase > this.phase) p.since = -p.delay
			else if (!play) {
				p.since = off ? Infinity : -Infinity
				p.dropped = null
				p.loose = off
			}
		}
		this.phase = phase
	}
	/** 還掛在身上的有幾塊 */
	get worn(): number {
		return this.plates.filter((p) => p.since < 0).length
	}

	protected solve({ dt, floorY }: PoseContext): void {
		const { THREE } = this
		const at = new THREE.Vector3()
		const turn = new THREE.Quaternion()
		const up = new THREE.Quaternion()
		for (const p of this.plates) {
			p.since += dt
			if (p.since < 0) {
				p.bone.scale.setScalar(1)
				continue
			}
			if (!p.loose) {
				p.loose = true
				this.events.onLoose?.(at.setFromMatrixPosition((p.bone as any).matrixWorld))
			}
			if (p.box && p.since < Infinity) {
				if (!p.dropped) {
					at.copy(p.drift).setY(0).normalize().multiplyScalar(STRAIGHT)
					at.applyQuaternion(this.root.getWorldQuaternion(turn))
					p.dropped = new Dropped(THREE, p.bone, p.box, at.clone(), floorY, this.events.onLand)
				}
				p.dropped.step(dt)
				continue
			}
			if (p.since >= FALL) {
				p.bone.scale.setScalar(GONE)
				continue
			}
			// 先往外鬆開，再往下掉；快不見時縮小，免得插在地上
			const t = p.since
			at.copy(p.drift).multiplyScalar(t)
			at.y -= 0.5 * PULL * t * t
			at.applyQuaternion(this.root.getWorldQuaternion(turn))
			at.add(new THREE.Vector3().setFromMatrixPosition((p.bone as any).matrixWorld))
			p.bone.position.copy(p.bone.parent.worldToLocal(at))
			p.bone.quaternion.premultiply(up.setFromAxisAngle(p.spin, t * 2.6))
			p.bone.scale.setScalar(Math.max(GONE, Math.min(1, (FALL - t) / 0.35)))
		}
	}
}
