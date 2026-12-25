// 殘影：與本人共用幾何，凍結當下的姿勢。身體、披風跟著骨架，劍與盾跟著掛點，各走一種 Piece。
import * as THREE from 'three/webgpu'
import { dress } from '../gfx/fx.js'

class Piece {
	constructor(src, mesh) {
		if (new.target === Piece) throw new Error('Piece 是抽象類別')
		this.src = src
		this.mesh = dress(mesh, 'ghost')
		mesh.castShadow = mesh.receiveShadow = false
		mesh.frustumCulled = false
		mesh.renderOrder = 18
	}
	freeze() {
		this.mesh.visible = this.src.visible
	}
	dispose() {
		this.mesh.material.dispose()
	}
}

/** 跟著骨架變形的：自己一份骨架，記下那一刻每根骨頭在哪 */
class Bent extends Piece {
	constructor(src) {
		super(src, new THREE.SkinnedMesh(src.geometry))
		const bones = new THREE.Skeleton(src.skeleton.bones, src.skeleton.boneInverses)
		bones.computeBoneTexture()
		// 不受之後的動作影響
		bones.update = () => {}
		this.mesh.bind(bones, src.bindMatrix)
	}
	freeze() {
		super.freeze()
		const sk = this.mesh.skeleton
		for (let b = 0; b < sk.bones.length; b++)
			M.multiplyMatrices(sk.bones[b].matrixWorld, sk.boneInverses[b]).toArray(
				sk.boneMatrices,
				b * 16,
			)
		sk.boneTexture.needsUpdate = true
	}
	dispose() {
		super.dispose()
		this.mesh.skeleton.dispose()
	}
}
const M = new THREE.Matrix4()

/** 硬的：只記位置 */
class Stiff extends Piece {
	constructor(src) {
		super(src, new THREE.Mesh(src.geometry))
		this.mesh.matrixAutoUpdate = false
	}
	freeze() {
		super.freeze()
		this.mesh.matrix.copy(this.src.matrixWorld)
		this.mesh.matrixWorldNeedsUpdate = true
	}
}

export class Afterimage extends THREE.Group {
	/** body：這個人此刻的模型，含身上穿的 */
	constructor(body, hero) {
		super()
		this.body = body
		this.pieces = []
		body.traverse((o) => {
			if (o.isMesh) this.pieces.push(o.isSkinnedMesh ? new Bent(o) : new Stiff(o))
		})
		for (const p of this.pieces) this.add(p.mesh)
		this.visible = false
		this.userData = { age: -1, life: 300, hero, a: 1 }
	}
	/** 停在這一刻。color：把顏色寫進去的函式 */
	freeze(paint) {
		this.body.updateWorldMatrix(true, true)
		for (const p of this.pieces) {
			p.freeze()
			paint(p.mesh.fx.uCol)
		}
		this.visible = true
	}
	set alpha(a) {
		for (const p of this.pieces) p.mesh.fx.uA.value = a
	}
	dispose() {
		for (const p of this.pieces) p.dispose()
	}
}
