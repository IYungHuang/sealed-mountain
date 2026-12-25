// 整件掉下來的東西（面罩、蓋子、鉤子）：從身上鬆開、落地、躺平，之後身體怎麼動都留在原地。
// 骨頭的軸心多半不在零件中間，所以量零件自己的盒子：落地時最薄的那一面朝上。
import type { BoneLike } from './layer.js'

const PULL = 11
/** 落地後彈一下：多高（公尺）、多久（秒） */
const HOP = 0.05
const BOUNCE = 0.2

/** 會掉下來的零件離身體很遠還要看得到：不照身上的位置剔除 */
export function keepDrawn(root: any, bone: BoneLike): void {
	root.traverse((o: any) => {
		if (o.isSkinnedMesh && o.skeleton.bones.includes(bone)) o.frustumCulled = false
	})
}

/** 只跟著這根骨頭的頂點，在骨頭座標裡的盒子；沒有就回傳 null */
export function boxOf(THREE: any, root: any, bone: BoneLike): any {
	const box = new THREE.Box3()
	const at = new THREE.Vector3()
	root.traverse((o: any) => {
		const i = o.isSkinnedMesh ? o.skeleton.bones.indexOf(bone) : -1
		if (i < 0) return
		const { position, skinIndex, skinWeight } = o.geometry.attributes
		const into = o.skeleton.boneInverses[i].clone().multiply(o.bindMatrix)
		for (let v = 0; v < position.count; v++)
			for (let k = 0; k < 4; k++)
				if (skinIndex.getComponent(v, k) === i && skinWeight.getComponent(v, k) > 0.5)
					box.expandByPoint(at.fromBufferAttribute(position, v).applyMatrix4(into))
	})
	return box.isEmpty() ? null : box
}

export class Dropped {
	private readonly from: any
	private readonly first: any
	private readonly flat: any
	private readonly mid: any
	private readonly thin: number
	private readonly long: number
	private t = 0
	private landed = false

	/** drift：鬆開時往哪邊、多快（世界座標，公尺／秒）；floorY：地面的世界高度 */
	constructor(
		private readonly THREE: any,
		private readonly bone: any,
		box: any,
		private readonly drift: { x: number; z: number },
		private readonly floorY: number,
		private readonly onLand?: (at: any) => void,
	) {
		const size = new THREE.Vector3()
		const scale = bone.getWorldScale(new THREE.Vector3()).x
		this.first = bone.getWorldQuaternion(new THREE.Quaternion())
		this.mid = box.getCenter(new THREE.Vector3()).multiplyScalar(scale)
		box.getSize(size).multiplyScalar(scale)
		const axes = ['x', 'y', 'z'] as const
		const least = axes.reduce((a, b) => (size[b] < size[a] ? b : a))
		this.thin = size[least] / 2
		// 最薄的那一軸轉到朝上或朝下，看哪邊近
		const up = new THREE.Vector3()
		up[least] = 1
		up.applyQuaternion(this.first)
		const goal = new THREE.Vector3(0, up.y < 0 ? -1 : 1, 0)
		this.flat = new THREE.Quaternion().setFromUnitVectors(up, goal).multiply(this.first)
		this.from = this.mid
			.clone()
			.applyQuaternion(this.first)
			.add(bone.getWorldPosition(new THREE.Vector3()))
		this.long = Math.sqrt((2 * Math.max(0.01, this.from.y - this.floorY - this.thin)) / PULL)
	}
	/** 每幀把骨頭擺到它現在的地方 */
	step(dt: number): void {
		const { THREE, bone, long } = this
		this.t += dt
		const k = Math.min(1, this.t / long)
		const fell = this.t * PULL * 0.5 * this.t
		const at = new THREE.Vector3(
			this.from.x + this.drift.x * k * long,
			k < 1 ? this.from.y - fell : this.floorY + this.thin,
			this.from.z + this.drift.z * k * long,
		)
		if (k === 1) {
			if (!this.landed) {
				this.landed = true
				this.onLand?.(at)
			}
			const b = (this.t - long) / BOUNCE
			if (b < 1) at.y += HOP * 4 * b * (1 - b)
		}
		const turn = this.first.clone().slerp(this.flat, k)
		at.sub(this.mid.clone().applyQuaternion(turn))
		const parent = bone.parent
		bone.position.copy(parent.worldToLocal(at))
		bone.quaternion.copy(parent.getWorldQuaternion(new THREE.Quaternion()).invert()).multiply(turn)
		bone.scale.setScalar(1)
	}
}
