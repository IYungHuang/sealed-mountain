// 英雄骨架掛點與裝備外觀登記表。新增一件裝備＝多一筆資料加一個模型，不改既有類別。
import { Look } from './look.js'
import { Rig } from './rig.js'

/** 四位英雄的骨架掛點、參考外框與預設初始外觀 */
export const HERO_RIGS = {
	knight: {
		file: 'hero_knight_courier_bare.glb',
		belt: { y: 1.0, at: -112 },
		legacyFile: 'hero_knight_courier.glb',
		bounds: { min: [-0.7376, 0.1106, -0.3971], max: [0.7464, 1.913, 0.4878] },
		sockets: {
			handL: 'Weapon',
			handR: 'Weapon',
			back: 'Chest',
			waist: 'Hips',
			head: 'Head',
			shoulderL: 'LeftShoulder',
			shoulderR: 'RightShoulder',
			chest: 'Chest',
		},
		handBones: {
			handR: { handL: 'FistL', handR: 'FistR' },
		},
		defaults: {
			weapon: 'courierBlade',
			cape: 'courierCape',
		},
	},
	mage: {
		file: 'hero_mage_timer_bare.glb',
		belt: { y: 1.02, at: 132 },
		legacyFile: 'hero_mage_timer.glb',
		bounds: { min: [-0.4015, 0.0052, -0.42], max: [0.41, 2.002, 0.34] },
		sockets: {
			handL: 'HandL',
			handR: 'HandR',
			back: 'Chest',
			waist: 'Hips',
			head: 'Head',
			shoulderL: 'LeftShoulder',
			shoulderR: 'RightShoulder',
			chest: 'Chest',
		},
		defaults: {
			weapon: 'timerRod',
		},
	},
	archer: {
		file: 'hero_archer_warden_bare.glb',
		belt: { y: 1.0, at: -116 },
		legacyFile: 'hero_archer_warden.glb',
		keepOrigin: true,
		sockets: {
			handL: 'HandL',
			handR: 'HandR',
			back: 'Chest',
			waist: 'Hips',
			head: 'Head',
			shoulderL: 'LeftShoulder',
			shoulderR: 'RightShoulder',
			chest: 'Chest',
		},
		defaults: {
			weapon: 'wardenBow',
		},
	},
	paladin: {
		file: 'hero_paladin_crier_bare.glb',
		belt: { y: 1.02, at: -122 },
		legacyFile: 'hero_paladin_crier.glb',
		bounds: { min: [-0.6628, 0, -0.4699], max: [0.6628, 1.9794, 0.4699] },
		sockets: {
			handL: 'HandL',
			handR: 'HandR',
			back: 'Chest',
			waist: 'Hips',
			head: 'Head',
			shoulderL: 'LeftShoulder',
			shoulderR: 'RightShoulder',
			chest: 'Chest',
		},
		defaults: {
			armor: 'crierShield',
			weapon: 'crierHammer',
		},
	},
}

/** 腰上的配件：全部收在同一個檔，一件一個節點，誰都戴得了 */
const CHARM_FILE = 'charms.glb'
/** 比實物大：隔著平常的鏡頭距離也要認得出掛了什麼，跟腰上的瓶子一般大 */
const CHARM_SIZE = 1.75
const charm = (id, name) =>
	new Look({
		id,
		name,
		slot: 'charm',
		heroes: Object.keys(HERO_RIGS),
		stages: {
			'': {
				name: '原樣',
				parts: [{ kind: 'hung', file: CHARM_FILE, node: id, socket: 'waist', size: CHARM_SIZE }],
			},
		},
	})

/** 所有裝備的外觀定義（包含初始外觀與規則裝備） */
export const LOOKS = {
	crierShield: new Look({
		id: 'crierShield',
		name: '布告人舊盾',
		slot: 'armor',
		heroes: ['paladin'],
		stages: {
			'': {
				name: '原樣',
				parts: [
					{
						kind: 'held',
						file: 'wear_crier_shield.glb',
						socket: 'handL',
						grip: [0, 0, 0],
						tip: [0.02, 0.04, 0.34],
					},
				],
			},
		},
	}),
	crierHammer: new Look({
		id: 'crierHammer',
		name: '布告人舊鎚',
		slot: 'weapon',
		heroes: ['paladin'],
		stages: {
			'': {
				name: '原樣',
				parts: [
					{
						kind: 'held',
						file: 'wear_crier_hammer.glb',
						socket: 'handR',
						grip: [0, 0, 0],
						tip: [0, 0.62, 0],
						length: 0.62,
					},
				],
			},
		},
	}),
	timerRod: new Look({
		id: 'timerRod',
		name: '學者測桿',
		slot: 'weapon',
		heroes: ['mage'],
		stages: {
			'': {
				name: '原樣',
				parts: [
					{
						kind: 'held',
						file: 'wear_timer_rod.glb',
						socket: 'handR',
						grip: [0, 0, 0],
						tip: [0, 0.71, 0],
						length: 0.71,
					},
				],
			},
		},
	}),
	wardenBow: new Look({
		id: 'wardenBow',
		name: '城防舊弓',
		slot: 'weapon',
		heroes: ['archer'],
		stages: {
			'': {
				name: '原樣',
				parts: [
					{
						kind: 'held',
						file: 'wear_warden_bow.glb',
						socket: 'handL',
						grip: [0, 0, 0],
						tip: [-0.32, -0.3, -0.12],
						length: 0.45,
					},
				],
			},
		},
	}),
	gateShield: new Look({
		id: 'gateShield',
		name: '門衛的盾',
		slot: 'armor',
		heroes: ['paladin'],
		stages: {
			'': {
				name: '原樣',
				parts: [
					{
						kind: 'held',
						file: 'wear_gate_shield.glb',
						socket: 'handL',
						grip: [0, 0, 0],
						tip: [0.0, 0.09, 0.38],
					},
				],
			},
			keep: {
				name: '守門',
				parts: [
					{
						kind: 'held',
						file: 'wear_gate_shield_keep.glb',
						socket: 'handL',
						grip: [0, 0, 0],
						tip: [0.0, 0.13, 0.42],
					},
				],
			},
			break: {
				name: '破門',
				parts: [
					{
						kind: 'held',
						file: 'wear_gate_shield_break.glb',
						socket: 'handL',
						grip: [0, 0, 0],
						tip: [0.0, 0.24, 0.36],
					},
				],
			},
		},
	}),
	courierBlade: new Look({
		id: 'courierBlade',
		name: '信使雙手劍',
		slot: 'weapon',
		heroes: ['knight'],
		stages: {
			'': {
				name: '原樣',
				parts: [
					{
						kind: 'held',
						file: 'wear_courier_blade.glb',
						socket: 'handR',
						grip: [0, 0, 0],
						tip: [0, 1.2285, 0],
						length: 1.2285,
					},
				],
			},
		},
	}),
	knightGreatsword: new Look({
		id: 'knightGreatsword',
		name: '橫閂大劍',
		slot: 'weapon',
		heroes: ['knight'],
		stages: {
			'': {
				name: '原樣',
				parts: [
					{
						kind: 'held',
						file: 'wear_knight_greatsword.glb',
						socket: 'handR',
						grip: [0, -0.04, 0],
						seat: [0, 0.05, 0],
						hands: {
							handR: [0, 0.08, 0],
							handL: [0, -0.08, 0],
						},
						tip: [0, 1.48, 0],
						length: 1.52,
					},
				],
			},
			pry: {
				name: '撬縫',
				parts: [
					{
						kind: 'held',
						file: 'wear_gate_bar_pry.glb',
						socket: 'handR',
						grip: [0, 0, 0],
						tip: [0, 1.38, 0],
						length: 1.62,
					},
				],
			},
			bolt: {
				name: '鐵閂',
				parts: [
					{
						kind: 'held',
						file: 'wear_gate_bar_bolt.glb',
						socket: 'handR',
						grip: [0, 0, 0],
						tip: [0, 1.24, 0],
						length: 1.48,
					},
				],
			},
		},
	}),
	sealMaul: new Look({
		id: 'sealMaul',
		name: '封門鎚',
		slot: 'weapon',
		heroes: ['paladin'],
		stages: {
			'': {
				name: '原樣',
				parts: [
					{
						kind: 'held',
						file: 'wear_seal_maul.glb',
						socket: 'handR',
						grip: [0, 0, 0],
						tip: [0, 0.72, 0],
						length: 1.24,
					},
				],
			},
			brace: {
				name: '頂門',
				parts: [
					{
						kind: 'held',
						file: 'wear_seal_maul_brace.glb',
						socket: 'handR',
						grip: [0, 0, 0],
						tip: [0, 0.72, 0],
						length: 1.2,
					},
				],
			},
			wedge: {
				name: '楔縫',
				parts: [
					{
						kind: 'held',
						file: 'wear_seal_maul_wedge.glb',
						socket: 'handR',
						grip: [0, 0, 0],
						tip: [0, 0.78, 0],
						length: 1.32,
					},
				],
			},
		},
	}),
	cordBow: new Look({
		id: 'cordBow',
		name: '絞繩弓',
		slot: 'weapon',
		heroes: ['archer'],
		stages: {
			'': {
				name: '原樣',
				parts: [
					{
						kind: 'held',
						file: 'wear_cord_bow.glb',
						socket: 'handL',
						grip: [0, 0, 0],
						tip: [-0.32, -0.3, -0.12],
						length: 0.45,
					},
				],
			},
			taut: {
				name: '絞緊',
				parts: [
					{
						kind: 'held',
						file: 'wear_cord_bow_taut.glb',
						socket: 'handL',
						grip: [0, 0, 0],
						tip: [-0.32, -0.3, -0.12],
						length: 0.45,
					},
				],
			},
			gust: {
				name: '順風',
				parts: [
					{
						kind: 'held',
						file: 'wear_cord_bow_gust.glb',
						socket: 'handL',
						grip: [0, 0, 0],
						tip: [-0.32, -0.3, -0.12],
						length: 0.45,
					},
				],
			},
		},
	}),
	lanternStaff: new Look({
		id: 'lanternStaff',
		name: '提燈杖',
		slot: 'weapon',
		heroes: ['mage'],
		stages: {
			'': {
				name: '原樣',
				parts: [
					{
						kind: 'held',
						file: 'wear_lantern_staff.glb',
						socket: 'handR',
						grip: [0, 0, 0],
						tip: [0, 0.76, 0],
						length: 1.92,
					},
				],
			},
			ash: {
				name: '殘灰',
				parts: [
					{
						kind: 'held',
						file: 'wear_lantern_staff_ash.glb',
						socket: 'handR',
						grip: [0, 0, 0],
						tip: [0, 0.76, 0],
						length: 1.9,
					},
				],
			},
			hook: {
				name: '提鉤',
				parts: [
					{
						kind: 'held',
						file: 'wear_lantern_staff_hook.glb',
						socket: 'handR',
						grip: [0, 0, 0],
						tip: [-0.3, 0.78, 0],
						length: 2.02,
					},
				],
			},
		},
	}),
	courierCape: new Look({
		id: 'courierCape',
		name: '信使厚氈披風',
		slot: 'cape',
		heroes: ['knight'],
		stages: {
			'': {
				name: '原樣',
				parts: [
					{
						kind: 'garment',
						file: 'wear_courier_cape.glb',
						covers: ['back'],
					},
				],
			},
		},
	}),
	emptyHook: charm('emptyHook', '空掛鉤'),
	stringGun: new Look({
		id: 'stringGun',
		name: '守弦槍',
		slot: 'weapon',
		heroes: ['archer'],
		handling: 'gun',
		stages: {
			'': {
				name: '原樣',
				parts: [
					{
						kind: 'held',
						file: 'wear_string_gun.glb',
						socket: 'handL',
						grip: [0, 0, 0],
						tip: [0, 0.2, 0.83],
						// 弓的握把是弓身的方向；槍口要轉到箭射出去的方向
						turn: [-Math.PI / 2, 0, 1.2282],
					},
				],
			},
		},
	}),
	birdCage: charm('birdCage', '鳥籠'),
	blackQuill: charm('blackQuill', '黑羽'),
	ragDoll: charm('ragDoll', '布偶'),
	windingKey: charm('windingKey', '發條鑰匙'),
	foremanBand: charm('foremanBand', '工頭的鐵箍'),
	chalkStub: charm('chalkStub', '石灰筆頭'),
}

/** 對照 src/rules/gear.ts 的 GearId */
export const GEAR_LOOKS = {
	gateShield: LOOKS.gateShield,
	gateBar: LOOKS.knightGreatsword,
	sealMaul: LOOKS.sealMaul,
	cordBow: LOOKS.cordBow,
	lanternStaff: LOOKS.lanternStaff,
	stringGun: LOOKS.stringGun,
	emptyHook: LOOKS.emptyHook,
	birdCage: LOOKS.birdCage,
	blackQuill: LOOKS.blackQuill,
	ragDoll: LOOKS.ragDoll,
	windingKey: LOOKS.windingKey,
	foremanBand: LOOKS.foremanBand,
	chalkStub: LOOKS.chalkStub,
}

export function rigOf(hero, root) {
	const spec = HERO_RIGS[hero]
	if (!spec) throw new Error('沒有這位英雄的骨架 ' + hero)
	return new Rig(root, spec)
}

export function lookOf(id) {
	const look = LOOKS[id]
	if (!look) throw new Error('沒有這件裝備的外觀 ' + id)
	return look
}

export function looksForHero(hero, slot) {
	return Object.values(LOOKS).filter((l) => l.heroes.includes(hero) && (!slot || l.slot === slot))
}
