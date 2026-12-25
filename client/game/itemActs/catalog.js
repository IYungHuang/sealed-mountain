// 全部 17 種道具的資料登記表（單一真相來源）。新增道具＝這裡多一筆資料。
import {
	ApplyBodyAct,
	AshDecoyAct,
	CoatWeaponAct,
	DrinkAct,
	FanAct,
	HurlAct,
} from './categories.js'

/** 道具 ID → ItemAct 實例（含原本 ITEM_LOOKS 的 color、rise、sound） */
export const ITEM_ACTS = {
	// ── 喝、吃 ──
	tea: new DrinkAct({ id: 'tea', color: 0xe6c88a, rise: 1.6, sound: 'ui', scale: 1.1 }),
	antidote: new DrinkAct({
		id: 'antidote',
		color: 0xd8ead2,
		rise: 1.6,
		sound: 'ui',
		scale: 1.12,
		tilt: -0.4,
	}),
	warmth: new DrinkAct({ id: 'warmth', color: 0xffa652, rise: 1.6, sound: 'ui', scale: 1.12 }),

	// ── 抹在身上 ──
	salve: new ApplyBodyAct({
		id: 'salve',
		zone: 'chest',
		color: 0x9be0a8,
		rise: 1.4,
		sound: 'ui',
		scale: 1.12,
	}),
	moss: new ApplyBodyAct({
		id: 'moss',
		zone: 'torso',
		color: 0xaad47a,
		rise: 1.2,
		sound: 'pour_wood',
		scale: 1.14,
	}),
	crust: new ApplyBodyAct({
		id: 'crust',
		zone: 'chest',
		color: 0xe8dfd6,
		rise: 0.2,
		sound: 'pour_ice',
		scale: 1.12,
	}),
	mortar: new ApplyBodyAct({
		id: 'mortar',
		zone: 'chest',
		color: 0xa6a39a,
		rise: 0.2,
		sound: 'break_clay',
		scale: 1.12,
	}),
	dubbin: new ApplyBodyAct({
		id: 'dubbin',
		zone: 'boots',
		color: 0xc29258,
		rise: 0.4,
		sound: 'ui',
		scale: 1.12,
	}),
	clay: new ApplyBodyAct({
		id: 'clay',
		zone: 'torso',
		color: 0xb08062,
		rise: 0.3,
		sound: 'break_clay',
		scale: 1.12,
	}),
	quill: new ApplyBodyAct({
		id: 'quill',
		zone: 'legs',
		color: 0xd8ecff,
		rise: 2.2,
		sound: 'toss',
		scale: 1.15,
	}),

	// ── 抹在武器上 ──
	pitch: new CoatWeaponAct({
		id: 'pitch',
		element: 'fire',
		color: 0xff7a2e,
		rise: 2.4,
		sound: 'pour_fire',
		scale: 1.05,
	}),
	frostSalt: new CoatWeaponAct({
		id: 'frostSalt',
		element: 'ice',
		color: 0xa8e8ff,
		rise: -0.6,
		sound: 'pour_ice',
		scale: 1.1,
	}),
	venom: new CoatWeaponAct({
		id: 'venom',
		element: 'poison',
		color: 0xb9c83e,
		rise: 0.5,
		sound: 'pour_poison',
		scale: 1.08,
	}),

	// ── 丟向敵人 ──
	lime: new HurlAct({
		id: 'lime',
		aim: 'body',
		color: 0xebe6dc,
		rise: -0.5,
		sound: 'pour_wood',
		scale: 1.15,
	}),
	spore: new HurlAct({
		id: 'spore',
		aim: 'head',
		color: 0xa892bf,
		rise: 0.6,
		sound: 'pour_poison',
		scale: 1.18,
	}),

	// ── 用工具 ──
	fan: new FanAct({
		id: 'fan',
		color: 0xd4ccbe,
		rise: 0.4,
		sound: 'fanned',
		scale: 1.2,
	}),
	shade: new AshDecoyAct({
		id: 'shade',
		color: 0x8f889e,
		rise: 0.8,
		sound: 'toss',
		scale: 1.15,
	}),
}
