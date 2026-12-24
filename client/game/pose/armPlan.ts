// 手臂的走法：每個動作裡，拳頭繞著握柄轉多少、手肘往哪擺。由 tools/arms/plan.ts 事先把整段動作一起算好，
// 所以會提早轉、慢慢轉；遊戲裡當成動作的一部分播放，動作交接時跟著一起混合。
import type { Grip } from './grip.js'
import type { BoneLike } from './layer.js'

/** 每格 4 個數字：拳頭的角度（弧度）、手肘的位置（上臂的父骨頭座標） */
export type ArmTrack = readonly number[]
export interface ArmPlan {
	/** 每秒幾格 */
	hz: number
	/** 動作名 → 拳頭骨名 → 走法 */
	clips: Readonly<Record<string, Readonly<Record<string, ArmTrack>>>>
}
export const STRIDE = 4

export interface PlannedArm {
	upper: string
	fist: string
	/** 手肘要去的位置：掛在上臂父骨頭底下的空節點 */
	pole: string
	grip: Grip
}

/** 掛上手肘節點，並把走法併進動作檔。要在建立動作混合器之前呼叫 */
export function planArms(
	THREE: any,
	root: any,
	clips: readonly any[],
	arms: readonly PlannedArm[],
	plan: ArmPlan,
): any[] {
	root.updateWorldMatrix(true, true)
	const rests = new Map<string, any>()
	for (const arm of arms) {
		const upper: BoneLike = root.getObjectByName(arm.upper)
		const pole = new THREE.Object3D()
		pole.name = arm.pole
		const lower = root.getObjectByName(arm.upper.replace('Upper', 'Lower'))
		pole.position.setFromMatrixPosition(lower.matrixWorld)
		upper.parent.worldToLocal(pole.position)
		upper.parent.add(pole)
		rests.set(arm.fist, root.getObjectByName(arm.fist).quaternion.clone())
	}
	return clips.map((clip) => {
		const tracks = plan.clips[clip.name]
		if (!tracks) return clip
		const own = clip.clone()
		for (const arm of arms) {
			const t = tracks[arm.fist]
			if (!t) continue
			const times: number[] = []
			const turns: number[] = []
			const poles: number[] = []
			const q = new THREE.Quaternion()
			for (let i = 0; i < t.length; i += STRIDE) {
				times.push(i / STRIDE / plan.hz)
				arm.grip.at(THREE, t[i], q).multiply(rests.get(arm.fist)).toArray(turns, turns.length)
				poles.push(t[i + 1], t[i + 2], t[i + 3])
			}
			own.tracks.push(
				new THREE.QuaternionKeyframeTrack(`${arm.fist}.quaternion`, times, turns),
				new THREE.VectorKeyframeTrack(`${arm.pole}.position`, times, poles),
			)
		}
		return own
	})
}
