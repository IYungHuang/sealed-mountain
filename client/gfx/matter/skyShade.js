// 有東西從天上飛過：剪影擋在天光與地面之間，經過的地、牆、人身上、光柱裡都跟著暗。
// 不是貼在地上的一塊黑，是主光少了一塊。露天、或光從天上漏下來的場景才接（SkyBeam、leaking 的 over）。
import * as THREE from 'three/webgpu'
import { cos, float, sin, texture, uniform, vec2 } from 'three/tsl'

export class SkyShade {
	/** 影子中心落在哪（y = 0 的平面上） */
	at = uniform(new THREE.Vector2())
	/** 頭朝哪：0 是 -z，往 +x 為正 */
	turn = uniform(0)
	/** 剪影那張圖整個寬幾公尺 */
	size = uniform(1)
	/** 擋掉幾成的光；0 是沒有東西在上面 */
	depth = uniform(0)
	/** 邊緣多糊（貼圖的第幾層）：飛得越高越糊 */
	soft = uniform(2.6)
	/** 光每往下一公尺，水平偏多少：影子落在高牆上才會跟著光的方向斜 */
	slant = uniform(new THREE.Vector2())
	map = new THREE.Texture()
	/** 這一場有沒有天空：沒有的材質不必多算 */
	live = false
	/** 換一張剪影（r 是擋住多少，圖的上方是頭） */
	async wear(url) {
		this.live = true
		if (this.url === url) return
		this.url = url
		const got = await new THREE.TextureLoader().loadAsync(url)
		this.map.image = got.image
		this.map.generateMipmaps = true
		this.map.minFilter = THREE.LinearMipmapLinearFilter
		this.map.needsUpdate = true
	}
	/** 光從 from 往場中央照 */
	lean([x, y, z]) {
		this.slant.value.set(x / y, z / y)
	}
	/** 環境光剩幾成：天空被擋住一大塊，四周也跟著暗，但不會全黑（TSL 節點） */
	veil(p) {
		return this.live ? this.over(p).mul(0.76).add(0.24) : float(1)
	}
	/** p 這裡還有幾成的光（TSL 節點，0～1） */
	over(p) {
		const d = p.xz.sub(this.slant.mul(p.y)).sub(this.at),
			c = cos(this.turn),
			s = sin(this.turn),
			q = vec2(d.x.mul(c).add(d.y.mul(s)), d.y.mul(c).sub(d.x.mul(s))).div(this.size),
			inside = q.abs().lessThan(0.495),
			hidden = texture(this.map, vec2(q.x.add(0.5), float(0.5).sub(q.y))).level(this.soft).r
		return hidden.mul(inside.x.select(1, 0)).mul(inside.y.select(1, 0)).mul(this.depth).oneMinus()
	}
}

/** 天上只有一個，所有場景共用 */
export const skyShade = new SkyShade()
