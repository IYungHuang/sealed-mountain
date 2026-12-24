// 固定數量的格子，分成幾區：畫面上每一塊東西佔一格，佔滿了就先拿正在消失的那一格。
export class Rack {
	/** bays：{ 區名: 幾格 } */
	constructor(bays) {
		this.slots = Object.entries(bays).flatMap(([bay, n]) =>
			Array.from({ length: n }, () => ({ bay, key: '', grow: 0, on: 0, live: false })),
		)
	}
	/** 這一區可以用的一格；真的全滿才是 undefined */
	free(bay) {
		const own = this.slots.filter((q) => q.bay === bay)
		return own.find((q) => !q.key) || own.find((q) => !q.live)
	}
}
