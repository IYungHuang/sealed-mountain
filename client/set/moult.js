// 掉羽毛：聽場上的事件決定什麼時候掉、掉多少。羽毛說的是真的：散羽要落在哪裡，出手前那裡就先飄下幾根。
import { gale } from '../world/air.js'
import { PlumeMesh } from '../gfx/plumeMesh.js'
import { Piece } from './piece.js'
import { Plumes } from './plumes.js'

export class Moult extends Piece {
	later = true
	count = 240
	/** 魔王身上掉的多長（公尺） */
	big = [0.45, 0.95]
	/** 滿場同時最多吹多快（公尺／秒） */
	blow = 3.4
	/** 哪些招式出手前會先飄下羽毛 */
	omens = []
	constructor() {
		super()
		if (new.target === Moult) throw new Error('Moult 是抽象的')
	}
	/** 這裡的地面多高，沒有就 null */
	floorAt(_kit, _x, _z) {
		throw new Error('Moult.floorAt 要由子類別實作')
	}
	build(kit) {
		this.plumes = new Plumes({
			count: this.count,
			floorAt: (x, z) => this.floorAt(kit, x, z),
		})
		this.view = new PlumeMesh(this.count, kit.feather)
		kit.stageRig.add(this.view.mesh)
		// 別的零件（鳥群）也從這裡掉
		kit.moult = this
		this.view.draw(this.plumes.all)
	}
	shed(o) {
		this.plumes?.shed(o)
	}
	on(event) {
		const { plumes } = this
		if (!plumes) return
		if (event.type === 'shock') plumes.stir(event.at, event.power * 0.8, 6)
		if (event.type === 'gust') plumes.stir({ x: 0, z: 0 }, 0.9, 14)
		// 砍在身上：從傷口炸開一團
		if (event.type === 'struck')
			this.shed({
				at: event.at,
				n: Math.round(4 + 16 * Math.min(1.5, event.power)),
				spread: 0.7,
				kick: 2.6 + 1.6 * event.power,
				lift: 2.4,
				size: this.big,
			})
		// 倒下：從高處慢慢落滿整個井
		if (event.type === 'fallen')
			this.shed({
				at: { ...event.at, y: 7 },
				n: 90,
				spread: 6,
				kick: 0.2,
				lift: 0,
				size: this.big,
			})
	}
	/** 出手前在兩個可能的範圍上各飄下幾根，越接近越密；真的落下時只剩那一個，傾盆而下 */
	omen(dt, { move, a, b, burn = 0, hot, heroes }) {
		if (!this.omens.includes(move)) return
		const rate = hot ? 26 : burn > 0.25 ? 2 + 7 * burn : 0
		for (const shape of [...(a || []), ...((!hot && b) || [])]) {
			const at = shape.type === 'disc' ? shape : heroes?.[shape.uid]
			if (!at || Math.random() >= rate * dt) continue
			this.shed({
				at: { x: at.x, y: hot ? 4.5 : 5.5, z: at.z },
				spread: (shape.r || 1) * 0.9,
				kick: 0.1,
				lift: hot ? -5 : 0,
				// 說的是「會落在這裡」，不能被風吹偏
				heft: 0.95,
				size: this.big,
			})
		}
	}
	step(dv, scene) {
		const { plumes } = this
		if (!plumes) return
		const { x, y, z } = gale.value
		plumes.wind.x = x * y * this.blow
		plumes.wind.z = z * y * this.blow
		if (scene) this.omen(dv / 1000, scene)
		plumes.step(dv / 1000)
		this.view.draw(plumes.all)
	}
}
