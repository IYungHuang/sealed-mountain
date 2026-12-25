// 道具姿勢層：在動作檔、手腕與爬梯之後、布料之前，把手平順地帶到目標位置（嘴、胸口、靴子、武器或雙手扇）。
import { bonesByName, PoseLayer } from '../pose/layer.js'
import { elbowAt } from '../pose/wrist.js'

/**
 * 各英雄用來拿道具的手與武器骨頭定義（資料驅動，依英雄編號 0～3 索引）。
 * freeHand：平常空著拿道具的那隻手 ('left' | 'right')
 * stowOnFree：單手拿道具時需要暫時背起的武器索引（對應 HERO_STOWS[kind]）
 * clip：用道具時身體底下墊哪個動作，沒寫就用 Ward
 * weapon：武器在骨頭上的基準線段 [bone, baseY, tipY]（若穿著 wear 裝備則優先問 weapon()）
 */
export const HERO_ITEM_HANDS = [
	{
		freeHand: 'left',
		stowOnFree: [],
		weapon: ['Weapon', 0.14, 1.15],
	},
	{
		freeHand: 'left',
		stowOnFree: [],
		weapon: ['HandR', 0.08, 0.88],
	},
	{
		freeHand: 'right',
		stowOnFree: [0, 1],
		// 弓手的 Ward 是舉弓瞄準，用道具時改站著
		clip: 'Idle',
		weapon: ['HandL', -0.32, 0.46],
		weaponAxis: [-0.942, 0, -0.336],
	},
	{
		freeHand: 'right',
		// 盾也要收，不然整個人和手上的東西都被擋住
		stowOnFree: [0, 1],
		clip: 'Idle',
		stowOverride: {
			1: { at: [0.04, 0.24, -0.22], axis: [0, 1, 0], way: [-0.36, 0.93, 0] },
		},
		weapon: ['HandR', 0.08, 0.86],
	},
]

/** 取得英雄此刻的武器線段（世界座標 { base, tip }） */
export function weaponSegment(THREE, hero, kind) {
	const base = new THREE.Vector3()
	const tip = new THREE.Vector3()
	const worn = hero?.dresser?.weapon?.()
	if (worn && typeof worn.gripWorld === 'function' && typeof worn.tipWorld === 'function') {
		worn.gripWorld(base)
		worn.tipWorld(tip)
		if (base.distanceTo(tip) > 0.08) return { base, tip }
	}
	const spec = HERO_ITEM_HANDS[kind]?.weapon
	const axis = HERO_ITEM_HANDS[kind]?.weaponAxis || [0, 1, 0]
	const sk = hero?.skinned?.skeleton
	const bone = spec && sk ? sk.bones.find((b) => b.name === spec[0]) : null
	if (bone) {
		bone.updateWorldMatrix(true, false)
		base.set(axis[0] * spec[1], axis[1] * spec[1], axis[2] * spec[1]).applyMatrix4(bone.matrixWorld)
		tip.set(axis[0] * spec[2], axis[1] * spec[2], axis[2] * spec[2]).applyMatrix4(bone.matrixWorld)
		return { base, tip }
	}
	const root = hero?.group
	if (root) {
		const p = root.position
		base.set(p.x, p.y + 1.0, p.z + 0.35)
		tip.set(p.x, p.y + 1.75, p.z + 0.65)
		return { base, tip }
	}
	return { base: new THREE.Vector3(0, 1, 0), tip: new THREE.Vector3(0, 1.8, 0) }
}

export class ItemPoseLayer extends PoseLayer {
	constructor(THREE, root, bones, wrists, stows, kind, gate) {
		const armBones = wrists.bones()
		const stowBones = (stows || []).map((s) => bones[s.bone]).filter(Boolean)
		const extra = ['Spine', 'Chest', 'Head'].map((n) => bones[n]).filter(Boolean)
		super(root, [...new Set([...extra, ...stowBones, ...armBones])])
		this.THREE = THREE
		this.bones = bones
		this.wrists = wrists
		this.stows = (stows || [])
			.map((spec) => ({ spec, bone: bones[spec.bone] }))
			.filter((s) => s.bone)
		this.kind = kind
		this.gate = gate
		this.config = HERO_ITEM_HANDS[kind] || HERO_ITEM_HANDS[0]
		this.lastHandWorld = null
	}

	static create(THREE, root, wrists, stows, kind, gate) {
		const bones = bonesByName(root)
		return wrists && bones.Chest && bones.Spine
			? new ItemPoseLayer(THREE, root, bones, wrists, stows, kind, gate)
			: null
	}

	/** 取得指定左右手的世界座標位置，供道具網格緊貼手掌 */
	handWorld(side, out) {
		const arms = this.wrists.arms()
		const want = side === 'left' ? 'Left' : 'Right'
		const arm = arms.find((a) => a.spec.upper.startsWith(want))
		if (!arm) return null
		out.setFromMatrixPosition(arm.fist.matrixWorld)
		return out
	}

	solve(_ctx) {
		const goal = this.gate?.()
		if (!goal || !goal.weight || goal.weight <= 0.001) {
			this.lastHandWorld = null
			return
		}
		const w = Math.max(0, Math.min(1, goal.weight))
		const { root, bones } = this
		const facing = this.turnOf(root)
		const scale = root.getWorldScale(this.v()).x

		// 彎腰或抬頭（例如靴油抹腳、影灰撒地、喝茶微仰）
		if (goal.spinePitch) {
			const to = facing
				.clone()
				.multiply(this.q().setFromAxisAngle(this.v(1, 0, 0), goal.spinePitch))
			this.face(bones.Spine, this.turnOf(bones.Spine).slerp(to, w))
		}
		if (goal.headPitch && bones.Head) {
			const to = facing.clone().multiply(this.q().setFromAxisAngle(this.v(1, 0, 0), goal.headPitch))
			this.face(bones.Head, this.turnOf(bones.Head).slerp(to, w))
		}

		// 暫時背起會擋到道具的武器
		if (goal.stowAll) {
			this.applyStows(facing, scale, w, null)
		} else if (goal.stowIndices && goal.stowIndices.length) {
			this.applyStows(facing, scale, w, goal.stowIndices)
		}

		const arms = this.wrists.arms()
		if (goal.hand === 'both') {
			const left = arms.find((a) => a.spec.upper.startsWith('Left'))
			const right = arms.find((a) => a.spec.upper.startsWith('Right'))
			if (left && goal.leftTarget) {
				this.reachHand(left, goal.leftTarget, facing, scale, w, 1)
			}
			if (right && goal.rightTarget) {
				this.reachHand(right, goal.rightTarget, facing, scale, w, -1)
			}
			return
		}

		const want = goal.hand === 'right' ? 'Right' : 'Left'
		const arm = arms.find((a) => a.spec.upper.startsWith(want))
		if (arm && goal.target) {
			const side = want === 'Left' ? 1 : -1
			this.reachHand(arm, goal.target, facing, scale, w, side)
			if (!this.lastHandWorld) this.lastHandWorld = this.v()
			this.lastHandWorld.setFromMatrixPosition(arm.fist.matrixWorld)
		}
	}

	applyStows(facing, scale, k, onlyIndices) {
		const chest = this.v().setFromMatrixPosition(this.bones.Chest.matrixWorld)
		const overrides = this.config?.stowOverride
		this.stows.forEach(({ spec: baseSpec, bone }, idx) => {
			if (onlyIndices && !onlyIndices.includes(idx)) return
			const spec = overrides && overrides[idx] ? { ...baseSpec, ...overrides[idx] } : baseSpec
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
		})
	}

	reachHand(hand, targetPt, facing, scale, k, side) {
		const { limb, fist, rest } = hand
		const target = this.v(targetPt.x, targetPt.y, targetPt.z)
		// 限制在手臂實際搆得到的範圍內，避免拉斷手腕
		const maxReach = (hand.upper + hand.lower) * 0.96
		const toTarget = target.clone().sub(hand.shoulder)
		const dist = toTarget.length()
		if (dist > maxReach && dist > 1e-4) {
			target.copy(hand.shoulder).addScaledVector(toTarget, maxReach / dist)
		}

		// 手肘自然往外側偏下
		const pole = this.v(side * 0.72, -0.55, -0.18)
			.multiplyScalar(scale)
			.applyQuaternion(facing)
			.add(hand.shoulder)

		// 照 ClimbLayer.grab 疊代 3 次，讓拳頭與前臂末端對齊不脫開
		const wristTarget = this.v(0, -0.05, -0.06)
			.multiplyScalar(scale)
			.applyQuaternion(facing)
			.add(target)
		const turn = this.q()
		for (let i = 0; i < 3; i++) {
			const elbow = elbowAt(this.THREE, hand.shoulder, wristTarget, pole, hand.upper, hand.lower)
			const forearmDir = wristTarget.clone().sub(elbow).normalize()
			turn.setFromUnitVectors(hand.along, forearmDir)
			wristTarget.copy(hand.wrist).multiplyScalar(scale).applyQuaternion(turn).add(target)
		}

		// 若手腕超出臂展，拳頭一起往回拉，才不會在手腕留下縫隙
		const span = wristTarget.clone().sub(hand.shoulder)
		const len = span.length()
		if (len > maxReach && len > 1e-4) {
			const back = span.clone().multiplyScalar(maxReach / len - 1)
			wristTarget.add(back)
			target.add(back)
		}

		const curWrist = limb.wrist(this.v())
		const curElbow = limb.elbow(this.v())
		const curFist = this.v().setFromMatrixPosition(fist.matrixWorld)

		const nextFist = curFist.lerp(target, k)
		fist.position.copy(fist.parent.worldToLocal(nextFist))
		const nextTurn = this.turnOf(fist).slerp(turn.multiply(rest), k)
		this.face(fist, nextTurn)
		limb.solve(curWrist.lerp(wristTarget, k), curElbow.lerp(pole, k))
		this.wrists.untwist(hand.spec)
	}

	swing(out, way, axis, to) {
		const flat = (p) => p.addScaledVector(way, -p.dot(way)).normalize()
		const a = flat(this.v(axis[0], axis[1], axis[2]).applyQuaternion(out))
		const b = flat(to.clone())
		if (a.lengthSq() < 1e-6 || b.lengthSq() < 1e-6) return
		const angle = Math.atan2(a.clone().cross(b).dot(way), a.dot(b))
		out.premultiply(this.q().setFromAxisAngle(way, angle))
	}

	face(bone, turn) {
		bone.quaternion.copy(this.turnOf(bone.parent).invert().multiply(turn))
		bone.updateWorldMatrix(false, true)
	}

	turnOf(b) {
		return b.getWorldQuaternion(this.q())
	}

	v(x = 0, y = 0, z = 0) {
		return new this.THREE.Vector3(x, y, z)
	}

	q() {
		return new this.THREE.Quaternion()
	}
}
