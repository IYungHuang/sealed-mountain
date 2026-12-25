// 一副骨架的動作混合：Idle 自己播，其他動作由演出指定播到第幾秒，換動作時權重平滑過去。英雄與敵人共用。
import * as THREE from 'three/webgpu'
import { BossCine } from './core.js'

export function animRig(root, animations) {
	if (!animations || !animations.length || !THREE.AnimationMixer) return null
	const mixer = new THREE.AnimationMixer(root)
	const actions = {},
		weights = {}
	for (const clip of animations) {
		const act = mixer.clipAction(clip)
		act.play()
		act.setEffectiveWeight(clip.name === 'Idle' ? 1 : 0)
		// 除了 Idle，其餘 clip 都由演出時間軸直接指定時間（命中幀才能對準判定）
		if (clip.name !== 'Idle') act.paused = true
		actions[clip.name] = act
		weights[clip.name] = clip.name === 'Idle' ? 1 : 0
	}
	let want = 'Idle',
		wantSnap = false,
		wantSoft = false
	return {
		mixer,
		/** soft：換起手式時慢慢轉過去 */
		drive(name, time, snap, soft) {
			const alias = name && !actions[name] ? BossCine.CLIP_FALLBACK[name] : name
			want = alias && actions[alias] ? alias : 'Idle'
			wantSnap = !!snap
			wantSoft = !!soft
			if (want !== 'Idle') actions[want].time = Math.min(time, actions[want].getClip().duration)
		},
		/** 這些動作現在佔多少（0～1） */
		share(names) {
			return Math.min(
				1,
				names.reduce((sum, n) => sum + (weights[n] || 0), 0),
			)
		},
		/** 權重用真實時間收斂，頓幀當下也會貼到命中姿勢 */
		blend(realDt) {
			const k = wantSnap ? 1 : 1 - Math.exp(-realDt * (wantSoft ? 9 : 20))
			for (const n in actions) {
				weights[n] += ((n === want ? 1 : 0) - weights[n]) * k
				actions[n].setEffectiveWeight(weights[n])
			}
		},
	}
}
