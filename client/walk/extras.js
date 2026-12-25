// 只在劇情裡出現的人：借敵人的模型與動作，不參加戰鬥，也擋不到路。
import * as THREE from 'three/webgpu'
import { frameHero } from '../game/wear/index.js'
import { castFrom } from '../gfx/cast.js'
import { inkModel } from '../gfx/ink.js'

export class Extras {
	list = []
	/** 現在看不看得到；模型還沒載入時就先記著 */
	shown = true
	/** cast：[{ file, tall, at: [x, y, z], turn, clip, lag }]，lag 讓每個人的動作錯開（秒） */
	constructor(root, cast, ink = { flat: 0.6, sat: 0.4, gain: 0.8, brush: 6, rim: 1.4 }) {
		Object.assign(this, { root, cast, ink })
	}
	async load(load) {
		const one = castFrom(load),
			got = await Promise.all(this.cast.map(({ file }) => one(file)))
		got.forEach((res, i) => {
			if (!res) return
			const { tall, at, turn, clip, lag = i * 0.4 } = this.cast[i]
			inkModel(res.scene, this.ink)
			const body = frameHero(THREE, res.scene, { keepOrigin: true }, tall),
				mixer = new THREE.AnimationMixer(res.scene),
				act = res.animations.find((c) => c.name === clip)
			res.scene.traverse((o) => o.isMesh && ((o.castShadow = true), (o.frustumCulled = false)))
			if (act) mixer.clipAction(act).play()
			mixer.setTime(lag)
			body.rotation.y = turn
			body.position.set(...at)
			this.root.add(body)
			this.list.push({ ...this.cast[i], body, mixer, act, clips: res.animations })
		})
		this.ready()
		this.show(this.shown)
	}
	/** 剛擺好的樣子 */
	ready() {}
	show(on = true) {
		this.shown = on
		for (const p of this.list) p.body.visible = on
	}
	hide() {
		this.show(false)
	}
	step(_t, dt) {
		for (const { body, mixer } of this.list) if (body.visible) mixer.update(dt)
	}
}
