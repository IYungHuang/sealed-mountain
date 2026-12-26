// 一池會動的淺水，純數字：波依深度決定走多快、碰到池壁彈回來；水流帶著漣漪與白沫一起走，白沫自己慢慢消。
// 單位都是公尺與秒。畫面在 skin.js，落水在 falls.js；哪個場地都能用，給範圍、深度與水往哪流就好。

const G = 9.81
/** 一格一格算的時間（秒）；一幀最多補幾格，掉幀時寧可慢一點也不要炸開 */
const TICK = 1 / 60,
	MOST = 3

export class Shallows {
	/**
	 * box：[x0, z0, x1, z1]；cell：一格多大；depth：波速用的深度；
	 * calm：漣漪幾秒消掉六成；fizz：白沫幾秒消掉六成；
	 * flow(x, z)：水往哪流 [vx, vz]；inside(x, z)：是不是水
	 */
	constructor({
		box,
		cell = 0.18,
		depth = 0.35,
		calm = 1.6,
		fizz = 2.4,
		flow = () => [0, 0],
		inside = () => true,
	}) {
		const [x0, z0, x1, z1] = box
		this.box = box
		this.cols = Math.max(4, Math.round((x1 - x0) / cell))
		this.rows = Math.max(4, Math.round((z1 - z0) / cell))
		this.dx = (x1 - x0) / this.cols
		this.dz = (z1 - z0) / this.rows
		this.wave = G * depth
		// 顯式解法的上限：一格時間裡波不能跑過一格
		this.wave = Math.min(this.wave, 0.9 / (TICK ** 2 * (1 / this.dx ** 2 + 1 / this.dz ** 2)))
		this.keep = Math.exp(-TICK / calm)
		this.fade = Math.exp(-TICK / fizz)
		const n = this.cols * this.rows,
			grid = () => new Float32Array(n)
		/** 水面高低、上下的速度、白沫多寡；帶 2 的是輪流寫的那一份 */
		this.h = grid()
		this.h2 = grid()
		this.v = grid()
		this.foam = grid()
		this.foam2 = grid()
		this.vx = grid()
		this.vz = grid()
		this.wet = new Uint8Array(n)
		this.from = new Int32Array(n * 4)
		this.part = new Float32Array(n * 4)
		/** 水流剩幾成：水源關掉就跟著停 */
		this.pull = 1
		this.left = 0
		for (let j = 0, i = 0; j < this.rows; j++)
			for (let c = 0; c < this.cols; c++, i++) {
				const x = x0 + (c + 0.5) * this.dx,
					z = z0 + (j + 0.5) * this.dz
				this.wet[i] = inside(x, z) ? 1 : 0
				;[this.vx[i], this.vz[i]] = flow(x, z)
			}
	}
	/** 對 r 公尺內的每一格做一件事；w 是 1（中心）～0（邊），d 是離中心幾成 */
	around({ x, z }, r, act) {
		const { cols, rows, dx, dz } = this,
			[x0, z0] = this.box,
			c0 = Math.max(0, Math.floor((x - r - x0) / dx)),
			c1 = Math.min(cols - 1, Math.floor((x + r - x0) / dx)),
			j0 = Math.max(0, Math.floor((z - r - z0) / dz)),
			j1 = Math.min(rows - 1, Math.floor((z + r - z0) / dz))
		for (let j = j0; j <= j1; j++)
			for (let c = c0; c <= c1; c++) {
				const i = j * cols + c,
					d = Math.hypot(x0 + (c + 0.5) * dx - x, z0 + (j + 0.5) * dz - z) / r
				if (this.wet[i] && d < 1) act(i, (1 - d * d) ** 2, d)
			}
	}
	/** 有東西打進水裡：push 是往下壓的速度（公尺／秒，負的是往上頂），foam 是帶起多少白沫 */
	strike(at, { r = 0.4, push = 0.6, foam = 0 } = {}) {
		let down = 0
		this.around(at, r, (i, w) => {
			this.v[i] -= push * w
			down += push * w
			this.foam[i] = Math.min(1.4, this.foam[i] + foam * w)
		})
		// 被壓下去的水往外圈拱起來：總共還是那麼多水
		const rim = []
		this.around(at, r * 1.8, (i, _w, d) => d > 0.55 && rim.push(i))
		for (const i of rim) this.v[i] += down / rim.length
	}
	/** 往回追每一格的水上一刻在哪四格之間、各佔幾成。水流不變就不用重算 */
	trace() {
		if (this.traced !== undefined && Math.abs(this.traced - this.pull) < 0.02) return
		this.traced = this.pull
		const { cols, rows, dx, dz, pull, wet, from, part } = this
		for (let j = 0, i = 0; j < rows; j++)
			for (let c = 0; c < cols; c++, i++) {
				const a = Math.min(cols - 1.001, Math.max(0, c - (this.vx[i] * pull * TICK) / dx)),
					b = Math.min(rows - 1.001, Math.max(0, j - (this.vz[i] * pull * TICK) / dz)),
					p = Math.floor(a),
					q = Math.floor(b),
					s = a - p,
					t = b - q,
					k = q * cols + p,
					o = i * 4
				// 不是水的那幾格拿自己頂替
				from[o] = wet[k] ? k : i
				from[o + 1] = wet[k + 1] ? k + 1 : i
				from[o + 2] = wet[k + cols] ? k + cols : i
				from[o + 3] = wet[k + cols + 1] ? k + cols + 1 : i
				part[o] = (1 - s) * (1 - t)
				part[o + 1] = s * (1 - t)
				part[o + 2] = (1 - s) * t
				part[o + 3] = s * t
			}
	}
	tick() {
		const { cols, rows, h, v, wet, keep, fade } = this,
			kx = this.wave / this.dx ** 2,
			kz = this.wave / this.dz ** 2
		for (let j = 0, i = 0; j < rows; j++)
			for (let c = 0; c < cols; c++, i++) {
				if (!wet[i]) continue
				const me = h[i],
					// 池壁擋著的那一側當成一樣高，波就整個彈回來
					l = c && wet[i - 1] ? h[i - 1] : me,
					r = c < cols - 1 && wet[i + 1] ? h[i + 1] : me,
					u = j && wet[i - cols] ? h[i - cols] : me,
					d = j < rows - 1 && wet[i + cols] ? h[i + cols] : me
				v[i] = (v[i] + ((l + r - 2 * me) * kx + (u + d - 2 * me) * kz) * TICK) * keep
			}
		let sum = 0,
			n = 0
		for (let i = 0; i < h.length; i++)
			if (wet[i]) {
				h[i] = Math.max(-0.5, Math.min(0.5, h[i] + v[i] * TICK))
				sum += h[i]
				n++
			}
		// 靠著池壁打的那幾下會多出一點水，慢慢流掉
		const level = n ? (sum / n) * 0.02 : 0
		this.trace()
		const { h2, foam, foam2, from, part } = this
		for (let i = 0, o = 0; i < h.length; i++, o += 4) {
			if (!wet[i]) continue
			const a = from[o],
				b = from[o + 1],
				c = from[o + 2],
				d = from[o + 3],
				p = part[o],
				q = part[o + 1],
				r = part[o + 2],
				s = part[o + 3]
			h2[i] = h[a] * p + h[b] * q + h[c] * r + h[d] * s - level
			foam2[i] = (foam[a] * p + foam[b] * q + foam[c] * r + foam[d] * s) * fade
		}
		this.h = h2
		this.h2 = h
		this.foam = foam2
		this.foam2 = foam
	}
	/** 過了 s 秒；回傳水面有沒有變 */
	step(s) {
		this.left = Math.min(this.left + s, TICK * MOST)
		let moved = false
		while (this.left >= TICK) {
			this.left -= TICK
			this.tick()
			moved = true
		}
		return moved
	}
	/** 這裡的水面比平常高多少；浮在上面的東西用 */
	height({ x, z }) {
		const c = Math.floor((x - this.box[0]) / this.dx),
			j = Math.floor((z - this.box[1]) / this.dz)
		if (c < 0 || j < 0 || c >= this.cols || j >= this.rows) return null
		const i = j * this.cols + c
		return this.wet[i] ? this.h[i] : null
	}
}
