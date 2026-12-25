// 長管轉輪槍：雙手握著舉到眼前，放完一槍往上彈。沿用弓的動作檔，扣弦、拉滿、離手正好是舉槍、瞄準、擊發，
// 所以命中的時間與鏡頭都不必重排；這裡只決定兩隻手在哪裡、槍口朝哪。
import type { BowSpec } from './bow.js'
import { ARCHER_BOW } from './bow.js'
import { HandlingLayer } from './handling.js'
import { bonesByName, type BoneLike, type PoseContext } from './layer.js'
import { Limb } from './limb.js'

export interface GunSpec {
	/** 握持骨座標裡，槍口與槍背朝哪 */
	muzzle: readonly [number, number, number]
	top: readonly [number, number, number]
	/** 舉平、端低時握把在兩肩中點的哪裡：往左、往上、往前（模型單位） */
	raised: readonly [number, number, number]
	low: readonly [number, number, number]
	/** 扶著的那隻手在握把的哪裡：往左、往上、往前 */
	support: readonly [number, number, number]
	/** 端低時槍口往下幾度、擊發後往上彈幾度 */
	dip: number
	kick: number
}
export const LONG_GUN: GunSpec = {
	muzzle: [0, 1, 0],
	top: [-0.942, 0, -0.336],
	raised: [0.02, 0.05, 0.4],
	low: [0.02, -0.26, 0.3],
	support: [-0.055, -0.055, 0.01],
	dip: 32,
	kick: 24,
}

/** 手離弦這麼遠就算放開；弦拉開這麼多就算舉平（模型單位） */
const HELD = 0.03
const FULL = 0.24
/** 擊發後端著多久、多久之後完全放下（秒） */
const STAY = 0.28
const GONE = 0.62
/** 後座力每過這麼久剩三分之一左右（秒） */
const SETTLE = 0.11
const RAD = Math.PI / 180

const smooth = (a: number, b: number, x: number) => {
	const k = Math.max(0, Math.min(1, (x - a) / (b - a)))
	return k * k * (3 - 2 * k)
}

interface Hand {
	bone: BoneLike
	limb: Limb
	wrist: any
}

export class GunLayer extends HandlingLayer {
	private readonly gun: Hand
	private readonly aid: Hand
	private readonly string: BoneLike
	private readonly brace: number
	/** 握持骨的座標換到「槍口朝前、槍背朝上」 */
	private readonly fit: any
	private since = Infinity
	private jolt = 0
	private up = 0
	private armed = false
	/** 擊發前最後指著哪（角色座標）：離手後動作檔的手會垂下去，槍口不能跟著掉 */
	private readonly line: any

	private constructor(
		private readonly THREE: any,
		root: any,
		bones: Record<string, BoneLike>,
		bow: BowSpec,
		private readonly spec: GunSpec,
		/** 弦與箭：拿槍的時候藏起來 */
		private readonly rig: readonly any[],
	) {
		super(
			root,
			[bow.bowHand, bow.drawHand, bow.bowArm, bow.drawArm].flatMap((n) =>
				typeof n === 'string' ? [bones[n]] : [bones[n.upper], bones[n.lower]],
			),
		)
		root.updateWorldMatrix(true, true)
		const hand = (name: string, arm: BowSpec['bowArm']): Hand => {
			const bone = bones[name],
				limb = new Limb(THREE, bones, arm)
			return {
				bone,
				limb,
				wrist: limb.wrist(this.v()).applyMatrix4(bone.matrixWorld.clone().invert()),
			}
		}
		this.gun = hand(bow.bowHand, bow.bowArm)
		this.aid = hand(bow.drawHand, bow.drawArm)
		this.string = bones[bow.string]
		this.brace = this.string.position.length()
		this.line = this.v(0, 0, 1)
		this.fit = this.facing(this.v(...spec.muzzle), this.v(...spec.top)).invert()
	}

	static create(
		THREE: any,
		root: any,
		rig: readonly any[] = [],
		bow: BowSpec = ARCHER_BOW,
		spec: GunSpec = LONG_GUN,
	): GunLayer | null {
		const bones = bonesByName(root),
			need = [bow.bowHand, bow.drawHand, bow.string]
		for (const a of [bow.bowArm, bow.drawArm]) need.push(a.upper, a.lower)
		return need.every((n) => bones[n]) ? new GunLayer(THREE, root, bones, bow, spec, rig) : null
	}

	override take(on: boolean): void {
		for (const o of this.rig) o.visible = !on
		this.since = Infinity
		this.jolt = this.up = 0
		this.armed = false
	}

	/** 動作檔裡扣著弦、拉開多少 */
	private read(): { held: number; drawn: number } {
		const at = (b: BoneLike) => this.v().setFromMatrixPosition(b.matrixWorld),
			scale = this.root.getWorldScale(this.v()).x,
			nock = at(this.string)
		return {
			held: 1 - smooth(HELD * 0.4, HELD, at(this.aid.bone).distanceTo(nock) / scale),
			drawn: smooth(0.02, FULL, at(this.gun.bone).distanceTo(nock) / scale - this.brace),
		}
	}
	/** 兩手都在槍上的程度 */
	private get grip(): number {
		return 1 - smooth(STAY, GONE, this.since)
	}
	weight(): number {
		const { held, drawn } = this.read()
		return held * drawn
	}

	protected solve({ dt }: PoseContext): void {
		const { spec, gun, aid } = this,
			{ held, drawn } = this.read(),
			scale = this.root.getWorldScale(this.v()).x
		if (held > 0.5) {
			this.since = 0
			this.up = drawn
			this.armed = drawn > 0.6
		} else {
			// 弦離手的那一刻就是擊發
			if (this.armed) this.jolt = 1
			this.armed = false
			this.since += dt
		}
		const on = this.grip
		const kick = this.jolt
		this.jolt *= Math.exp(-dt / SETTLE)
		if (on <= 0) return

		const at = (b: BoneLike) => this.v().setFromMatrixPosition(b.matrixWorld),
			sky = this.v(0, 1, 0),
			turn = this.root.getWorldQuaternion(this.q())
		if (held > 0.5)
			this.line
				.copy(at(gun.bone).sub(at(this.string)).normalize())
				.applyQuaternion(turn.clone().invert())
		const way = this.line.clone().applyQuaternion(turn),
			level = this.facing(way, sky),
			mid = gun.limb.shoulder(this.v()).lerp(aid.limb.shoulder(this.v()), 0.5),
			spot = this.v(...spec.low).lerp(this.v(...spec.raised), this.up)
		spot.z -= 0.07 * kick
		spot.y += 0.05 * kick
		const grip = mid.clone().add(spot.multiplyScalar(scale).applyQuaternion(this.flat(way)))
		const tilt = (1 - this.up) * spec.dip - kick * spec.kick
		const aim = level.multiply(this.q().setFromAxisAngle(this.v(1, 0, 0), tilt * RAD))
		this.place(gun, grip, aim.clone().multiply(this.fit), on, mid, scale)
		const side = this.v(...spec.support)
			.multiplyScalar(scale)
			.applyQuaternion(aim)
			.add(grip)
		this.place(aid, side, aim.clone().multiply(this.fit), on, mid, scale)
	}

	/** 把手移過去，手肘往下、往外垂 */
	private place(h: Hand, to: any, turn: any, on: number, mid: any, scale: number): void {
		const was = this.v().setFromMatrixPosition(h.bone.matrixWorld),
			spin = (h.bone as any).getWorldQuaternion(this.q()).slerp(turn, on),
			parent = (h.bone.parent as any).getWorldQuaternion(this.q())
		h.bone.position.copy(h.bone.parent.worldToLocal(was.lerp(to, on)))
		h.bone.quaternion.copy(parent.invert().multiply(spin))
		h.bone.updateWorldMatrix(false, true)
		const shoulder = h.limb.shoulder(this.v()),
			out = shoulder.clone().sub(mid).setY(0).normalize()
		const elbow = shoulder.addScaledVector(out, 0.16 * scale)
		elbow.y -= 0.4 * scale
		h.limb.solve(
			h.wrist.clone().applyMatrix4(h.bone.matrixWorld),
			h.limb.elbow(this.v()).lerp(elbow, on),
		)
	}
	/** z 朝 way、y 盡量朝 up 的轉動 */
	private facing(way: any, up: any): any {
		const z = way.clone().normalize(),
			x = up.clone().cross(z).normalize(),
			y = z.clone().cross(x)
		return this.q().setFromRotationMatrix(new this.THREE.Matrix4().makeBasis(x, y, z))
	}
	private flat(way: any): any {
		return this.facing(way.clone().setY(0), this.v(0, 1, 0))
	}
	private v(x = 0, y = 0, z = 0): any {
		return new this.THREE.Vector3(x, y, z)
	}
	private q(): any {
		return new this.THREE.Quaternion()
	}
}
