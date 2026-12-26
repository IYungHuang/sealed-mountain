// 水簾後面的東西：外頭的霧光從水後面透進來，擋在光前面的只剩一個影子——被水流拉扯、扭曲，動的時候後面拖著殘像。
// 給一張剪影圖（r 是輪廓，g 是上面的明暗）就能用；牠在哪、多近、眼睛睜多開由外面推。
import * as THREE from 'three/webgpu'
import { float, mix, positionLocal, smoothstep, texture, uniform, vec2, vec3 } from 'three/tsl'
import { cloud } from '../gfx/cloud.js'
import { fxTime } from '../gfx/fx.js'

export class Veil {
	/** 剪影中心在這片光的哪裡（公尺，以這片光的中心為原點） */
	at = uniform(new THREE.Vector2())
	/** 正在往哪邊動多快（公尺／秒）：殘像就拖在反方向 */
	drag = uniform(new THREE.Vector2())
	/** 離水多近 0～1：遠的淡、糊，近的黑、邊緣清楚 */
	near = uniform(0)
	/** 眼睛睜多開 0～1 */
	open = uniform(0)
	/** wide、tall：這片光多大；size：整張剪影圖寬幾公尺；eye：眼睛在圖上的位置（0～1，原點在左下）；
	 * light：外頭的霧光 */
	constructor({ wide, tall, size, eye, light = [0.3, 0.42, 0.47] }) {
		Object.assign(this, { wide, tall, size, eye, light })
		this.map = new THREE.Texture()
	}
	async wear(url) {
		const got = await new THREE.TextureLoader().loadAsync(url)
		this.map.image = got.image
		this.map.minFilter = THREE.LinearMipmapLinearFilter
		this.map.generateMipmaps = true
		this.map.needsUpdate = true
	}
	/** 圖上的一點，模糊 blur 階；圖的下緣是切斷的身體，往下一直延伸，其他三邊外面是空的 */
	read(q, blur) {
		const uv = q.div(this.size).add(0.5)
		return texture(this.map, vec2(uv.x, uv.y.max(0.03)))
			.level(blur)
			.rg.mul(uv.x.sub(0.5).abs().lessThan(0.49).select(1, 0))
			.mul(uv.y.lessThan(0.99).select(1, 0))
	}
	build() {
		const m = new THREE.MeshBasicNodeMaterial({ fog: false }),
			p = positionLocal.xy,
			// 水一股一股往下，看過去的東西跟著被左右推、上下拉長
			fall = vec2(p.x.mul(1.5), p.y.mul(0.16).add(fxTime.mul(0.9))),
			fine = vec2(p.x.mul(5.2), p.y.mul(0.42).add(fxTime.mul(2.1))),
			bend = vec2(
				cloud(fall).mul(0.42).add(cloud(fine).mul(0.13)),
				cloud(fall.add(7)).mul(0.5),
			).mul(mix(float(1.5), float(0.8), this.near)),
			q = p.sub(this.at).add(bend),
			blur = mix(float(4.6), float(1.6), this.near)
		// 殘像：同一個影子剛才在的地方，一個比一個淡
		let shade = this.read(q, blur).r,
			ghost = float(0)
		for (const [ago, k] of [
			[0.55, 0.5],
			[1.15, 0.3],
			[1.9, 0.18],
		])
			ghost = ghost.max(this.read(q.add(this.drag.mul(ago)), blur.add(0.8)).r.mul(k))
		const flesh = this.read(q, blur.sub(0.6).max(0)).g,
			body = shade.max(ghost).mul(mix(float(0.4), float(1), this.near)),
			mist = cloud(p.mul(0.16).add(fxTime.mul(0.03)))
				.mul(0.35)
				.add(0.85)
				.mul(
					smoothstep(-this.tall * 0.5, this.tall * 0.35, p.y)
						.mul(0.75)
						.add(0.3),
				),
			streak = cloud(fine).mul(0.16).add(0.92),
			back = vec3(...this.light)
				.mul(mist)
				.mul(streak),
			hide = vec3(0.012, 0.016, 0.02).add(vec3(0.02, 0.028, 0.033).mul(flesh).mul(this.near))
		// 眼睛：不是燈，是一塊濕的反光，跟著水晃
		const e = q.sub(vec2((this.eye[0] - 0.5) * this.size, (this.eye[1] - 0.5) * this.size)),
			lid = vec2(e.x, e.y.mul(1.9).div(this.open.max(0.02))).length(),
			big = this.size * 0.02,
			ball = lid.smoothstep(big, big * 0.7).mul(this.open.smoothstep(0.02, 0.2)),
			slit = e.x.abs().smoothstep(big * 0.1, big * 0.26)
		m.colorNode = mix(
			mix(back, hide, body),
			vec3(0.5, 0.42, 0.26).mul(slit.mul(0.9).add(0.1)),
			ball.mul(this.near),
		)
		const mesh = new THREE.Mesh(new THREE.PlaneGeometry(this.wide, this.tall), m)
		return mesh
	}
}
