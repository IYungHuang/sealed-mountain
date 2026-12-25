// 坐下來整理：身上的裝備（與大廳同一套）、袋子裡的東西。
import { ITEMS } from '../../src/rules/items.ts'
import { GearPicker } from '../game/gearPick.js'

export class KitPanel {
	picker = new GearPicker()
	open = false
	drawn = ''
	/** post(動作, 內容)；look()：{ hero, own, worn, bag, age } */
	constructor(el, { post, look }) {
		Object.assign(this, { el, post, look })
		el.addEventListener('click', (e) => {
			const b = e.target.closest('button')
			if (!b) return
			if (b.dataset.close !== undefined) return this.toggle(false)
			const todo = this.picker.press(b, look().worn)
			if (todo) post('tugboss/' + todo[0], todo[1])
			this.draw()
		})
	}
	toggle(open = !this.open) {
		this.open = open
		this.picker.armed = null
		this.el.classList.toggle('on', open)
		this.draw()
	}
	draw() {
		if (!this.open) return
		const { hero, own, worn, bag, age } = this.look(),
			items = Object.entries(bag).filter(([, n]) => n > 0),
			key = this.picker.key(hero, own, worn, age) + JSON.stringify(items)
		if (key === this.drawn) return
		this.drawn = key
		this.el.innerHTML =
			this.picker.html(hero, own, worn, age) +
			(items.length
				? `<ul class="walk-bag" aria-label="袋子">${items
						.map(
							([id, n]) =>
								`<li><img src="/ui/item_${id}.png" alt=""><b>${ITEMS[id].name}</b><i>${n}</i></li>`,
						)
						.join('')}</ul>`
				: '') +
			'<button type="button" class="btn" data-close>起身</button>'
	}
}
