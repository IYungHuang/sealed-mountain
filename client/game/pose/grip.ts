// 握法：這隻手抓著東西時，拳頭還能怎麼轉。新的武器多寫一個子類別或換參數，手腕那一層不用改。

export interface GripMath {
	Vector3: any
	Quaternion: any
}

export abstract class Grip {
	/**
	 * along：前臂在拳頭座標裡的方向（目前姿勢不轉拳頭時）；want：前臂實際來的方向。
	 * 都是握持骨座標的單位向量。把拳頭該轉的量寫進 out
	 */
	abstract turn(THREE: GripMath, along: any, want: any, out: any): void
}

/** 綁死的，例如盾牌 */
export class Fixed extends Grip {
	turn(_THREE: GripMath, _along: any, _want: any, out: any): void {
		out.identity()
	}
}

/** 空手：手腕自然彎一點，多出來的由手掌跟著前臂 */
export class Open extends Grip {
	constructor(private readonly ease = 25) {
		super()
	}
	turn(THREE: GripMath, along: any, want: any, out: any): void {
		const angle = along.angleTo(want)
		const ease = (this.ease * Math.PI) / 180
		const k = angle > ease ? (angle - ease) / angle : 0
		out.identity().slerp(new THREE.Quaternion().setFromUnitVectors(along, want), k)
	}
}

/** 握著一根柄：拳頭繞著柄轉，柄還能在掌心斜一點 */
export class Shaft extends Grip {
	/** axis：柄的方向（握持骨座標）；lean：最多斜幾度 */
	constructor(
		private readonly axis: readonly [number, number, number] = [0, 1, 0],
		private readonly lean = 22,
	) {
		super()
	}
	turn(THREE: GripMath, along: any, want: any, out: any): void {
		const axis = new THREE.Vector3(...this.axis).normalize()
		const flat = (v: any) => v.clone().addScaledVector(axis, -v.dot(axis))
		const a = flat(along)
		const b = flat(want)
		// 前臂快要和柄平行時，繞柄轉沒有意義，慢慢放掉
		const sure = Math.min(1, b.length() / 0.35)
		const spin = Math.atan2(a.clone().cross(b).dot(axis), a.dot(b)) * sure
		out.setFromAxisAngle(axis, spin)
		const now = along.clone().applyQuaternion(out)
		const left = now.angleTo(want)
		const lean = Math.min(1, (this.lean * Math.PI) / 180 / Math.max(left, 1e-6))
		const tilt = new THREE.Quaternion()
		tilt.slerp(new THREE.Quaternion().setFromUnitVectors(now, want), lean)
		out.premultiply(tilt)
	}
}
