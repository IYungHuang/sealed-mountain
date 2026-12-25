// 從上面那一層走過去的人影：只在那段劇情出現。身體與動作就是第 6 層的礦工與工頭。
import * as THREE from 'three/webgpu'
import { frameHero } from '../../../game/wear/index.js'
import { inkModel } from '../../../gfx/ink.js'

/** [模型, 多高, 晚幾秒出來, 隔多遠, 走多快] */
const FILE = [
	['foe_miner.glb', 1.95, 0, -50.6, 1.05],
	['foe_miner.glb', 1.85, 1.5, -51.3, 1.05],
	['boss_gaffer.glb', 2.95, 2.7, -52.3, 1.3],
]
const FROM = -11.4

export class PassersBy {
	list = []
	constructor(root, floor) {
		this.root = root
		this.floor = floor
	}
	async load(load) {
		const got = await Promise.all(FILE.map(([file]) => load(file)))
		got.forEach((res, i) => {
			if (!res) return
			const [, tall, late, z, pace] = FILE[i]
			inkModel(res.scene, { flat: 0.6, sat: 0.4, gain: 0.8, brush: 6, rim: 1.4 })
			const body = frameHero(THREE, res.scene, { keepOrigin: true }, tall),
				mixer = new THREE.AnimationMixer(res.scene),
				walk = res.animations.find((c) => c.name === 'Walk')
			res.scene.traverse((o) => o.isMesh && ((o.castShadow = true), (o.frustumCulled = false)))
			if (walk) mixer.clipAction(walk).play()
			mixer.setTime(i * 0.4)
			body.rotation.y = -Math.PI / 2
			body.position.set(FROM, this.floor, z)
			this.root.add(body)
			this.list.push({ body, mixer, late, pace })
		})
		this.hide()
	}
	show() {
		for (const p of this.list) p.body.visible = true
	}
	hide() {
		for (const p of this.list) p.body.visible = false
	}
	step(t, dt) {
		for (const { body, mixer, late, pace } of this.list) {
			body.position.x = FROM - Math.max(0, t - late + 0.9) * pace
			mixer.update(dt)
		}
	}
}
