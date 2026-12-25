// 硬的穿戴：直接掛在對應骨頭底下。自己帶握點、尖端與長度，分鏡與刀光改問它。
import { Wearable } from './wearable.js'

export class Held extends Wearable {
	constructor(part) {
		super(part)
		this.socket = part.socket
		this.grip = part.grip ? [...part.grip] : [0, 0, 0]
		this.tip = part.tip ? [...part.tip] : [0, 0, 0]
		this.seat = part.seat ? [...part.seat] : [0, 0, 0]
		this.turn = part.turn ? [...part.turn] : [0, 0, 0]
		this.hands = part.hands || null
		this.length =
			part.length ??
			Math.hypot(this.tip[0] - this.grip[0], this.tip[1] - this.grip[1], this.tip[2] - this.grip[2])
		this.mount = null
	}

	don(rig, root) {
		this.doff()
		const bone = rig.socket(this.socket)
		const MountCtor = root.constructor
		const mount = new MountCtor()
		mount.name = 'wear_mount_' + this.socket
		mount.position.set(this.seat[0], this.seat[1], this.seat[2])
		if (mount.rotation && typeof mount.rotation.set === 'function')
			mount.rotation.set(this.turn[0], this.turn[1], this.turn[2])

		root.position.set(-this.grip[0], -this.grip[1], -this.grip[2])
		if (root.rotation && typeof root.rotation.set === 'function') root.rotation.set(0, 0, 0)
		if (root.scale && typeof root.scale.setScalar === 'function') root.scale.setScalar(1)
		mount.add(root)
		bone.add(mount)

		this.rig = rig
		this.root = root
		this.mount = mount
		this.nodes = [mount]
		if (this.hands) rig.setHands(this.socket, this.hands)
		this.fade(this.opacity)
		rig.root.updateWorldMatrix(true, true)
	}

	doff() {
		if (this.rig && this.hands) this.rig.resetHands(this.socket)
		this.mount = null
		super.doff()
	}

	/** 尖端此刻在世界座標哪裡 */
	tipWorld(out) {
		if (!this.root) return out.set(0, 0, 0)
		this.rig?.root.updateWorldMatrix(true, true)
		if (!this.rig) this.root.updateWorldMatrix(true, false)
		out.set(this.tip[0], this.tip[1], this.tip[2])
		return this.root.localToWorld(out)
	}

	/** 握點此刻在世界座標哪裡 */
	gripWorld(out) {
		if (!this.root) return out.set(0, 0, 0)
		this.rig?.root.updateWorldMatrix(true, true)
		if (!this.rig) this.root.updateWorldMatrix(true, false)
		out.set(this.grip[0], this.grip[1], this.grip[2])
		return this.root.localToWorld(out)
	}
}
