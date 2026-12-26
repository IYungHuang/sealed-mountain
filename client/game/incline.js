// 石階與坡道：走在上面時腳有多高。形狀讀規則的 Link，跟梯子一樣從 base 到 y。
import { linkOf } from '../../src/rules/links.ts'

const same = (a, b) => Math.hypot(a.x - b.x, a.z - b.z) < 0.02

export class Incline {
	/** base、y：下面那一頭與平台各多高 */
	constructor(spec, base, y) {
		this.link = linkOf(spec)
		Object.assign(this, { foot: spec.foot, head: spec.head, base, y })
	}
	/** 從 a 到 b 正好走完它：1 往上、-1 往下、0 不是 */
	way(a, b) {
		if (same(a, this.foot) && same(b, this.head)) return 1
		return same(a, this.head) && same(b, this.foot) ? -1 : 0
	}
	/** 走到 k 時腳多高：踩在階面上，抬腳時順一點 */
	height(k, way) {
		const up = way > 0 ? k : 1 - k
		return this.base + (this.y - this.base) * (up + this.link.rise(up)) * 0.5
	}
}
/** lift(x, z)：地面多高 */
export const inclinesOf = (floor, lift) =>
	floor.flatMap((r) =>
		(r.links || []).map((l) => new Incline(l, lift(l.foot.x, l.foot.z), r.y ?? 0)),
	)
