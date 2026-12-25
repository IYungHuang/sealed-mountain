// 大廳裡的裝備欄：這位英雄拿得動的，按一下穿上、再按一下拿下來；能演化的多兩條路。
// 只產生畫面與要送出的動作，規則都問 src/rules/gear.ts。
import { GEAR, wearable } from '../../src/rules/gear.ts'

/** 下一段能走的路；沒有就是空的 */
export const branchesOf = (own) => GEAR[own.def].stages[own.path.length] ?? []
export const titleOf = (own) =>
	[GEAR[own.def].name, ...GEAR[own.def].taken(own.path).map((b) => b.name)].join('・')

/** 一排一個欄位 */
const SLOTS = [
	['weapon', '武器'],
	['armor', '護具'],
	['charm', '配件'],
]
export const picOf = (def) => `/ui/gear_${def}.png`

export class GearPicker {
	/** 演化不能反悔：按第一下只是舉手，按第二下才算 */
	armed = null
	/** 換了什麼要重畫 */
	key(hero, owned, worn, age) {
		return JSON.stringify([hero, owned.filter((o) => wearable(hero, o.def, age)), worn, this.armed])
	}
	/** age：場地的年代，容不下的不列出來 */
	html(hero, owned, worn = [], age) {
		const mine = owned.filter((o) => wearable(hero, o.def, age))
		if (!mine.length) return ''
		return SLOTS.map(([slot, label]) => [label, mine.filter((o) => GEAR[o.def].slot === slot)])
			.filter(([, list]) => list.length)
			.map(([label, list]) => this.row(label, list, worn))
			.join('')
	}
	row(label, list, worn) {
		return (
			`<div class="boss-gear" role="group" aria-label="${label}">` +
			list
				.map((o) => {
					const on = worn.some((w) => w.def === o.def)
					return (
						`<button type="button" data-gear="${o.def}" aria-pressed="${on}" class="boss-gear-item${on ? ' on' : ''}"><img src="${picOf(o.def)}" alt="" draggable="false"><span><b>${titleOf(o)}</b><small>${GEAR[o.def].gist}</small></span></button>` +
						branchesOf(o)
							.map((b) => {
								const sure = this.armed === o.def + '/' + b.id
								return `<button type="button" data-evolve="${o.def}/${b.id}" class="boss-gear-way${sure ? ' sure' : ''}"><b>${b.name}</b><span>${sure ? '不能反悔，再按一次' : b.gist}</span></button>`
							})
							.join('')
					)
				})
				.join('') +
			'</div>'
		)
	}
	/** 按到什麼就回傳要送出的 [動作, 內容]；只是舉手或沒按到是 null */
	press(el, worn = []) {
		const { gear, evolve } = el.dataset
		if (gear) {
			this.armed = null
			return ['wear', { gear: worn.some((w) => w.def === gear) ? null : gear }]
		}
		if (this.armed !== evolve) {
			this.armed = evolve
			return null
		}
		this.armed = null
		const [def, branch] = evolve.split('/')
		return ['evolve', { gear: def, branch }]
	}
}
