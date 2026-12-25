// 一位英雄的骨架、掛點與身體遮蔽區域。呼叫方只問掛點與區域，不認得骨頭名稱。

export const SOCKET_NAMES = [
	'handL',
	'handR',
	'back',
	'waist',
	'head',
	'shoulderL',
	'shoulderR',
	'chest',
]

export class Rig {
	/**
	 * @param {any} root 載入後的模型
	 * @param {{ sockets: Record<string, string>, handBones?: Record<string, Record<string, string>>, belt?: { y: number, at: number }, bounds?: { min: number[], max: number[] } | null, keepOrigin?: boolean }} spec
	 */
	constructor(root, spec) {
		this.root = root
		this.sockets = spec.sockets || {}
		this.handBones = spec.handBones || {}
		this.bounds = spec.bounds || null
		this.keepOrigin = !!spec.keepOrigin
		/** 配件掛在腰的哪裡：高度（模型座標）與角度，0 是正前方、往自己的右手邊為正 */
		this.belt = spec.belt || { y: 1, at: 0 }
		this.bones = new Map()
		this.restPositions = new Map()
		this.skeleton = null
		this.zones = new Map()
		this.coverCounts = new Map()

		root.traverse((o) => {
			if (o.isBone) {
				this.bones.set(o.name, o)
				if (o.position && typeof o.position.clone === 'function')
					this.restPositions.set(o.name, o.position.clone())
			}
			if (o.isSkinnedMesh && o.skeleton && !this.skeleton) this.skeleton = o.skeleton
			if (o.isMesh) {
				const match = typeof o.name === 'string' ? /^zone_(.+)$/.exec(o.name) : null
				const zone = o.userData?.wearZone || (match && match[1])
				if (zone) {
					o.userData.wearZone = zone
					if (!this.zones.has(zone)) this.zones.set(zone, [])
					this.zones.get(zone).push(o)
				}
			}
		})
	}

	bone(name) {
		const b = this.bones.get(name)
		if (!b) throw new Error('沒有骨頭 ' + name)
		return b
	}

	has(name) {
		return this.bones.has(name)
	}

	/** 掛點上的骨頭；沒登記在 SOCKET_NAMES 的直接拒絕 */
	socket(name) {
		if (!SOCKET_NAMES.includes(name)) throw new Error('不認得的掛點 ' + name)
		const bone = this.sockets[name]
		return bone ? this.bone(bone) : this.root
	}

	/** 蓋住或露出身體區域（引用計數，多件同時蓋住同一區也不會提早露出） */
	cover(zones, on) {
		for (const zone of zones) {
			const next = Math.max(0, (this.coverCounts.get(zone) || 0) + (on ? 1 : -1))
			this.coverCounts.set(zone, next)
			const meshes = this.zones.get(zone)
			if (!meshes) continue
			for (const m of meshes) m.visible = next === 0
		}
	}

	isZoneVisible(zone) {
		return (this.coverCounts.get(zone) || 0) === 0
	}

	/** 依武器握距移動對應的拳頭骨頭（在握持骨本地座標） */
	setHands(socketName, seats) {
		const map = this.handBones[socketName]
		if (!map || !seats) return
		for (const [key, pos] of Object.entries(seats)) {
			const boneName = map[key]
			if (!boneName || !this.bones.has(boneName)) continue
			const b = this.bones.get(boneName)
			b.position.set(pos[0], pos[1], pos[2])
			b.updateWorldMatrix(false, true)
		}
	}

	/** 還原該掛點對應的拳頭骨頭靜置位置 */
	resetHands(socketName) {
		const map = this.handBones[socketName]
		if (!map) return
		for (const boneName of Object.values(map)) {
			const rest = this.restPositions.get(boneName)
			const b = this.bones.get(boneName)
			if (!rest || !b) continue
			b.position.copy(rest)
			b.updateWorldMatrix(false, true)
		}
	}
}

/** 金屬不要太亮、表面不要太滑；身體和身上每一件都要過這一道，才像同一套 */
export function temper(root) {
	root.traverse((obj) => {
		if (!obj.isMesh) return
		obj.castShadow = true
		obj.receiveShadow = true
		for (const m of [].concat(obj.material)) {
			if (!m) continue
			if (typeof m.metalness === 'number') m.metalness = Math.min(m.metalness, 0.42)
			if (typeof m.roughness === 'number') m.roughness = Math.max(m.roughness, 0.35)
			m.needsUpdate = true
		}
	})
	return root
}

/**
 * 把模型縮放、置中、放到腳底在 0。有參考外框就照它，
 * 換裝或拆裝後站位與縮放不會漂移。
 */
export function frameHero(THREE, root, spec = {}, targetHeight = 2.05) {
	root.updateMatrixWorld(true)
	const box = spec.bounds
		? new THREE.Box3(new THREE.Vector3(...spec.bounds.min), new THREE.Vector3(...spec.bounds.max))
		: new THREE.Box3().setFromObject(root)
	const size = new THREE.Vector3()
	const center = new THREE.Vector3()
	box.getSize(size)
	box.getCenter(center)
	if (spec.keepOrigin) {
		center.x = 0
		center.z = 0
	}
	const scale = targetHeight / Math.max(0.001, size.y)
	const wrap = new THREE.Group()
	root.position.set(-center.x * scale, -box.min.y * scale, -center.z * scale)
	root.scale.setScalar(scale)
	temper(root)
	wrap.add(root)
	return wrap
}
