// 第 17 層孩子坑道的布景：踩平的岩盤、坑木、封牆上的石灰刻記、會熄的提燈。模型在 tools/world/build_cradle.py
import { CRADLE_LAYOUTS } from '../../src/rules/arenas/cradle.ts'
import { HungLamps } from './hungLamps.js'
import { DeckSkin, Piece } from './piece.js'
import { trinket, trinkets } from './trinkets.js'

const MODEL = 'cradle.glb'
const lay = (kit, res, name, material, shade = true) => {
	const m = res.scene.getObjectByName(name)
	if (!m) throw new Error(`${MODEL} 裡沒有「${name}」`)
	m.material = material
	m.castShadow = shade
	m.receiveShadow = true
	kit.stageRig.add(m)
	return m
}

export class CradleFloor extends DeckSkin {
	id = 'cradlefloor'
	later = true
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			for (const name of ['room', 'north', 'west', 'east']) lay(kit, res, name, kit.stone, false)
			lay(kit, res, 'crumbs', kit.stone)
		})
	}
}
export class CradleTimber extends Piece {
	id = 'cradletimber'
	later = true
	build(kit) {
		return kit.fetch(MODEL).then((res) => {
			if (!res) return
			lay(kit, res, 'props', kit.plank)
			for (const at of ['north', 'west', 'east']) lay(kit, res, 'chalk_' + at, kit.plank, false)
		})
	}
}

/** 掛在哪根樁上、火苗在哪：座標與 build_cradle.py 的矮樁一致 */
export class CradleLamps extends HungLamps {
	layouts = CRADLE_LAYOUTS
	hooks = [
		{ x: 0.61, z: -3.1 },
		{ x: -4.61, z: 4.9 },
		{ x: 4.61, z: 4.9 },
	]
	hang = 1.2
	lantern(kit) {
		return trinkets(kit).then(
			(res) => res && (({ x, z }) => trinket(res, ['lantern', x, this.hang - 0.2, z, 0.6])),
		)
	}
}
