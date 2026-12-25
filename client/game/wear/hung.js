// 掛在腰上的東西：骨頭帶著掛點走，本身靠慣性往下垂。掛點沿腰找到衣服表面，換了身體也不會陷進去。
import * as THREE from 'three/webgpu'
import { Dangle, hooksOn } from '../vessels.js'
import { Wearable } from './wearable.js'

const DOWN = new THREE.Vector3(0, -1, 0),
	UP = new THREE.Vector3(0, 1, 0)

export class Hung extends Wearable {
	/** part：{ node 檔案裡的節點, socket, size 放大幾倍 } */
	constructor(part) {
		super(part)
		this.dangle = new Dangle()
		this.mount = null
		this.hook = null
	}
	don(rig, root) {
		this.doff()
		// 一個檔裝了好幾件，只留這一件
		for (const o of [...root.children]) if (o.name !== this.part.node) root.remove(o)
		if (!root.children.length) throw new Error('沒有這一件掛件 ' + this.part.node)
		root.children[0].position.set(0, 0, 0)
		const { y, at } = rig.belt,
			skinned = []
		rig.root.traverse((o) => o.isSkinnedMesh && skinned.push(o))
		this.hook = hooksOn(skinned, { y, at: [at], drop: 0.24 })[0] ?? new THREE.Vector3(0, 0, 0.2)
		// 正面朝外
		this.facing = new THREE.Quaternion().setFromAxisAngle(UP, (-at * Math.PI) / 180)
		const mount = new THREE.Group()
		mount.name = 'wear_mount_' + this.part.socket
		mount.position.copy(this.hook)
		mount.scale.setScalar(this.part.size || 1)
		mount.add(root)
		rig.socket(this.part.socket).add(mount)
		this.rig = rig
		this.root = root
		this.mount = mount
		this.nodes = [mount]
		this.fade(this.opacity)
		this.sway(0)
	}
	doff() {
		this.mount = null
		super.doff()
	}
	/** 骨頭算完之後呼叫。dt 秒 */
	sway(dt) {
		const { mount, rig } = this
		if (!mount) return
		const bone = mount.parent
		bone.updateWorldMatrix(true, false)
		const at = this.hook.clone().applyMatrix4(bone.matrixWorld),
			body = rig.root.getWorldQuaternion(new THREE.Quaternion()),
			world = new THREE.Quaternion()
				.setFromUnitVectors(DOWN, this.dangle.step(at, dt))
				.multiply(body)
				.multiply(this.facing)
		mount.quaternion.copy(bone.getWorldQuaternion(new THREE.Quaternion()).invert().multiply(world))
	}
	react(event) {
		if (event?.type === 'sway') this.sway(event.dt)
		else super.react(event)
	}
}
