// 握法：這隻手抓著東西時，拳頭還能怎麼轉。新的武器多寫一個子類別或換參數，手腕那一層不用改。

export interface GripMath {
	Vector3: any
	Quaternion: any
}

export abstract class Grip {
	/** 事先規劃時要不要試不同的 angle */
	readonly spins: boolean = false
	/** 掌心裡那根柄的方向（握持骨座標）；空手或綁死的沒有 */
	axisOf(): readonly [number, number, number] | null {
		return null
	}
	/** 不轉拳頭時拇指朝哪（握持骨座標）；張著的手不管 */
	thumbOf(): readonly [number, number, number] | null {
		return null
	}
	/** 規劃好的轉法：拳頭在握持骨裡轉 angle（弧度） */
	at(_THREE: GripMath, _angle: number, out: any): any {
		return out.identity()
	}
	/**
	 * 在規劃好的轉法上再順著前臂修一點。
	 * along：不轉拳頭時前臂在握持骨裡的方向；want：前臂實際來的方向；turn：目前的轉法，直接改寫
	 */
	abstract settle(THREE: GripMath, along: any, want: any, turn: any): void
}

/** 綁死的，例如盾牌 */
export class Fixed extends Grip {
	settle(): void {}
}

/** 空手：手腕自然彎一點，多出來的由手掌跟著前臂 */
export class Open extends Grip {
	constructor(private readonly ease = 25) {
		super()
	}
	settle(THREE: GripMath, along: any, want: any, turn: any): void {
		const angle = along.angleTo(want)
		const ease = (this.ease * Math.PI) / 180
		const k = angle > ease ? (angle - ease) / angle : 0
		turn.identity().slerp(new THREE.Quaternion().setFromUnitVectors(along, want), k)
	}
}

/** 握著一根柄：拳頭繞著柄轉，柄還能在掌心斜一點 */
export class Shaft extends Grip {
	override readonly spins = true
	/** axis：柄的方向（握持骨座標）；lean：最多斜幾度；thumb：拇指朝 axis 那頭是 1，另一頭是 -1 */
	constructor(
		private readonly axis: readonly [number, number, number] = [0, 1, 0],
		private readonly lean = 22,
		private readonly thumb: 1 | -1 = 1,
	) {
		super()
	}
	override axisOf(): readonly [number, number, number] {
		return this.axis
	}
	override thumbOf(): readonly [number, number, number] {
		const [x, y, z] = this.axis
		return [x * this.thumb, y * this.thumb, z * this.thumb]
	}
	override at(THREE: GripMath, angle: number, out: any): any {
		return out.setFromAxisAngle(new THREE.Vector3(...this.axis).normalize(), angle)
	}
	settle(THREE: GripMath, along: any, want: any, turn: any): void {
		const now = along.clone().applyQuaternion(turn)
		const left = now.angleTo(want)
		const lean = Math.min(1, (this.lean * Math.PI) / 180 / Math.max(left, 1e-6))
		const tilt = new THREE.Quaternion()
		tilt.slerp(new THREE.Quaternion().setFromUnitVectors(now, want), lean)
		turn.premultiply(tilt)
	}
}
