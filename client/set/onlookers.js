// 在旁邊看的鳥群：接場上的事件（震動、塌陷、被叫下來打人），交給 Flock 決定怎麼飛，FlockMesh 畫出來。
// 哪一關有、停在哪裡由子類別的 roost 說。
import { eyeshine, makeLids } from '../gfx/eyeshine.js'
import { FlockEyes, FlockMesh } from '../gfx/flockMesh.js'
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
	/** 只看不下場的那一群，格式同 roost；沒有就 null */
	gallery(_kit) {
		return null
	}
	/** 停著的第一格裡左右眼的位置（模型座標）；null 是不發亮 */
	eyes = null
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
			const more = this.gallery(kit)
			this.crowd = more && new Flock({ seed: 23, ...more })
			this.kit = kit
			this.birds = [...this.flock.birds, ...(this.crowd?.birds || [])]
			this.view = new FlockMesh(source, this.skin(kit, source.material), this.birds.length)
			kit.stageRig.add(this.view.mesh)
			this.glower = kit.glower
			if (this.eyes && this.glower) {
				this.lids = makeLids()
				const socket = new FlockEyes(this.view, this.eyes)
				kit.stageRig.add(eyeshine(socket, { shine: this.glower.shine, lids: this.lids }))
			}
			this.draw()
		})
	}
	on(event) {
		const { flock } = this
		if (!flock) return
		if (event.type === 'shock' && !event.step) {
			flock.startle(event.at, event.power * 0.75)
			this.crowd?.startle(event.at, event.power * 0.5)
			// 重的一下，全場的眼睛一起閉上，再一隻隻睜開
			if (this.lids && event.power > 0.5) this.lids.since.value = 0
		}
		if (event.type === 'swarm') {
			flock.mob(event)
			if (this.lids) this.lids.all.value = 2.5
		}
		if (event.type === 'reshape') {
			flock.evict(this.lost(event.kit))
			flock.startle({ x: 0, z: 0 }, 1.2)
			this.crowd?.startle({ x: 0, z: 0 }, 0.8)
		}
	}
	step(dv) {
		if (!this.flock) return
		this.flock.step(dv / 1000)
		this.crowd?.step(dv / 1000)
		this.look(dv / 1000)
		this.moult()
		this.draw()
	}
	/** 從停著變成飛起來的那一刻，每隻掉一兩根 */
	moult() {
		const { moult } = this.kit
		for (const b of this.birds) {
			const still = !!b.mood.still
			if (moult && b.perched && !still)
				moult.shed({ at: b.at, n: Math.random() < 0.5 ? 2 : 1, spread: 0.3, kick: 1.1, lift: 0.8 })
			b.perched = still
		}
	}
	/** 眼皮跟著主敵的情緒走 */
	look(dt) {
		const { lids, glower } = this
		if (!lids) return
		const k = 1 - Math.exp(-dt * 2.5)
		lids.awake.value += (glower.watching - lids.awake.value) * k
		lids.steady.value += ((glower.late || glower.stage > 1 ? 1 : 0) - lids.steady.value) * k
		lids.since.value += dt
		lids.all.value = Math.max(0, lids.all.value - dt)
	}
	draw() {
		const { rest, beat, view } = this
		this.birds.forEach((b, i) => {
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
