// 通用角色碰撞體契約：離線產線（extras.colliders）與執行期（布料、換裝、穿模檢查）共用。
// 不綁死人形骨名：正反派、四足、龍或多肢角色只要在 GLB extras.colliders 寫入資料即可。
import { bonesByName, type BoneLike } from './layer.js'

export type ColliderGroup = 'body' | 'head' | 'limb' | 'weapon' | 'shield' | 'drape'

export interface ColliderSpec {
	/** 所屬骨頭名稱 */
	bone: string
	/** 膠囊終點骨頭（省略則為球體或使用 end 本地偏移） */
	to?: string
	/** 群組：用於避讓與碰撞過濾 */
	group: ColliderGroup
	/** 模型本地座標半徑（公尺） */
	radius: number
	/** 選填：相對於 bone 的本地起點偏移 */
	start?: readonly [number, number, number]
	/** 選填：相對於 to（或 bone）的本地終點偏移 */
	end?: readonly [number, number, number]
}

/** 執行期單一膠囊／球體碰撞體，每幀 update() 同步世界座標 */
export class CapsuleCollider {
	readonly p: any
	readonly q: any
	/** 目前世界半徑（含 root 縮放） */
	r: number
	private readonly tmp: any
	private readonly offA: any
	private readonly offB: any

	constructor(
		THREE: any,
		readonly spec: ColliderSpec,
		readonly boneA: BoneLike,
		readonly boneB: BoneLike | null,
		scale: number,
	) {
		this.p = new THREE.Vector3()
		this.q = new THREE.Vector3()
		this.tmp = new THREE.Vector3()
		this.offA = spec.start ? new THREE.Vector3(...spec.start) : null
		this.offB = spec.end ? new THREE.Vector3(...spec.end) : null
		this.r = spec.radius * scale
	}

	update(scale?: number): void {
		if (scale !== undefined) this.r = this.spec.radius * scale
		if (this.offA) this.p.copy(this.offA).applyMatrix4(this.boneA.matrixWorld)
		else this.p.setFromMatrixPosition(this.boneA.matrixWorld)
		const endBone = this.boneB || this.boneA
		if (this.offB) this.q.copy(this.offB).applyMatrix4(endBone.matrixWorld)
		else this.q.setFromMatrixPosition(endBone.matrixWorld)
	}

	/** 世界點 pt 在膠囊中心軸上的最近點，寫入 out */
	nearest(pt: any, out: any): any {
		out.subVectors(this.q, this.p)
		const l = out.lengthSq()
		const k = l > 1e-8 ? Math.max(0, Math.min(1, this.tmp.subVectors(pt, this.p).dot(out) / l)) : 0
		return out.multiplyScalar(k).add(this.p)
	}

	/** 帶號距離：負值代表穿透深度（公尺） */
	signedDistance(pt: any, out: any): number {
		this.nearest(pt, out)
		return pt.distanceTo(out) - this.r
	}
}

/** 舊 GLB 尚未寫入 extras.colliders 時，針對常見肢體骨對的退回定義 */
const FALLBACK_PAIRS: readonly (readonly [string, string | undefined, ColliderGroup, number])[] = [
	['Chest', 'Hips', 'body', 0.17],
	['Head', undefined, 'head', 0.12],
	['LeftUpperLeg', 'LeftLowerLeg', 'limb', 0.115],
	['RightUpperLeg', 'RightLowerLeg', 'limb', 0.115],
	['LeftLowerLeg', 'LeftFoot', 'limb', 0.095],
	['RightLowerLeg', 'RightFoot', 'limb', 0.095],
]

/** 從角色場景的 SkinnedMesh 實測某段骨頭的外包半徑（85 百分位，避開極端飾品尖角） */
function measureBoneRadius(
	THREE: any,
	root: any,
	boneA: BoneLike,
	boneB: BoneLike | null,
	fallback: number,
	group: ColliderGroup,
): number {
	const invA = boneA.matrixWorld.clone().invert()
	const segEnd = boneB
		? new THREE.Vector3().setFromMatrixPosition(boneB.matrixWorld).applyMatrix4(invA)
		: new THREE.Vector3(0, 0, 0)
	const segLenSq = segEnd.lengthSq()
	const radii: number[] = []
	const along: number[] = []
	const p = new THREE.Vector3()
	const proj = new THREE.Vector3()
	root.traverse((o: any) => {
		if (!o.isSkinnedMesh || !o.skeleton) return
		const idxA = o.skeleton.bones.indexOf(boneA)
		if (idxA < 0) return
		const pos = o.geometry.attributes.position
		const si = o.geometry.attributes.skinIndex
		const sw = o.geometry.attributes.skinWeight
		if (!pos || !si || !sw) return
		const drape = new Set(
			o.skeleton.bones.flatMap((b: BoneLike, i: number) =>
				/^(Cape|Cloth)/.test(b.name) ? [i] : [],
			),
		)
		const step = Math.max(1, Math.floor(pos.count / 1200))
		for (let i = 0; i < pos.count; i += step) {
			let w = 0,
				cloth = 0
			for (let k = 0; k < 4; k++) {
				if (si.getComponent(i, k) === idxA) w += sw.getComponent(i, k)
				if (drape.has(si.getComponent(i, k))) cloth += sw.getComponent(i, k)
			}
			// 衣服不是身體，量進去腿會粗到把自己的下襬頂起來
			if (w < 0.5 || cloth > 0.02) continue
			p.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld).applyMatrix4(invA)
			let d: number
			if (segLenSq > 1e-6) {
				const t = Math.max(0, Math.min(1, p.dot(segEnd) / segLenSq))
				if (t > 0 && t < 1) along.push(t)
				proj.copy(segEnd).multiplyScalar(t)
				d = p.distanceTo(proj)
			} else {
				d = p.length()
			}
			if (d > 0.02 && d < 0.45) radii.push(d)
		}
	})
	if (radii.length < 12) return fallback
	// 四肢看得到的不到一半長：量到的是蓋在外面的衣服，不是腿（和 clearance.py 的 SEEN 同一條）
	along.sort((a, b) => a - b)
	const seen = (k: number) => along[Math.floor((along.length - 1) * k)] ?? 0
	if (group === 'limb' && seen(0.95) - seen(0.05) < 0.5) return fallback
	radii.sort((a, b) => a - b)
	const p85 = radii[Math.floor(radii.length * 0.85)]
	// 轉回未縮放的模型本地單位
	const scale = root.getWorldScale(new THREE.Vector3()).x || 1
	return Math.max(fallback * 0.85, Math.min(fallback * 1.45, p85 / scale))
}

/** 收集 root（含已掛載的裝備子節點）上的 extras.colliders，若無則對舊模型自動退回實測 */
export function readColliders(
	THREE: any,
	root: any,
	groups?: readonly ColliderGroup[],
): CapsuleCollider[] {
	root.updateWorldMatrix(true, true)
	const bones = bonesByName(root)
	const scale = root.getWorldScale(new THREE.Vector3()).x || 1
	const specs: ColliderSpec[] = []
	root.traverse((o: any) => {
		const list = o.userData?.colliders
		if (Array.isArray(list)) {
			for (const item of list) if (item && typeof item.bone === 'string') specs.push(item)
		}
	})
	if (!specs.length) {
		for (const [a, b, group, defR] of FALLBACK_PAIRS) {
			if (!bones[a] || (b && !bones[b])) continue
			const r = measureBoneRadius(THREE, root, bones[a], b ? bones[b] : null, defR, group)
			specs.push({ bone: a, to: b, group, radius: r })
		}
	}
	const allow = groups ? new Set(groups) : null
	const out: CapsuleCollider[] = []
	for (const s of specs) {
		if (allow && !allow.has(s.group)) continue
		const ba = bones[s.bone]
		const bb = s.to ? bones[s.to] : null
		if (!ba || (s.to && !bb)) continue
		const c = new CapsuleCollider(THREE, s, ba, bb, scale)
		c.update(scale)
		out.push(c)
	}
	return out
}
