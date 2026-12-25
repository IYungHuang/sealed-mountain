// 第 17 層孩子坑道的布景：踩平的岩盤、坑木、封牆上的石灰刻記、會熄的提燈。模型在 tools/world/build_cradle.py
import { CRADLE_LAYOUTS } from '../../src/rules/arenas/cradle.ts'
import { flames } from '../world/world.js'
import { levelOf, stepPools } from '../world/lamplight.js'
import { DeckSkin, Piece } from './piece.js'
import { trinket, trinkets } from './trinkets.js'
import { Swing } from './sway.js'
import { shakenAt } from '../game/impact.js'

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
const HOOKS = [
	{ x: 0.61, z: -3.1 },
	{ x: -4.61, z: 4.9 },
	{ x: 4.61, z: 4.9 },
]
const HANG = 1.2
/** 提燈：規則的燈在哪裡亮，最近的那一盞就亮。同時把規則的光送進光池 */
export class Lamps extends Piece {
	id = 'lamps'
	later = true
	swings = []
	time = 0
	build(kit) {
		// 每一盞對到規則裡的哪一處光
		const all = CRADLE_LAYOUTS.flatMap((l) => l.lamps || [])
		this.lamps = HOOKS.map((h) => ({
			...h,
			light: all.reduce((a, b) =>
				Math.hypot(b.x - h.x, b.z - h.z) < Math.hypot(a.x - h.x, a.z - h.z) ? b : a,
			),
		}))
		this.fire = flames(HOOKS.map(({ x, z }) => ({ x, y: HANG, z, w: 0, h: 0, gain: 0.9 })))
		kit.stageRig.add(this.fire)
		return trinkets(kit).then((res) => {
			if (!res) return
			for (const { x, z } of HOOKS) {
				const hung = new Swing(trinket(res, ['lantern', x, HANG - 0.2, z, 0.6]))
				this.swings.push(hung)
				kit.stageRig.add(hung.pivot)
			}
		})
	}
	on(event) {
		if (event.type !== 'shock') return
		for (const s of this.swings)
			s.kick(
				event.at,
				2.2 *
					shakenAt(
						event.power,
						Math.hypot(s.pivot.position.x - event.at.x, s.pivot.position.z - event.at.z),
						10,
					),
			)
	}
	step(dv, scene = {}) {
		this.time += dv / 1000
		stepPools(scene.lights || [], dv, this.time)
		for (const s of this.swings) s.step(dv)
		const size = this.fire?.geometry.getAttribute('aSize')
		if (!size) return
		this.lamps.forEach(({ light }, i) => {
			const k = levelOf(light)
			size.setXY(i, 0.34 * k, 0.5 * k)
		})
		size.needsUpdate = true
	}
}
