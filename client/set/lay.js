/** 依序鋪布景。順序不能變：高度圖是照加入場景的順序蓋的 */
export function laySet(kit, pieces) {
	const later = []
	for (const piece of pieces) if (!piece.later) piece.build(kit)
	kit.relief.stamp(kit.THREE, kit.stageRig, kit.stageRig)
	const wall = new kit.THREE.Group()
	kit.stageRig.add(wall)
	kit.wall = wall
	for (const piece of pieces) {
		if (!piece.later) continue
		const wait = piece.build(kit)
		if (wait) later.push(wait)
	}
	return later
}
