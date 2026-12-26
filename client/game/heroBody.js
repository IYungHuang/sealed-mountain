// 一位英雄的身體：模型、上色、穿著、動作、手腕與弓弦的修正、布料、腰上的瓶子。
// 戰鬥與走路的場景都從這裡拿，站在哪裡、演什麼由拿的一方決定。
import * as THREE from 'three/webgpu'
import { inkModel } from '../gfx/ink.js'
import { animRig } from './animRig.js'
import { createCloth } from './cloth.js'
import { LIVERIES } from './livery.js'
import { AimLayer } from './pose/aim.js'
import { planArms } from './pose/armPlan.js'
import { BOW_AIM, BowLayer } from './pose/bow.js'
import { GunLayer } from './pose/gun.js'
import { Handlings } from './pose/handling.js'
import { ClimbLayer, HERO_STOWS } from './pose/climb.js'
import { ItemPoseLayer } from './itemActs/pose.js'
import { PoseStack } from './pose/layer.js'
import { BearingLayer } from './pose/bearing.js'
import { armPlanFor } from './pose/plans/index.js'
import { HERO_WRISTS, WristLayer } from './pose/wrist.js'
import { Belt } from './vessels.js'
import { Dresser, frameHero, HERO_RIGS, temper } from './wear/index.js'

/** 模型裡的人縮放成多高 */
const TALL = 2.05

/** 弓手拿得起來的幾種武器。弦與箭是身體模型裡獨立的一塊，拿別的就藏起來 */
function handlingsOf(root, bow) {
	const cords = []
	root.traverse((o) => {
		if (o.isSkinnedMesh && [].concat(o.material).some((m) => m.name === 'gear')) cords.push(o)
	})
	const gun = GunLayer.create(THREE, root, cords)
	return gun ? { bow, gun } : { bow }
}

/**
 * 開始載入一位英雄。每次各自解析一份模型，骨架才不會共用。
 * ready 回傳組裝的函式：載入期間又換了人的話，呼叫的一方可以直接不要。
 * @param {number} kind 0 騎士、1 法師、2 弓手、3 聖騎士
 * @param {any[] | undefined} gear 身上的裝備（Owned[]）
 * @param {{ load: (file: string) => Promise<any>, vessels: any, climbing: () => any }} env
 */
export function makeHero(kind, gear, { load, vessels, climbing, itemHand, bearing }) {
	const livery = LIVERIES[kind],
		worn = livery.wear()
	const dresser = new Dresser(livery.hero, {
		load,
		finish: (scene) => temper(inkModel(scene, worn.paint)),
	})
	const ready = Promise.all([
		load(livery.bare || livery.file),
		armPlanFor(livery.file),
		dresser.prepare(gear),
	]).then(([res, plan, clothes]) => {
		if (!res || !res.scene) return null
		return () => {
			const root = res.scene,
				mats = []
			inkModel(root, worn.paint)
			// 外框照原本整套衣服的量，換了裝備站位也不會漂
			const body = frameHero(THREE, root, HERO_RIGS[livery.hero], TALL)
			// 載入時就開啟點狀透明，之後只改 opacity：隊友擋住鏡頭時淡出，不重編著色器
			root.traverse((o) => {
				if (o.isMesh)
					for (const m of [].concat(o.material)) {
						m.alphaHash = true
						mats.push(m)
					}
			})
			const anim = animRig(root, planArms(THREE, root, res.animations, HERO_WRISTS[kind], plan))
			// 布料最後解算，才會避開修正過的手臂
			const cloth = createCloth(THREE, root)
			const bow = BowLayer.create(THREE, root),
				hold = bow && new Handlings(handlingsOf(root, bow), 'bow', () => dresser.handling()),
				aim = bow && AimLayer.create(THREE, root, BOW_AIM, hold)
			const wrists = WristLayer.create(THREE, root, HERO_WRISTS[kind], hold)
			// 先轉上半身對準，再把弦黏到手上，手的位置定了才解手腕，最後是披風
			const climb = ClimbLayer.create(THREE, root, wrists, HERO_STOWS[kind], { now: climbing })
			const itemPose = ItemPoseLayer.create(
				THREE,
				root,
				wrists,
				HERO_STOWS[kind],
				kind,
				itemHand || (() => null),
			)
			// 重心先放好，手臂、手腕與布才跟著身體走
			const brace = BearingLayer.create(THREE, root, bearing || (() => 0))
			const pose = new PoseStack([brace, aim, hold, wrists, climb, itemPose, cloth])
			dresser.mount(root)
			dresser.wear(clothes)
			return { body, mats, worn, anim, cloth, pose, belt: new Belt(vessels, kind, root) }
		}
	})
	return { dresser, ready }
}
