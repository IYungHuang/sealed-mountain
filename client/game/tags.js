// 名牌不互相蓋住：站得近的時候，後面的往上讓。盒子以下緣中點定位。
/** boxes：[{ x, y（下緣）, w, h }]，直接改 y */
export function spreadTags(boxes) {
	const done = []
	for (const a of [...boxes].sort((p, q) => q.y - p.y)) {
		// 讓開一個可能又碰到另一個，由下往上看一輪就夠
		for (const o of done.sort((p, q) => q.y - p.y))
			if (Math.abs(o.x - a.x) < (o.w + a.w) / 2 && a.y > o.y - o.h && a.y - a.h < o.y)
				a.y = o.y - o.h
		done.push(a)
	}
	return boxes
}
