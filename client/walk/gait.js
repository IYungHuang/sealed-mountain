// 步態：照實際走了多遠推進走路與跑步的動作，腳才不會在地上滑。
import { Vector3 } from 'three/webgpu'

/** 一個循環走幾個腿長，與 tools/rigging/mocap 的 stride 一致 */
const PACES = {
	Walk: { legs: 2.095, sec: 31 / 30 },
	Run: { legs: 4.423, sec: 19 / 30 },
}
/** 站著、走、跑的分界（公尺／秒）；回來的門檻低一點，才不會在邊界抖 */
const STILL = 0.25
const RUNS = [2.7, 2.2]

/** 這副身體的腿有多長（世界尺寸） */
export function legOf(body) {
	body.updateWorldMatrix(true, true)
	const at = (name) => body.getObjectByName(name).getWorldPosition(new Vector3())
	const [hip, knee, foot] = ['LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot'].map(at)
	return hip.distanceTo(knee) + knee.distanceTo(foot)
}

export class Gait {
	phase = 0
	clip = 'Idle'
	constructor(anim, leg) {
		this.anim = anim
		this.leg = leg
	}
	/** speed：現在多快（公尺／秒）；回傳這一步踩下了幾隻腳 */
	step(dt, speed) {
		this.clip = speed < STILL ? 'Idle' : speed > RUNS[this.clip === 'Run' ? 1 : 0] ? 'Run' : 'Walk'
		const pace = PACES[this.clip]
		if (!pace) {
			this.anim.drive('Idle', 0, false, true)
			return 0
		}
		const before = Math.floor(this.phase * 2)
		this.phase += (speed * dt) / (pace.legs * this.leg)
		this.anim.drive(this.clip, (this.phase % 1) * pace.sec, false, true)
		return Math.floor(this.phase * 2) - before
	}
}
