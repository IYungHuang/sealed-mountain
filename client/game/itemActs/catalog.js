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
	tea: new DrinkAct({ id: 'tea', color: 0xd98f56, rise: 2.2, sound: 'rally', scale: 1.1 }),
	antidote: new DrinkAct({
		id: 'antidote',
		color: 0xe8e2c4,
		rise: 2,
		sound: 'rally',
		scale: 1.12,
		tilt: -0.4,
	}),
	warmth: new DrinkAct({ id: 'warmth', color: 0xf0c48a, rise: 1.8, sound: 'rally', scale: 1.12 }),

	// ── 抹在身上 ──
	salve: new ApplyBodyAct({
		id: 'salve',
		zone: 'chest',
		color: 0x7df0c0,
		rise: 2.4,
		sound: 'rally',
		scale: 1.12,
	}),
	moss: new ApplyBodyAct({
		id: 'moss',
		zone: 'torso',
		color: 0x9db27a,
		rise: 1,
		sound: 'rally',
		scale: 1.14,
	}),
	crust: new ApplyBodyAct({
		id: 'crust',
		zone: 'chest',
		color: 0xf1e6da,
		rise: 0.8,
		sound: 'ward',
		scale: 1.12,
	}),
	mortar: new ApplyBodyAct({
		id: 'mortar',
		zone: 'chest',
		color: 0xb3aea4,
		rise: 0.7,
		sound: 'ward',
		scale: 1.12,
	}),
	dubbin: new ApplyBodyAct({
		id: 'dubbin',
		zone: 'boots',
		color: 0xc79a5e,
		rise: 0.8,
		sound: 'pour_oil',
		scale: 1.12,
	}),
	clay: new ApplyBodyAct({
		id: 'clay',
		zone: 'torso',
		color: 0xb08a68,
		rise: 0.4,
		sound: 'ward',
		scale: 1.12,
	}),
	quill: new ApplyBodyAct({
		id: 'quill',
		zone: 'legs',
		color: 0xdfe8f2,
		rise: 1.6,
		sound: 'rally',
		scale: 1.15,
	}),

	// ── 抹在武器上 ──
	pitch: new CoatWeaponAct({
		id: 'pitch',
		element: 'fire',
		color: 0xff8a3a,
		rise: 2.8,
		sound: 'burn',
		scale: 1.05,
	}),
	frostSalt: new CoatWeaponAct({
		id: 'frostSalt',
		element: 'ice',
		color: 0xc4f0ff,
		rise: 0.8,
		sound: 'frost',
		scale: 1.1,
	}),
	venom: new CoatWeaponAct({
		id: 'venom',
		element: 'poison',
		color: 0xb9c83e,
		rise: 1,
		sound: 'pour_poison',
		scale: 1.08,
	}),

	// ── 丟向敵人 ──
	lime: new HurlAct({
		id: 'lime',
		aim: 'body',
		color: 0xe9e3d4,
		rise: 0.5,
		sound: 'toss',
		scale: 1.15,
	}),
	spore: new HurlAct({
		id: 'spore',
		aim: 'head',
		color: 0xb7a0d8,
		rise: 0.7,
		sound: 'toss',
		scale: 1.18,
	}),

	// ── 用工具 ──
	fan: new FanAct({
		id: 'fan',
		color: 0xc9d6d8,
		rise: 0.3,
		sound: 'fanned',
		scale: 1.2,
	}),
	shade: new AshDecoyAct({
		id: 'shade',
		color: 0xa79fb8,
		rise: 0.6,
		sound: 'toss',
		scale: 1.15,
	}),
}
