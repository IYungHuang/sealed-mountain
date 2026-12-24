// 手腕：動作檔只管武器在哪、手肘大概在哪；拳頭怎麼握、前臂怎麼扭由這裡解。
// 武器的位置和方向一概不動。放在拉弓之後、布料之前。
import { type Grip, Fixed, Open, Shaft } from './grip.js'
import { bonesByName, type BoneLike, type PoseContext, PoseLayer } from './layer.js'
import { Limb, type LimbSpec } from './limb.js'

export interface WristSpec extends LimbSpec {
	/** 握持骨：武器跟著它走 */
	hold: string
	/** 掛在握持骨底下、可以自己轉的拳頭 */
	fist: string
	/** 手腕在拳頭上的位置與朝向；模型裡沒有這根骨頭就照靜置姿勢量 */
	palm: string
	/** 由手肘往手腕，各分擔多少扭轉 */
	twist: readonly (readonly [string, number])[]
	grip: Grip
	/** 扣著弦的手：手肘已經由拉弓那一層擺好，按扣弦的程度讓位 */
	yields?: boolean
}

/** 目前有多少該讓給別層（0～1） */
export interface Yield {
	weight(): number
}

/** 手肘最多偏離動作檔幾度 */
const SWIVEL = 60
/** 扭轉有多少由整條前臂（手肘以下）承擔，剩下的才沿著前臂慢慢扭 */
const FOREARM = 0.34
/** 拳頭與手肘跟上新角度的時間（秒） */
const FOLLOW = 0.012
/** 肩膀最多往前送多少（模型單位） */
const SHRUG = 0.06
const ROUNDS = 6
/** 新的擺法至少要好這麼多才換（弧度） */
const SETTLE = 0.01
const RAD = Math.PI / 180

interface Hand {
	spec: WristSpec
	hold: BoneLike
	fist: BoneLike
	twist: { bone: BoneLike; share: number; rest: any }[]
	limb: Limb
	/** 拳頭座標裡：手腕的位置、前臂的方向 */
	wrist: any
	along: any
	/** 靜置時拳頭相對前臂的轉動 */
	fit: any
	rest: any
	/** 上一幀的結果 */
	spin: any
	swivel: number
	roll: number
}

export class WristLayer extends PoseLayer {
	private readonly hands: Hand[]
	private fresh = true

	private constructor(
		private readonly THREE: any,
		root: any,
		bones: Record<string, BoneLike>,
		specs: readonly WristSpec[],
		private readonly lead: Yield | null,
	) {
		super(
			root,
			specs
				.flatMap((s) => [s.upper, s.lower, s.fist, ...s.twist.map((t) => t[0])])
				.map((n) => bones[n]),
		)
		root.updateWorldMatrix(true, true)
		this.hands = specs.map((spec) => {
			const limb = new Limb(THREE, bones, spec)
			const fist = bones[spec.fist]
			const inverse = fist.matrixWorld.clone().invert()
			// 移植來的手自己標了手腕在哪、朝哪；沒有就照靜置姿勢量
			const palm = bones[spec.palm]
			const wrist = (
				palm ? this.v().setFromMatrixPosition(palm.matrixWorld) : limb.wrist(this.v())
			).applyMatrix4(inverse)
			const along = palm
				? this.v(0, 1, 0).transformDirection(palm.matrixWorld).transformDirection(inverse)
				: wrist.clone().sub(limb.elbow(this.v()).applyMatrix4(inverse)).normalize()
			return {
				spec,
				limb,
				fist,
				hold: bones[spec.hold],
				twist: spec.twist.map(([n, share]) => ({
					bone: bones[n],
					share,
					rest: bones[n].quaternion.clone(),
				})),
				wrist,
				along,
				fit: this.turnOf(limb.lower).invert().multiply(this.turnOf(fist)),
				rest: fist.quaternion.clone(),
				spin: this.q(),
				swivel: 0,
				roll: 0,
			}
		})
	}

	static create(
		THREE: any,
		root: any,
		specs: readonly WristSpec[],
		lead: Yield | null = null,
	): WristLayer | null {
		const bones = bonesByName(root)
		const has = specs.filter((s) =>
			[s.hold, s.fist, s.upper, s.lower, ...s.twist.map((t) => t[0])].every((n) => bones[n]),
		)
		return has.length ? new WristLayer(THREE, root, bones, has, lead) : null
	}

	protected solve({ dt }: PoseContext): void {
		// 頓幀時姿勢還會貼到命中的那一格，直接到位
		const k = this.fresh || dt <= 0 ? 1 : 1 - Math.exp(-dt / FOLLOW)
		this.fresh = false
		const lead = this.lead ? this.lead.weight() : 0
		for (const h of this.hands) this.place(h, k, h.spec.yields ? 1 - lead : 1)
	}

	/** 手腕彎了幾度、前臂扭了幾度、手腕離前臂末端多遠（世界單位），測試與除錯用 */
	measure(): { name: string; bend: number; twist: number; gap: number }[] {
		return this.hands.map((h) => {
			const fist = this.turnOf(h.fist)
			const elbow = h.limb.elbow(this.v())
			const end = h.limb.wrist(this.v())
			const way = end.clone().sub(elbow).normalize()
			return {
				name: h.spec.fist,
				bend: h.along.clone().applyQuaternion(fist).angleTo(way) / RAD,
				twist: h.roll / RAD,
				gap: end.distanceTo(h.wrist.clone().applyMatrix4(h.fist.matrixWorld)),
			}
		})
	}

	private place(h: Hand, k: number, free: number): void {
		const { limb, fist } = h
		const scale = this.root.getWorldScale(this.v()).x
		const shoulder = limb.shoulder(this.v())
		const pole = limb.elbow(this.v())
		const hold = this.turnOf(h.hold)
		const back = hold.clone().invert()
		const origin = this.v().setFromMatrixPosition(fist.matrixWorld)
		const lower = h.spec.lowerLength * scale
		const upper = limb.elbow(this.v()).distanceTo(shoulder)
		const reach = (upper + lower) * 0.998
		const wristAt = (spin: any) =>
			h.wrist
				.clone()
				.multiplyScalar(scale)
				.applyQuaternion(hold.clone().multiply(spin).multiply(h.rest))
				.add(origin)
		const along = h.along.clone().applyQuaternion(h.rest)
		/** 這樣擺，手腕要彎多少（弧度）；手肘偏離動作檔也算一點 */
		const cost = (turn: any, swing: number) => {
			const wrist = wristAt(turn)
			const elbow = this.elbowAt(shoulder, wrist, pole, swing, upper, lower)
			const come = along.clone().applyQuaternion(turn).applyQuaternion(hold)
			return wrist.sub(elbow).angleTo(come) + 0.12 * Math.abs(swing)
		}
		const spin = h.spin.clone()
		const goal = this.q()
		let swivel = h.swivel
		this.within(spin, wristAt, shoulder, reach)
		const best = { spin: spin.clone(), swivel, cost: cost(spin, swivel) - SETTLE }
		// 拳頭朝手肘轉、手肘往拳頭後面靠，輪流幾次就會對上；比現在好才換，靜止時才不會在兩個解之間跳
		for (let i = 0; i < ROUNDS; i++) {
			const wrist = wristAt(spin)
			const elbow = this.elbowAt(shoulder, wrist, pole, swivel, upper, lower)
			const want = wrist.clone().sub(elbow).normalize().applyQuaternion(back)
			h.spec.grip.turn(this.THREE, along, want, goal)
			spin.slerp(goal, 0.7)
			this.within(spin, wristAt, shoulder, reach)
			const at = wristAt(spin)
			const behind = along.clone().applyQuaternion(spin).applyQuaternion(hold)
			const to = this.swivelTo(shoulder, at, pole, at.clone().addScaledVector(behind, -lower))
			swivel += (to - swivel) * 0.7
			const now = cost(spin, swivel)
			if (now < best.cost) Object.assign(best, { spin: spin.clone(), swivel, cost: now })
		}
		spin.copy(best.spin)
		swivel = best.swivel
		h.spin.slerp(spin, k)
		this.within(h.spin, wristAt, shoulder, reach)
		h.swivel += (swivel - h.swivel) * k
		fist.quaternion.copy(h.spin).multiply(h.rest)
		fist.updateWorldMatrix(false, true)
		const wrist = wristAt(h.spin)
		// 伸直了還差一點，就把肩膀往前送
		const short = wrist.clone().sub(shoulder)
		const lack = short.length() - reach
		if (lack > 0) {
			const at = short.setLength(Math.min(lack, SHRUG * scale)).add(shoulder)
			limb.upper.position.copy(limb.upper.parent.worldToLocal(at.clone()))
			limb.upper.updateWorldMatrix(false, true)
			pole.add(at).sub(shoulder)
			shoulder.copy(at)
		}
		limb.solve(wrist, this.elbowAt(shoulder, wrist, pole, h.swivel * free, upper, lower))
		// 扭轉繞過半圈時接著上一幀的方向走，太多了才換邊
		let roll = this.rollOf(h)
		roll += Math.round((h.roll - roll) / (2 * Math.PI)) * 2 * Math.PI
		if (Math.abs(roll) > 215 * RAD) roll -= Math.sign(roll) * 2 * Math.PI
		h.roll = roll
		const y = this.v(0, 1, 0)
		const about = (angle: number) => this.q().setFromAxisAngle(y, angle)
		limb.lower.quaternion.multiply(about(roll * FOREARM))
		limb.lower.updateWorldMatrix(false, true)
		for (const t of h.twist) {
			t.bone.quaternion.copy(t.rest).multiply(about(roll * (1 - FOREARM) * t.share))
			t.bone.updateWorldMatrix(false, true)
		}
	}

	/** 手臂搆不到就少轉一點，手腕才不會脫開 */
	private within(spin: any, wristAt: (q: any) => any, shoulder: any, reach: number): void {
		if (wristAt(spin).distanceTo(shoulder) <= reach) return
		const none = this.q()
		let low = 0
		let high = 1
		for (let i = 0; i < 7; i++) {
			const mid = (low + high) / 2
			if (wristAt(none.clone().slerp(spin, mid)).distanceTo(shoulder) <= reach) low = mid
			else high = mid
		}
		spin.copy(none.slerp(spin.clone(), low))
	}

	/** 手肘的位置：從動作檔的方向繞「肩膀到手腕」轉 swivel */
	private elbowAt(
		shoulder: any,
		wrist: any,
		pole: any,
		swivel: number,
		upper: number,
		lower: number,
	): any {
		const line = wrist.clone().sub(shoulder)
		const len = Math.max(Math.abs(upper - lower) + 1e-4, Math.min(line.length(), upper + lower))
		line.normalize()
		const along = (upper * upper - lower * lower + len * len) / (2 * len)
		const out = Math.sqrt(Math.max(0, upper * upper - along * along))
		return this.side(shoulder, line, pole)
			.applyAxisAngle(line, swivel)
			.multiplyScalar(out)
			.addScaledVector(line, along)
			.add(shoulder)
	}

	private side(shoulder: any, line: any, to: any): any {
		const s = to.clone().sub(shoulder)
		s.addScaledVector(line, -s.dot(line))
		return s.lengthSq() < 1e-10 ? this.v(0, -1, 0).cross(line).normalize() : s.normalize()
	}

	/** 要讓手肘靠到 to，得轉多少；肩、腕、to 快成一線時不算數 */
	private swivelTo(shoulder: any, wrist: any, pole: any, to: any): number {
		const line = wrist.clone().sub(shoulder)
		const len = line.length()
		line.normalize()
		const from = this.side(shoulder, line, pole)
		const side = to.clone().sub(shoulder)
		side.addScaledVector(line, -side.dot(line))
		const sure = Math.min(1, side.length() / (0.25 * len))
		const angle = Math.atan2(from.clone().cross(side).dot(line), from.dot(side))
		return Math.max(-SWIVEL * RAD, Math.min(SWIVEL * RAD, angle)) * sure
	}

	/** 拳頭相對前臂，繞前臂轉了多少（弧度） */
	private rollOf(h: Hand): number {
		const lower = this.turnOf(h.limb.lower)
		const rel = lower.invert().multiply(this.turnOf(h.fist)).multiply(h.fit.clone().invert())
		// 前臂骨頭的本地 y 就是往手腕的方向：先把彎曲扣掉，剩下的就是扭轉
		const y = this.v(0, 1, 0)
		const swing = this.q().setFromUnitVectors(y, y.clone().applyQuaternion(rel))
		const twist = swing.invert().multiply(rel)
		const a = 2 * Math.atan2(twist.y, twist.w)
		return a > Math.PI ? a - 2 * Math.PI : a < -Math.PI ? a + 2 * Math.PI : a
	}

	private turnOf(b: BoneLike): any {
		return (b as any).getWorldQuaternion(this.q())
	}
	private v(x = 0, y = 0, z = 0): any {
		return new this.THREE.Vector3(x, y, z)
	}
	private q(): any {
		return new this.THREE.Quaternion()
	}
}

const hand = (
	side: 'Left' | 'Right',
	hold: string,
	lowerLength: number,
	grip: Grip,
	yields = false,
): WristSpec => ({
	hold,
	fist: 'Fist' + side[0],
	palm: 'Palm' + side[0],
	upper: side + 'UpperArm',
	lower: side + 'LowerArm',
	lowerLength,
	twist: [
		[`Twist${side[0]}1`, 0.5],
		[`Twist${side[0]}2`, 1],
	],
	grip,
	yields,
})

/** 依英雄編號：騎士、法師、弓手、聖騎士。長度與 tools/rigging 的骨架一致 */
export const HERO_WRISTS: readonly (readonly WristSpec[])[] = [
	[hand('Left', 'Weapon', 0.2738, new Shaft()), hand('Right', 'Weapon', 0.277, new Shaft())],
	[hand('Left', 'HandL', 0.2607, new Open()), hand('Right', 'HandR', 0.2708, new Shaft())],
	[
		hand('Left', 'HandL', 0.3015, new Shaft([-0.942, 0, -0.336])),
		hand('Right', 'HandR', 0.3015, new Open(), true),
	],
	[hand('Left', 'HandL', 0.2665, new Fixed()), hand('Right', 'HandR', 0.2763, new Shaft())],
]
