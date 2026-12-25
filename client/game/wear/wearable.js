// 穿戴在身上的一件：掛上、拆下、淡出、對事件反應。硬的與軟的各走子類別。

export class Wearable {
	constructor(part) {
		if (new.target === Wearable) throw new Error('Wearable 是抽象類別')
		this.part = part
		this.rig = null
		this.root = null
		this.nodes = []
		this.opacity = 1
	}

	/** 把載入好的模型掛上骨架 */
	don(_rig, _root) {
		throw new Error('Wearable.don 要由子類別實作')
	}

	doff() {
		for (const n of this.nodes) n.parent?.remove(n)
		this.rig = null
		this.root = null
		this.nodes = []
	}

	/** 0 看不見、1 全顯。只改點狀透明與可見度，不增減燈光、不切 castShadow */
	fade(opacity) {
		const clamped = Math.max(0, Math.min(1, opacity))
		this.opacity = clamped
		const on = clamped > 0.001
		for (const n of this.nodes) {
			n.visible = on
			n.traverse((o) => {
				if (!o.isMesh) return
				for (const m of [].concat(o.material)) {
					if (!m) continue
					m.alphaHash = true
					m.opacity = clamped
				}
			})
		}
	}

	/** 對戰鬥事件反應（出招發光等）。不增減燈光、不切 castShadow */
	react(event) {
		if (!event) return
		if (event.type === 'beat' && this.worn && typeof this.worn.step === 'function') {
			this.worn.step(event.dt, event.beat)
			return
		}
		if (event.type === 'flare') {
			for (const mesh of this.meshes()) {
				for (const m of [].concat(mesh.material)) {
					const f = m?.userData?.flare
					if (!f) continue
					if (event.crest !== undefined && f.crest) f.crest.value = event.crest
					if (event.lining !== undefined && f.lining) f.lining.value = event.lining
				}
			}
		}
	}

	meshes() {
		const out = []
		for (const n of this.nodes) n.traverse((o) => o.isMesh && out.push(o))
		return out
	}
}

/**
 * 把衣服上的 SkinnedMesh 綁到英雄的骨架上，建立獨立的 Skeleton，
 * 不會改動 heroRig.skeleton.bones。
 */
export function bindTo(heroRig, piece) {
	const bound = []
	const heroSkeleton = heroRig.skeleton
	const invByName = new Map()
	if (heroSkeleton) {
		heroSkeleton.bones.forEach((b, i) => {
			if (heroSkeleton.boneInverses[i]) invByName.set(b.name, heroSkeleton.boneInverses[i])
		})
	}
	piece.traverse((o) => {
		if (!o.isSkinnedMesh || !o.skeleton) return
		const bones = o.skeleton.bones.map((b) => heroRig.bones.get(b.name) || b)
		const inverses = o.skeleton.bones.map((b, i) => {
			const inv = invByName.get(b.name) || o.skeleton.boneInverses[i]
			return inv && typeof inv.clone === 'function' ? inv.clone() : inv
		})
		const SkeletonCtor = o.skeleton.constructor
		const fresh = new SkeletonCtor(bones, inverses)
		o.bind(fresh, o.bindMatrix.clone())
		bound.push(o)
	})
	return bound
}
