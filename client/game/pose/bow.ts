// 拉弓：讓箭線通過下巴，扣弦手、手肘與箭落在同一條線上。任何骨架只要給一份 BowSpec 就能用。
// 動作檔仍決定何時搭箭、拉多滿、往哪瞄；這裡只修正手臂與弦的位置。
import type { AimSpec } from './aim.js'
import { HandlingLayer } from './handling.js'
import { bonesByName, type BoneLike, type PoseContext } from './layer.js'
import { Limb, type LimbSpec } from './limb.js'

export interface BowSpec {
	bowHand: string
	drawHand: string
	string: string
	arrow: string
	head: string
	bowArm: LimbSpec
	drawArm: LimbSpec
	/** 滿弦時扣弦點相對頭骨的位置（靜置姿勢、模型單位：x 往左、y 往上、z 往前） */
	anchor: readonly [number, number, number]
	/** 動作檔拉開這麼多就算滿弦 */
	fullDraw: number
	/** 未滿弦時，扣弦手在箭線上往前最多移多遠 */
	travel: number
}

export const ARCHER_BOW: BowSpec = {
	bowHand: 'HandL',
	drawHand: 'HandR',
	string: 'String',
	arrow: 'Arrow',
	head: 'Head',
	bowArm: { upper: 'LeftUpperArm', lower: 'LeftLowerArm', lowerLength: 0.3015 },
	drawArm: { upper: 'RightUpperArm', lower: 'RightLowerArm', lowerLength: 0.3015 },
	anchor: [-0.1, 0.01, 0.03],
	fullDraw: 0.34,
	travel: 0.3,
}

/** 弓的瞄準線：從弦指向握把 */
export const BOW_AIM: AimSpec = {
	spine: ['Spine', 'Chest'],
	tail: 'String',
	tip: 'HandL',
	limit: 42,
}

/** 手離開弦這麼遠就算放開（模型單位） */
const HELD = 0.03
/** 放箭後，修正量每過這麼久剩下三分之一左右（秒） */
const FOLLOW = 0.11

const smooth = (a: number, b: number, x: number) => {
	const k = Math.max(0, Math.min(1, (x - a) / (b - a)))
	return k * k * (3 - 2 * k)
}

interface Hand {
	bone: BoneLike
	limb: Limb
	/** 手腕在手骨座標中的位置 */
	wrist: any
	/** 這一幀的修正量（角色座標），放箭後慢慢歸零 */
	off: any
}

export class BowLayer extends HandlingLayer {
	private readonly bow: Hand
	private readonly draw: Hand
	private readonly string: BoneLike
	private readonly arrow: BoneLike
	private readonly head: BoneLike
	private readonly anchor: any
	private readonly brace: number
	private readonly V: () => any
	private readonly q: any

	private constructor(
		THREE: any,
		root: any,
		bones: Record<string, BoneLike>,
		private readonly spec: BowSpec,
	) {
		const names = [spec.bowHand, spec.drawHand, spec.string, spec.arrow]
		for (const a of [spec.bowArm, spec.drawArm]) names.push(a.upper, a.lower)
		super(
			root,
			names.map((n) => bones[n]),
		)
		this.V = () => new THREE.Vector3()
		this.q = new THREE.Quaternion()
		// 建構時模型還在靜置姿勢，從這裡量出固定的相對位置
		root.updateWorldMatrix(true, true)
		const hand = (name: string, arm: LimbSpec): Hand => {
			const bone = bones[name]
			const limb = new Limb(THREE, bones, arm)
			const wrist = limb.wrist(this.V()).applyMatrix4(bone.matrixWorld.clone().invert())
			return { bone, limb, wrist, off: this.V() }
		}
		this.bow = hand(spec.bowHand, spec.bowArm)
		this.draw = hand(spec.drawHand, spec.drawArm)
		this.string = bones[spec.string]
		this.arrow = bones[spec.arrow]
		this.head = bones[spec.head]
		this.brace = this.string.position.length()
		const m = this.head.matrixWorld
		const at = this.V().setFromMatrixPosition(m).applyMatrix4(root.matrixWorld.clone().invert())
		const [x, y, z] = spec.anchor
		at.x += x
		at.y += y
		at.z += z
		this.anchor = at.applyMatrix4(root.matrixWorld).applyMatrix4(m.clone().invert())
	}

	/** 骨架上沒有這把弓就回傳 null */
	static create(THREE: any, root: any, spec: BowSpec = ARCHER_BOW): BowLayer | null {
		const bones = bonesByName(root)
		const need = [spec.bowHand, spec.drawHand, spec.string, spec.arrow, spec.head]
		for (const a of [spec.bowArm, spec.drawArm]) need.push(a.upper, a.lower)
		return need.every((n) => bones[n]) ? new BowLayer(THREE, root, bones, spec) : null
	}

	/** 手扣著弦、弦拉開了才瞄準 */
	weight(): number {
		const at = (b: BoneLike) => this.V().setFromMatrixPosition(b.matrixWorld)
		const scale = this.root.getWorldScale(this.V()).x
		const nock = at(this.string)
		const held = 1 - smooth(HELD * 0.4, HELD, at(this.draw.bone).distanceTo(nock) / scale)
		return held * smooth(0.02, 0.24, at(this.bow.bone).distanceTo(nock) / scale - this.brace)
	}

	protected solve({ dt, captured = 0 }: PoseContext): void {
		const { V, spec, bow, draw } = this
		const scale = this.root.getWorldScale(V()).x
		const at = (b: BoneLike) => V().setFromMatrixPosition(b.matrixWorld)
		const grip = at(bow.bone)
		const hand = at(draw.bone)
		const nock = at(this.string)
		const elbow = draw.limb.elbow(V())
		const forward = grip.clone().sub(nock).normalize()
		const pulled = grip.distanceTo(nock) / scale - this.brace
		const held = 1 - smooth(HELD * 0.4, HELD, hand.distanceTo(nock) / scale)
		// 動捕的手臂本來就對，只黏弦；手工關鍵格的才需要搬
		const w = held * smooth(0.03, 0.12, pulled) * (1 - captured)

		const keep = Math.exp(-dt / FOLLOW)
		for (const h of [bow, draw]) h.off.multiplyScalar(keep)
		if (w > 0) {
			// 扣弦點：滿弦貼著下巴，沒拉滿就沿箭線往前
			const jaw = this.anchor.clone().applyMatrix4(this.head.matrixWorld)
			const full = jaw
				.clone()
				.addScaledVector(forward, (1 - smooth(0, spec.fullDraw, pulled)) * spec.travel * scale)
			// 持弓手：同一條線上，手臂幾乎伸直的地方
			const push = jaw.clone().addScaledVector(forward, this.extend(jaw, forward, scale))
			this.aimOffset(bow, push.sub(grip), w)
			this.aimOffset(draw, full.sub(hand), w)
		}
		if (bow.off.lengthSq() + draw.off.lengthSq() < 1e-6) {
			this.glue(held)
			return
		}
		const back = V()
			.copy(forward)
			.multiplyScalar(-0.4 * scale)
		this.place(bow, bow.limb.elbow(V()))
		// 扣弦時手肘往箭的正後方；放開後回到動作檔的手肘
		this.place(draw, elbow.lerp(at(draw.bone).add(this.world(draw.off)).add(back), w))
		if (w > 0) this.glue(held)
	}

	/** 弦與箭尾貼著扣弦手 */
	private glue(held: number): void {
		if (held <= 0) return
		const to = this.V().setFromMatrixPosition(this.draw.bone.matrixWorld)
		for (const b of [this.string, this.arrow]) {
			const p = this.V().setFromMatrixPosition(b.matrixWorld).lerp(to, held)
			b.position.copy(b.parent.worldToLocal(p))
			b.updateWorldMatrix(false, true)
		}
	}

	/** 從下巴沿箭線往前，持弓手搆得到的最遠處 */
	private extend(from: any, forward: any, scale: number): number {
		const { limb, wrist, bone } = this.bow
		// 換成手腕的路徑：手骨不轉，手腕與握把的相對位置固定
		const rel = wrist
			.clone()
			.applyMatrix4(bone.matrixWorld)
			.sub(this.V().setFromMatrixPosition(bone.matrixWorld))
		const s = limb.shoulder(this.V()).sub(from).sub(rel)
		const along = s.dot(forward)
		const off2 = Math.max(0, s.lengthSq() - along * along)
		const reach = limb.reach(scale) * 0.985
		return along + Math.sqrt(Math.max(0, reach * reach - off2))
	}

	/** 世界座標的修正量存成角色座標，角色轉身或移動時才不會甩開 */
	private aimOffset(h: Hand, world: any, w: number): void {
		this.root.getWorldQuaternion(this.q).invert()
		h.off.lerp(world.applyQuaternion(this.q), w)
	}
	private world(off: any): any {
		return off.clone().applyQuaternion(this.root.getWorldQuaternion(this.q))
	}

	private place(h: Hand, elbowTo: any): void {
		const p = this.V().setFromMatrixPosition(h.bone.matrixWorld).add(this.world(h.off))
		h.bone.position.copy(h.bone.parent.worldToLocal(p))
		h.bone.updateWorldMatrix(false, true)
		h.limb.solve(h.wrist.clone().applyMatrix4(h.bone.matrixWorld), elbowTo)
	}
}
