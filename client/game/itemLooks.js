// 每一種道具用下去畫面上是什麼：光的顏色、往上飄多快、聲音。規則在 src/rules/items.ts
/** @type {Record<import('../../src/rules/items.ts').ItemId, { color: number, rise: number, sound: string }>} */
export const ITEM_LOOKS = {
	salve: { color: 0x7df0c0, rise: 2.4, sound: 'rally' },
	warmth: { color: 0xf0c48a, rise: 1.8, sound: 'rally' },
	pitch: { color: 0xff8a3a, rise: 2.8, sound: 'burn' },
	antidote: { color: 0xe8e2c4, rise: 2, sound: 'rally' },
	venom: { color: 0xb9c83e, rise: 1, sound: 'pour_poison' },
	shade: { color: 0xa79fb8, rise: 0.6, sound: 'toss' },
	moss: { color: 0x9db27a, rise: 1, sound: 'rally' },
	quill: { color: 0xdfe8f2, rise: 1.6, sound: 'rally' },
	crust: { color: 0xf1e6da, rise: 0.8, sound: 'ward' },
	tea: { color: 0xd98f56, rise: 2.2, sound: 'rally' },
	mortar: { color: 0xb3aea4, rise: 0.7, sound: 'ward' },
	lime: { color: 0xe9e3d4, rise: 0.5, sound: 'toss' },
	fan: { color: 0xc9d6d8, rise: 0.3, sound: 'fanned' },
	dubbin: { color: 0xc79a5e, rise: 0.8, sound: 'pour_oil' },
	clay: { color: 0xb08a68, rise: 0.4, sound: 'ward' },
	spore: { color: 0xb7a0d8, rise: 0.7, sound: 'toss' },
	frostSalt: { color: 0xc4f0ff, rise: 0.8, sound: 'frost' },
}
