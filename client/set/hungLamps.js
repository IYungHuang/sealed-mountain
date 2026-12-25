// 會熄的提燈：規則的燈在哪裡亮，最近的那一盞就亮，同時把規則的光送進光池。
// 新的一間＝新的子類別，只給燈鉤的位置與燈的模型。
import { shakenAt } from '../game/impact.js'
import { levelOf, stepPools } from '../world/lamplight.js'
import { flames } from '../world/world.js'
import { Piece } from './piece.js'
import { Swing } from './sway.js'

export class HungLamps extends Piece {
	/** 規則的地形，燈從這裡來 */
	layouts = []
	/** 燈鉤：[{ x, z }] */
	hooks = []
	/** 火苗多高（舞台座標） */
	hang = 1.2
	/** 拿到燈的模型之後怎麼擺一盞：(hook) => Object3D */
	lantern(_kit) {
		return Promise.resolve(null)
	}
	id = 'lamps'
	later = true
	swings = []
	time = 0
	build(kit) {
		// 每一盞對到規則裡的哪一處光
		const all = this.layouts.flatMap((l) => l.lamps || [])
		this.lamps = this.hooks.map((h) => ({
			...h,
			light: all.reduce((a, b) =>
				Math.hypot(b.x - h.x, b.z - h.z) < Math.hypot(a.x - h.x, a.z - h.z) ? b : a,
			),
		}))
		this.fire = flames(
			this.hooks.map(({ x, z }) => ({ x, y: this.hang, z, w: 0, h: 0, gain: 0.9 })),
		)
		kit.stageRig.add(this.fire)
		return this.lantern(kit).then((one) => {
			if (!one) return
			for (const hook of this.hooks) {
				const hung = new Swing(one(hook))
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
