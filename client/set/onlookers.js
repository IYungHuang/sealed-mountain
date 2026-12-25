// 在旁邊看的鳥群：接場上的事件（震動、塌陷、被叫下來打人），交給 Flock 決定怎麼飛，FlockMesh 畫出來。
// 哪一關有、停在哪裡由子類別的 roost 說。
import { FlockMesh } from '../gfx/flockMesh.js'
import { shy } from '../gfx/matter/shy.js'
import { Flock } from './flock.js'
import { Piece } from './piece.js'

export class Onlookers extends Piece {
	later = true
	model = ''
	/** 模型裡停著的有幾格、拍一次翅膀有幾格 */
	rest = 4
	beat = 12
	constructor() {
		super()
		if (new.target === Onlookers) throw new Error('Onlookers 是抽象的')
	}
	/** 交給 Flock 的 { perches, count, sky … } */
	roost(_kit) {
		throw new Error('Onlookers.roost 要由子類別實作')
	}
	/** 場地變了，哪些棲處不見了 */
	lost(_kit) {
		return () => false
	}
	/** 模型原本的材質 → 用在場上的材質 */
	skin(kit, material) {
		return shy(kit.feather ? kit.feather(material) : material, { near: 2.6, far: 5 })
	}
	build(kit) {
		return kit.fetch(this.model).then((res) => {
			let source = null
			res?.scene.traverse((o) => {
				if (o.isMesh) source ??= o
			})
			if (!source) return
			this.flock = new Flock({
				...this.roost(kit),
				onFlush: ({ count }) => kit.fx?.sound?.('flutter', count),
			})
			const n = this.flock.birds.length
			this.view = new FlockMesh(source, this.skin(kit, source.material), n)
			kit.stageRig.add(this.view.mesh)
			this.draw()
		})
	}
	on(event) {
		const { flock } = this
		if (!flock) return
		if (event.type === 'shock' && !event.step) flock.startle(event.at, event.power * 0.75)
		if (event.type === 'swarm') flock.mob(event)
		if (event.type === 'reshape') {
			flock.evict(this.lost(event.kit))
			flock.startle({ x: 0, z: 0 }, 1.2)
		}
	}
	step(dv) {
		if (!this.flock) return
		this.flock.step(dv / 1000)
		this.draw()
	}
	draw() {
		const { rest, beat, view } = this
		this.flock.birds.forEach((b, i) => {
			const f = b.flap * beat,
				a = Math.floor(f) % beat
			view.put(i, b, {
				rest: Math.floor(b.breath * rest) % rest,
				a: rest + a,
				b: rest + ((a + 1) % beat),
				k: f - Math.floor(f),
				open: b.wings,
			})
		})
		view.flush()
	}
}
