// 手腕：動作檔只管武器在哪；拳頭怎麼握、手肘往哪擺照 armPlan 的走法，這裡負責把手臂接好、分擔扭轉。
// 除了扭轉要接著上一格的方向，不記任何狀態。武器的位置和方向一概不動。放在拉弓之後、布料之前。
import type { PlannedArm } from './armPlan.js'
import { forearmTwist, segmentsApart } from './anatomy.js'
import { type Grip, Fixed, Open, Shaft } from './grip.js'
import { bonesByName, type BoneLike, type PoseContext, PoseLayer } from './layer.js'
import { Limb, type LimbSpec } from './limb.js'

export interface WristSpec extends LimbSpec, PlannedArm {
	upper: string
	/** 握持骨：武器跟著它走 */
	hold: string
	/** 掛在握持骨底下、可以自己轉的拳頭 */
	fist: string
	/** 手腕在拳頭上的位置與朝向；模型裡沒有這根骨頭就照靜置姿勢量 */
	palm: string
	/** 由手肘往手腕，各分擔多少扭轉 */
	twist: readonly (readonly [string, number])[]
	/** 扣著弦的手：手肘已經由拉弓那一層擺好，按扣弦的程度讓位 */
	yields?: boolean
}

/** 目前有多少該讓給別層（0～1） */
export interface Yield {
	weight(): number
}

/** 扭轉有多少由整條前臂（手肘以下）承擔，剩下的才沿著前臂慢慢扭 */
const FOREARM = 0.34
/** 扭轉換邊時每秒最多轉多少（弧度） */
const UNWIND = 30
/** 手肘每秒最多比原動作多走多遠（模型單位）。走法本身碰不到，只有動作交接時才會用上 */
const SWEEP = 4.5
/** 肩膀最多往前送多少（模型單位） */
const SHRUG = 0.06
/** 拳頭斜一點，手腕就動一點，手肘也跟著動：來回幾次就對上 */
const ROUNDS = 3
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
	/** 手肘要去的位置；沒有規劃走法就是 null，照動作檔 */
	pole: BoneLike | null
	/** 上一格扭了多少 */
	roll: number
	/** 上一格手肘相對肩膀的位置（模型座標）：解完的、動作檔原本的 */
	past: { elbow: any; raw: any }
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
				pole: root.getObjectByName(spec.pole) ?? null,
				roll: 0,
				past: { elbow: this.v(), raw: this.v() },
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
		const free = this.fresh || dt <= 0 ? Infinity : dt
		this.fresh = false
		const lead = this.lead ? this.lead.weight() : 0
		for (const h of this.hands) this.place(h, free, h.spec.yields ? 1 - lead : 1)
	}

	/** 這一層會動到的骨頭；接在後面的層改手臂時要一起還原 */
	bones(): BoneLike[] {
		return this.hands.flatMap((h) => [
			h.limb.upper,
			h.limb.lower,
			h.fist,
			...h.twist.map((t) => t.bone),
		])
	}
	/** 別的層重新擺過這隻手之後，把扭轉分給前臂。不記著，回到自己解的時候照原來的接 */
	untwist(spec: WristSpec): void {
		const h = this.hands.find((x) => x.spec === spec)!
		const kept = h.roll
		h.roll = 0
		this.shareTwist(h, Infinity)
		h.roll = kept
	}

	/** 規劃走法要用的幾何，都是世界座標（tools/arms/plan.ts） */
	arms() {
		return this.hands.map((h) => {
			const shoulder = h.limb.shoulder(this.v())
			const elbow = h.limb.elbow(this.v())
			return {
				spec: h.spec,
				limb: h.limb,
				fist: h.fist,
				/** 靜置時拳頭在握持骨裡的轉動 */
				rest: h.rest,
				shoulder,
				elbow,
				upper: elbow.distanceTo(shoulder),
				lower: h.spec.lowerLength * this.root.getWorldScale(this.v()).x,
				hold: this.turnOf(h.hold),
				origin: this.v().setFromMatrixPosition(h.fist.matrixWorld),
				/** 拳頭不轉時，握持骨座標裡手腕的位置與前臂的方向 */
				wrist: h.wrist.clone().applyQuaternion(h.rest),
				along: h.along.clone().applyQuaternion(h.rest),
				parent: h.limb.upper.parent,
				free: h.spec.yields && this.lead ? 1 - this.lead.weight() : 1,
			}
		})
	}

	/** 兩隻前臂的中心線靠多近（模型單位）；只有一隻手就是無限遠 */
	apart(): number {
		const [a, b] = this.hands.map((h) => [h.limb.elbow(this.v()), h.limb.wrist(this.v())])
		if (!b) return Infinity
		return segmentsApart(a[0], a[1], b[0], b[1]) / this.root.getWorldScale(this.v()).x
	}
	/** 手腕彎了幾度、前臂扭了幾度（turned 是解剖上的角度）、手腕離前臂末端多遠（世界單位），測試與除錯用 */
	measure(): { name: string; bend: number; twist: number; turned: number | null; gap: number }[] {
		return this.hands.map((h) => {
			const fist = this.turnOf(h.fist)
			const elbow = h.limb.elbow(this.v())
			const end = h.limb.wrist(this.v())
			const way = end.clone().sub(elbow).normalize()
			return {
				name: h.spec.fist,
				bend: h.along.clone().applyQuaternion(fist).angleTo(way) / RAD,
				twist: h.roll / RAD,
				turned: this.turned(h, fist),
				gap: end.distanceTo(h.wrist.clone().applyMatrix4(h.fist.matrixWorld)),
			}
		})
	}

	private turned(h: Hand, fist: any): number | null {
		const thumb = h.spec.grip.thumbOf()
		if (!thumb) return null
		const way = this.v(...thumb)
			.applyQuaternion(h.rest.clone().invert())
			.applyQuaternion(fist)
		const [shoulder, elbow] = [h.limb.shoulder(this.v()), h.limb.elbow(this.v())]
		return forearmTwist(shoulder, elbow, h.limb.wrist(this.v()), way, h.spec.fist === 'FistL')
	}
	private place(h: Hand, dt: number, free: number): void {
		const { limb, fist } = h
		const scale = this.root.getWorldScale(this.v()).x
		const shoulder = limb.shoulder(this.v())
		const pole = limb.elbow(this.v())
		const inside = this.turnOf(this.root).invert()
		const raw = pole.clone().sub(shoulder).applyQuaternion(inside).divideScalar(scale)
		const upper = pole.distanceTo(shoulder)
		const lower = h.spec.lowerLength * scale
		const reach = (upper + lower) * 0.998
		if (h.pole) pole.lerp(this.v().setFromMatrixPosition(h.pole.matrixWorld), free)
		const hold = this.turnOf(h.hold)
		const back = hold.clone().invert()
		const origin = this.v().setFromMatrixPosition(fist.matrixWorld)
		const wristAt = (turn: any) =>
			h.wrist
				.clone()
				.multiplyScalar(scale)
				.applyQuaternion(hold.clone().multiply(turn).multiply(h.rest))
				.add(origin)
		const along = h.along.clone().applyQuaternion(h.rest)
		/** 走法給的轉法，之後每一輪都從這裡修起 */
		const base = fist.quaternion.clone().multiply(h.rest.clone().invert())
		const turn = base.clone()
		this.within(turn, wristAt, shoulder, reach)
		for (let i = 0; i < ROUNDS; i++) {
			const wrist = wristAt(turn)
			const elbow = elbowAt(this.THREE, shoulder, wrist, pole, upper, lower)
			turn.copy(base)
			const want = wrist.sub(elbow).normalize().applyQuaternion(back)
			h.spec.grip.settle(this.THREE, along, want, turn)
			this.within(turn, wristAt, shoulder, reach)
		}
		fist.quaternion.copy(turn).multiply(h.rest)
		fist.updateWorldMatrix(false, true)
		const wrist = wristAt(turn)
		// 伸直了還差一點，就把肩膀往前送
		const short = wrist.clone().sub(shoulder)
		const lack = short.length() - reach
		if (lack > 0) {
			const at = short.setLength(Math.min(lack, SHRUG * scale)).add(shoulder)
			limb.upper.position.copy(limb.upper.parent.worldToLocal(at.clone()))
			limb.upper.updateWorldMatrix(false, true)
			pole.add(at).sub(shoulder)
		}
		const at = limb.shoulder(this.v())
		const most = (SWEEP * dt + raw.distanceTo(h.past.raw)) * scale
		const before = h.past.elbow
			.clone()
			.multiplyScalar(scale)
			.applyQuaternion(this.turnOf(this.root))
		this.sweep(
			at,
			wrist,
			before.add(at),
			pole,
			most,
			elbowAt(this.THREE, at, wrist, pole, upper, lower),
		)
		limb.solve(wrist, pole)
		h.past.raw.copy(raw)
		h.past.elbow.copy(limb.elbow(this.v()).sub(at).applyQuaternion(inside).divideScalar(scale))
		this.shareTwist(h, dt)
	}
	/** 前臂分擔拳頭的扭轉 */
	private shareTwist(h: Hand, dt: number): void {
		const { limb } = h
		// 扭轉繞過半圈時接著上一格的方向走，太多了才慢慢換邊
		let roll = this.rollOf(h)
		roll += Math.round((h.roll - roll) / (2 * Math.PI)) * 2 * Math.PI
		if (Math.abs(roll) > 215 * RAD) roll -= Math.sign(roll) * 2 * Math.PI
		h.roll += Math.max(-UNWIND * dt, Math.min(UNWIND * dt, roll - h.roll))
		const y = this.v(0, 1, 0)
		const about = (angle: number) => this.q().setFromAxisAngle(y, angle)
		limb.lower.quaternion.multiply(about(h.roll * FOREARM))
		limb.lower.updateWorldMatrix(false, true)
		for (const t of h.twist) {
			t.bone.quaternion.copy(t.rest).multiply(about(h.roll * (1 - FOREARM) * t.share))
			t.bone.updateWorldMatrix(false, true)
		}
	}

	/** 手肘一格走太遠：繞著「肩膀到手腕」轉過去，走到 most 為止。改寫 pole */
	private sweep(shoulder: any, wrist: any, from: any, pole: any, most: number, to: any): void {
		if (from.distanceTo(to) <= most) return
		const line = wrist.clone().sub(shoulder).normalize()
		const flat = (p: any) => {
			const d = p.clone().sub(shoulder)
			return d.addScaledVector(line, -d.dot(line))
		}
		const a = flat(from)
		const b = flat(to)
		if (a.lengthSq() < 1e-8 || b.lengthSq() < 1e-8) return
		const angle = Math.atan2(a.clone().cross(b).dot(line), a.dot(b))
		const step = Math.min(Math.abs(angle), most / b.length())
		pole.copy(a.applyAxisAngle(line, Math.sign(angle) * step).add(shoulder))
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

/** 上臂與前臂多長是固定的：手肘在哪個圓上由長度決定，pole 決定在圓的哪一側 */
export function elbowAt(
	THREE: any,
	shoulder: any,
	wrist: any,
	pole: any,
	upper: number,
	lower: number,
): any {
	const line = wrist.clone().sub(shoulder)
	const len = Math.max(Math.abs(upper - lower) + 1e-4, Math.min(line.length(), upper + lower))
	line.normalize()
	const along = (upper * upper - lower * lower + len * len) / (2 * len)
	const out = Math.sqrt(Math.max(0, upper * upper - along * along))
	const side = pole.clone().sub(shoulder)
	side.addScaledVector(line, -side.dot(line))
	if (side.lengthSq() < 1e-10) side.copy(new THREE.Vector3(0, -1, 0).cross(line))
	return side.setLength(out).addScaledVector(line, along).add(shoulder)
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
	pole: 'Pole' + side[0],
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
	// 劍柄的 +Y 朝劍尖，換上真人握法後兩手拇指皆朝護手／劍尖
	[
		hand('Left', 'Weapon', 0.2738, new Shaft([0, 1, 0], 22, 1)),
		hand('Right', 'Weapon', 0.277, new Shaft([0, 1, 0], 22, 1)),
	],
	[hand('Left', 'HandL', 0.2607, new Open()), hand('Right', 'HandR', 0.2708, new Shaft())],
	[
		hand('Left', 'HandL', 0.3015, new Shaft([-0.942, 0, -0.336])),
		hand('Right', 'HandR', 0.3015, new Open(), true),
	],
	[
		hand('Left', 'HandL', 0.2665, new Fixed()),
		hand('Right', 'HandR', 0.2763, new Shaft([0, 1, 0], 22, 1)),
	],
]
